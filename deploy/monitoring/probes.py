"""Leituras do coletor: o note, os contêineres, o banco, o backup, o certificado, a API e o túnel.

Cada função devolve só números. Quem falha lança CommandFailed, OSError ou ValueError, e o collector.py segue sem ela.
"""

from __future__ import annotations

import json
import os
import ssl
import subprocess
from collections.abc import Callable, Sequence
from pathlib import Path
from typing import Protocol

from snapshot import Gauge

PROJECT = "portallanches-prod"
# O estado vai em JSON: citar .State.Health no modelo dá erro no contêiner sem healthcheck (visto no note, Docker 29).
CONTAINER_FORMAT = '{{index .Config.Labels "com.docker.compose.service"}}|{{.Id}}|{{.RestartCount}}|{{json .State}}'
# Tamanho, conexões e o custo da IA no mês da loja.
DATABASE_QUERY = """
SELECT pg_database_size(current_database()),
       (SELECT count(*) FROM pg_stat_activity WHERE datname = current_database()),
       (SELECT coalesce(sum(cost_micro_usd), 0) FROM assistant_runs
         WHERE started_at >= date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo') AT TIME ZONE 'America/Sao_Paulo')
"""


class CommandFailed(Exception):
    """O comando saiu com erro ou passou do tempo."""


class CommandRunner(Protocol):
    def run(self, args: Sequence[str], timeout: float, stdin: str = "") -> str: ...


class SystemCommandRunner:
    """Roda o comando de verdade, sempre com tempo máximo. Junta o stderr, por onde sai parte dos logs."""

    def run(self, args: Sequence[str], timeout: float, stdin: str = "") -> str:
        try:
            done = subprocess.run(args, input=stdin, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, timeout=timeout,
                                  encoding="utf-8", errors="replace", check=False)
        except subprocess.TimeoutExpired as error:
            raise CommandFailed(f"{args[0]} {args[1]}: passou de {timeout} s (esperado: terminar antes)") from error
        if done.returncode != 0:
            raise CommandFailed(f"{args[0]} {args[1]}: saiu com {done.returncode} (esperado: 0)")
        return done.stdout


def container_name(service: str) -> str:
    return f"{PROJECT}-{service}-1"


def read_boot_time(proc: Path) -> float:
    lines = (proc / "stat").read_text().splitlines()
    return float(next(line.split()[1] for line in lines if line.startswith("btime ")))


def host_gauges(proc: Path, disk: Path, hwmon: Path) -> list[Gauge]:
    memory = dict(line.split(":", 1) for line in (proc / "meminfo").read_text().splitlines())
    space = os.statvfs(disk)
    used = space.f_blocks - space.f_bfree
    gauges = [
        Gauge("pl_boot_timestamp_seconds", read_boot_time(proc)),
        Gauge("pl_memory_available_bytes", int(memory["MemAvailable"].split()[0]) * 1024),
        Gauge("pl_load1", float((proc / "loadavg").read_text().split()[0])),
        # A mesma conta do `df`: o espaço reservado ao root não aparece como livre.
        Gauge("pl_disk_used_ratio", used / (used + space.f_bavail)),
    ]
    temperatures = [int(path.read_text()) / 1000 for path in hwmon.glob("hwmon*/temp*_input")]
    return gauges + [Gauge("pl_temperature_celsius", max(temperatures))] if temperatures else gauges


def container_gauges(runner: CommandRunner, services: Sequence[str], cgroup: Path) -> list[Gauge]:
    """Contêiner esperado que não existe vale 0, como o parado e o `unhealthy`."""
    label = f"label=com.docker.compose.project={PROJECT}"
    ids = runner.run(["docker", "ps", "-aq", "--no-trunc", "--filter", label], timeout=10).split()
    text = runner.run(["docker", "inspect", "-f", CONTAINER_FORMAT, *ids], timeout=10) if ids else ""
    found = {row[0]: row[1:] for row in (line.split("|", 3) for line in text.splitlines())}
    gauges: list[Gauge] = []
    for service in services:
        label_of = {"service": service}
        if service not in found:
            gauges.append(Gauge("pl_container_up", 0, label_of))
            continue
        container_id, restarts, state = found[service]
        gauges.append(Gauge("pl_container_up", int(_is_healthy(json.loads(state))), label_of))
        gauges.append(Gauge("pl_container_restarts_total", int(restarts), label_of))
        gauges.extend(_memory_gauges(cgroup / f"docker-{container_id}.scope", label_of))
    return gauges


def _is_healthy(state: dict[str, object]) -> bool:
    health = state.get("Health")
    return state.get("Status") == "running" and not (isinstance(health, dict) and health.get("Status") == "unhealthy")


def _memory_gauges(scope: Path, label_of: dict[str, str]) -> list[Gauge]:
    # Contêiner parado não tem a pasta.
    if not scope.exists():
        return []
    events = dict(line.split() for line in (scope / "memory.events").read_text().splitlines())
    return [Gauge("pl_container_memory_bytes", int((scope / "memory.current").read_text()), label_of),
            Gauge("pl_container_oom_kills_total", int(events["oom_kill"]), label_of)]


def database_gauges(runner: CommandRunner) -> list[Gauge]:
    """Uma consulta fixa, com o usuário do app em modo só leitura: sem senha nem usuário novos."""
    options = "PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=5000"
    answer = runner.run(["docker", "exec", "-e", options, container_name("db"), "psql", "-U", "portallanches_app",
                         "-d", "portallanches", "-Atc", DATABASE_QUERY], timeout=10)
    size, connections, cost = answer.strip().split("|")
    return [Gauge("pl_db_size_bytes", int(size)), Gauge("pl_db_connections", int(connections)),
            Gauge("pl_assistant_month_cost_usd", int(cost) / 1_000_000)]


def backup_gauges(runner: CommandRunner) -> list[Gauge]:
    """Hora do último `backup_ok`, que só sai depois do envio ao R2. Nenhum em 30 dias vale 0, e o alerta dispara."""
    journal = runner.run(["journalctl", "--user", "-q", "-u", "portallanches-backup", "--since", "-30 days",
                          "-o", "json", "--output-fields=MESSAGE"], timeout=15)
    entries = [json.loads(line) for line in journal.splitlines()]
    done = [int(entry["__REALTIME_TIMESTAMP"]) / 1e6 for entry in entries
            if '"event":"backup_ok"' in str(entry.get("MESSAGE"))]
    return [Gauge("pl_backup_last_success_timestamp_seconds", max(done, default=0))]


def certificate_gauges(runner: CommandRunner, port: int) -> list[Gauge]:
    """Validade do certificado que a porta entrega: o arquivo renovado e não instalado não conta."""
    served = runner.run(["openssl", "s_client", "-connect", f"127.0.0.1:{port}"], timeout=10)
    end = runner.run(["openssl", "x509", "-noout", "-enddate"], timeout=5, stdin=served)
    return [Gauge("pl_cert_expiry_timestamp_seconds", ssl.cert_time_to_seconds(end.strip().removeprefix("notAfter=")))]


def api_gauges(fetch_status: Callable[[str], int], port: int) -> list[Gauge]:
    """A API pela porta do nginx: pega também o nginx que guardou o endereço antigo do backend."""
    try:
        status = fetch_status(f"http://127.0.0.1:{port}/api/")
    except OSError:
        status = 0
    return [Gauge("pl_api_up", int(status == 200))]


def tunnel_gauges(runner: CommandRunner) -> list[Gauge]:
    """O túnel de pé e sem conexão com a Cloudflare sai com erro. A resposta traz um id e é descartada."""
    try:
        runner.run(["docker", "exec", container_name("cloudflared"), "cloudflared", "tunnel", "--metrics",
                    "localhost:20241", "ready"], timeout=10)
    except CommandFailed:
        return [Gauge("pl_tunnel_connected", 0)]
    return [Gauge("pl_tunnel_connected", 1)]
