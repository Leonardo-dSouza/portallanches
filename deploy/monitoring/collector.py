#!/usr/bin/env python3
"""Coletor do monitoramento (2026-12-28): a cada minuto lê o note e grava dois arquivos que o Alloy envia.

O Alloy não recebe o socket do Docker, o banco nem os logs: só esta pasta. Ninguém da loja depende daqui.
Instalar: deploy/monitoring/install.sh instalar. Ver: journalctl --user -u portallanches-monitor -n 20
Variáveis em ~/.config/portallanches-monitor/env (600), todas opcionais:
  HC_NOTE_URL, HC_BACKUP_URL   vigia externo (Healthchecks.io)
  MONITOR_IGNORE               "bot-web cloudflared" só se o bot for desligado de propósito
  WEB_PORT, WEB_TLS_PORT       18480 e 443
"""

from __future__ import annotations

import http.client
import json
import os
import re
import sys
import time
import urllib.request
from collections.abc import Callable, Mapping
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

import probes
from log_filter import SafeEvent, Source, http_class, safe_event
from probes import CommandRunner, SystemCommandRunner
from snapshot import EventCounters, Gauge, append_events, render_prom, repair_events, write_atomically

ROUND_SECONDS = 60
SLOW_SECONDS = 300
FIRST_READ_SECONDS = 600
# Backup mais velho que isto não é novidade: ligar o vigia não pode dar por feito um backup antigo.
BACKUP_NEWS_SECONDS = 86_400
# Teto por leitura: religar o coletor depois de dias traria o log inteiro do banco (13 MB) para a memória.
MAX_LOG_LINES = 20_000
LOG_SOURCES: tuple[Source, ...] = ("db", "backend", "web", "bot-web", "cloudflared")
OPTIONAL_SERVICES = frozenset({"bot-web", "cloudflared"})
CURSOR = re.compile(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{9}Z")


@dataclass(frozen=True)
class WatchdogUrls:
    note: str = ""
    backup: str = ""


@dataclass(frozen=True)
class CollectorSettings:
    root: Path
    ignored: frozenset[str] = frozenset()
    watchdogs: WatchdogUrls = WatchdogUrls()
    web_port: int = 18480
    tls_port: int = 443

    @classmethod
    def from_env(cls, env: Mapping[str, str], root: Path) -> CollectorSettings:
        # Os da loja não podem ser ignorados: um engano aqui calaria o alerta que mais importa.
        return cls(root, frozenset(env.get("MONITOR_IGNORE", "").split()) & OPTIONAL_SERVICES,
                   WatchdogUrls(env.get("HC_NOTE_URL", ""), env.get("HC_BACKUP_URL", "")),
                   int(env.get("WEB_PORT") or 18480), int(env.get("WEB_TLS_PORT") or 443))

    @property
    def state_file(self) -> Path:
        return self.root / "state.json"

    @property
    def export(self) -> Path:
        """A única pasta que o Alloy enxerga."""
        return self.root / "export"

    def services(self) -> list[Source]:
        return [service for service in LOG_SOURCES if service not in self.ignored]


@dataclass
class CollectorState:
    counters: EventCounters
    cursors: dict[str, str]
    pending: list[SafeEvent] = field(default_factory=list)
    slow_gauges: list[Gauge] = field(default_factory=list)
    slow_at: float | None = None
    failing: set[str] = field(default_factory=set)
    # Hora do último backup já avisado ao vigia externo.
    reported_backup: int = 0


@dataclass(frozen=True)
class CollectorTools:
    runner: CommandRunner
    fetch_status: Callable[[str], int]
    proc: Path = Path("/proc")
    hwmon: Path = Path("/sys/class/hwmon")
    cgroup: Path = Path("/sys/fs/cgroup/system.slice")


def docker_time(seconds: float) -> str:
    """Hora no formato do `docker logs --timestamps`, que ordena como texto. Ex.: 2026-12-28T23:20:00.000000000Z"""
    return datetime.fromtimestamp(int(seconds), timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000000000Z")


def load_state(path: Path, now: float, boot: float) -> CollectorState:
    """Retoma contadores e posições. Arquivo estragado (queda de luz) não derruba: recomeça do zero e registra.

    Do zero, os logs são lidos só desde a subida do note, até 10 min atrás: reler tudo repetiria falhas antigas.
    """
    start = docker_time(max(boot, now - FIRST_READ_SECONDS))
    fresh = CollectorState(EventCounters({}), {source: start for source in LOG_SOURCES})
    if not path.exists():
        return fresh
    try:
        counters, cursors, reported = _parse_state(path.read_text(encoding="utf-8"))
    except ValueError:
        os.replace(path, path.with_name("state.json.bad"))
        fresh.pending.append(SafeEvent(docker_time(now), "collector", "state_reset"))
        return fresh
    return CollectorState(EventCounters(counters), {**fresh.cursors, **cursors}, reported_backup=reported)


def _parse_state(text: str) -> tuple[dict[str, int], dict[str, str], int]:
    saved = json.loads(text)
    if not isinstance(saved, dict):
        raise ValueError("state.json: esperado um objeto")
    counters, cursors = saved.get("counters"), saved.get("cursors")
    if not isinstance(counters, dict) or not all(type(value) is int for value in counters.values()):
        raise ValueError("state.json: esperado counters com números inteiros")
    if not isinstance(cursors, dict) or not all(isinstance(value, str) and CURSOR.fullmatch(value)
                                                for value in cursors.values()):
        raise ValueError("state.json: esperado cursors com horas do docker logs")
    reported = saved.get("reported_backup")
    if type(reported) is not int:
        raise ValueError("state.json: esperado reported_backup inteiro")
    return counters, cursors, reported


def prepare_folders(settings: CollectorSettings) -> None:
    settings.export.mkdir(mode=0o700, parents=True, exist_ok=True)
    repair_events(settings.export / "events.jsonl")


def collect_once(state: CollectorState, tools: CollectorTools, settings: CollectorSettings, now: float) -> None:
    """Uma volta: leituras, logs e os arquivos. Leitura que falha não impede as outras nem a hora do arquivo."""
    slow = state.slow_at is None or not 0 <= now - state.slow_at < SLOW_SECONDS
    gauges = _fast_gauges(state, tools, settings)
    if slow:
        # O log do banco é o mais caro de ler e só interessa aos alertas de 15 min.
        state.slow_gauges = [*_slow_gauges(state, tools, settings), *_log_gauges(state, tools.runner, "db", now)]
        state.slow_at = now
    for service in settings.services():
        if service != "db":
            gauges.extend(_log_gauges(state, tools.runner, service, now))
    every = [*gauges, *state.slow_gauges]
    ping_watchdogs(state, tools.fetch_status, settings.watchdogs, every, now)
    _write_files(state, settings, every, now)


Reading = Callable[[], list[Gauge]]


def _probe(state: CollectorState, name: str, read: Reading, fallback: tuple[Gauge, ...] = ()) -> list[Gauge]:
    """Roda uma leitura e diz se deu certo em pl_probe_ok. Só avisa no journal quando o resultado muda."""
    try:
        gauges = read()
    except (probes.CommandFailed, OSError, ValueError, LookupError, TypeError, StopIteration) as error:
        if name not in state.failing:
            print(json.dumps({"event": "probe_failed", "probe": name, "error": str(error)[:200]}), file=sys.stderr)
        state.failing.add(name)
        return [*fallback, Gauge("pl_probe_ok", 0, {"probe": name})]
    state.failing.discard(name)
    return [*gauges, Gauge("pl_probe_ok", 1, {"probe": name})]


def _fast_gauges(state: CollectorState, tools: CollectorTools, settings: CollectorSettings) -> list[Gauge]:
    services = settings.services()
    # Sem resposta do Docker, "de pé" não é o último valor: é 0.
    down = tuple(Gauge("pl_container_up", 0, {"service": service}) for service in services)
    return [
        *_probe(state, "host", lambda: probes.host_gauges(tools.proc, Path("/"), tools.hwmon)),
        *_probe(state, "containers", lambda: probes.container_gauges(tools.runner, services, tools.cgroup), down),
        *_probe(state, "api", lambda: probes.api_gauges(tools.fetch_status, settings.web_port)),
    ]


def _slow_gauges(state: CollectorState, tools: CollectorTools, settings: CollectorSettings) -> list[Gauge]:
    readings: dict[str, Reading] = {
        "database": lambda: probes.database_gauges(tools.runner),
        "backup": lambda: probes.backup_gauges(tools.runner),
        "certificate": lambda: probes.certificate_gauges(tools.runner, settings.tls_port),
    }
    if "cloudflared" not in settings.ignored:
        readings["tunnel"] = lambda: probes.tunnel_gauges(tools.runner)
    return [gauge for name, read in readings.items() for gauge in _probe(state, name, read)]


def _log_gauges(state: CollectorState, runner: CommandRunner, source: Source, now: float) -> list[Gauge]:
    def read() -> list[Gauge]:
        _read_logs(state, runner, source, now)
        return []

    return _probe(state, f"logs-{source}", read)


def _read_logs(state: CollectorState, runner: CommandRunner, source: Source, now: float) -> None:
    # Posição no futuro = o relógio voltou no tempo depois de uma queda: sem o min, nada seria lido até ele alcançar.
    since = min(state.cursors[source], docker_time(now))
    state.cursors[source] = since
    text = runner.run(["docker", "logs", "--timestamps", "--since", since, "--tail", str(MAX_LOG_LINES),
                       probes.container_name(source)], timeout=20)
    for row in text.splitlines():
        at, _, line = row.partition(" ")
        if not CURSOR.fullmatch(at) or at <= since:
            continue
        _count_line(state, source, at, line)
        state.cursors[source] = max(state.cursors[source], at)


def _count_line(state: CollectorState, source: Source, at: str, line: str) -> None:
    answered = http_class(line) if source in ("web", "bot-web") else None
    if answered:
        state.counters.add_http(source, answered)
    event = safe_event(source, at, line)
    if event:
        state.pending.append(event)


def ping_watchdogs(state: CollectorState, fetch: Callable[[str], int], urls: WatchdogUrls, gauges: list[Gauge],
                   now: float) -> None:
    """Avisa o vigia externo que o sistema responde e que há backup novo: ele manda email quando o aviso falta.

    Existe porque a conta grátis do Grafana pausa sem uso. Só um GET no endereço, sem nenhum dado do sistema.
    """
    values = {gauge.name: gauge.value for gauge in gauges if not gauge.labels}
    if urls.note and values.get("pl_api_up") == 1:
        _ping(state, fetch, urls.note, "watchdog-note")
    backup = int(values.get("pl_backup_last_success_timestamp_seconds", 0))
    is_new = backup > state.reported_backup and now - backup < BACKUP_NEWS_SECONDS
    if urls.backup and is_new and _ping(state, fetch, urls.backup, "watchdog-backup"):
        state.reported_backup = backup


def _ping(state: CollectorState, fetch: Callable[[str], int], url: str, name: str) -> bool:
    try:
        fetch(url)
    except (OSError, ValueError) as error:
        # O endereço é secreto (quem o tem finge o aviso): só o tipo do erro vai para o journal.
        if name not in state.failing:
            print(json.dumps({"event": "ping_failed", "watchdog": name, "error": type(error).__name__}), file=sys.stderr)
        state.failing.add(name)
        return False
    state.failing.discard(name)
    return True


def _write_files(state: CollectorState, settings: CollectorSettings, gauges: list[Gauge], now: float) -> None:
    for event in state.pending:
        state.counters.add(event)
    append_events(settings.export / "events.jsonl", state.pending)
    state.pending.clear()
    every = [Gauge("pl_snapshot_timestamp_seconds", now), *gauges, *state.counters.gauges()]
    write_atomically(settings.export / "state.prom", render_prom(every))
    write_atomically(settings.state_file, json.dumps({
        "counters": state.counters.to_saved(), "cursors": state.cursors, "reported_backup": state.reported_backup}))


def fetch_status(url: str) -> int:
    """Status de um GET, sem proxy e sem corpo. Resposta de erro (4xx, 5xx) ou sem sentido sai como OSError."""
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with opener.open(url, timeout=5) as answer:
            return int(answer.status)
    except http.client.HTTPException as error:
        # Não é OSError: sem a troca, uma resposta quebrada do nginx derrubaria o coletor.
        raise OSError(f"resposta inválida: {type(error).__name__} (esperado: HTTP)") from error


def main() -> None:
    root = Path(os.environ.get("MONITOR_STATE_DIR") or Path.home() / ".local/state/portallanches-monitor")
    settings = CollectorSettings.from_env(os.environ, root)
    tools = CollectorTools(SystemCommandRunner(), fetch_status)
    prepare_folders(settings)
    state = load_state(settings.state_file, time.time(), probes.read_boot_time(tools.proc))
    while True:
        started = time.monotonic()
        collect_once(state, tools, settings, time.time())
        time.sleep(max(1.0, ROUND_SECONDS - (time.monotonic() - started)))


if __name__ == "__main__":
    main()
