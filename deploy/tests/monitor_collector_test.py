#!/usr/bin/env python3
"""Testes de deploy/monitoring/probes.py e collector.py, sem docker, rede nem systemd.

Uso: python3 -I deploy/tests/monitor_collector_test.py
"""

import json
import re
import socket
import sys
import tempfile
import threading
import unittest
from collections.abc import Sequence
from contextlib import redirect_stderr
from io import StringIO
from pathlib import Path

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "monitoring"))

import collector  # noqa: E402
import probes  # noqa: E402
from collector import CollectorSettings, CollectorTools, WatchdogUrls, collect_once, load_state  # noqa: E402
from probes import CommandFailed  # noqa: E402

NOW = 1_798_500_000.0  # 2026-12-28T23:20:00Z
BOOT = NOW - 86_400
FAILED_LOGIN = '{"event":"login_failed","origin":"203.0.113.7","username":"fulana"}'
NOTE_URL = "https://vigia.exemplo.com.br/note"
BACKUP_URL = "https://vigia.exemplo.com.br/backup"


def journal_entry(seconds: float, message: str) -> str:
    return json.dumps({"__REALTIME_TIMESTAMP": str(int(seconds * 1e6)), "MESSAGE": message})


class FakeCommandRunner:
    """Responde como o docker, o journalctl e o openssl do note. `broken` = comandos que estouram o tempo."""

    def __init__(self) -> None:
        self.calls: list[list[str]] = []
        self.broken: set[str] = set()
        self.containers = {name: ["running", "", "0"] for name in ("db", "backend", "web", "bot-web", "cloudflared")}
        self.logs: dict[str, list[str]] = {}
        self.backup_journal = [journal_entry(NOW - 7200, '{"event":"backup_ok","file":"x","bytes":1}')]

    def run(self, args: Sequence[str], timeout: float, stdin: str = "") -> str:
        self.calls.append(list(args))
        kind = self.kind_of(args)
        if kind in self.broken:
            raise CommandFailed(f"{kind}: tempo esgotado")
        return getattr(self, f"answer_{kind}")(args)

    @staticmethod
    def kind_of(args: Sequence[str]) -> str:
        if args[0] == "docker":
            return {"ps": "ps", "inspect": "inspect", "logs": "logs"}.get(args[1]) or \
                ("query" if "psql" in args else "tunnel")
        return args[0] if args[0] == "journalctl" else f"openssl_{args[1]}"

    def answer_ps(self, args: Sequence[str]) -> str:
        return "".join(f"id-{name}\n" for name in self.containers)

    def answer_inspect(self, args: Sequence[str]) -> str:
        # O contêiner sem healthcheck não tem a chave Health, e um modelo do docker que a cite sai com erro.
        if ".State.Health" in args[3]:
            raise CommandFailed("inspect: sem Health")
        rows = []
        for name, (status, health, restarts) in self.containers.items():
            state = {"Status": status, "Running": status == "running"}
            if health:
                state["Health"] = {"Status": health, "Log": [{"Output": "a|b"}]}
            rows.append(f"{name}|id-{name}|{restarts}|{json.dumps(state)}\n")
        return "".join(rows)

    def answer_logs(self, args: Sequence[str]) -> str:
        service = args[-1].removeprefix("portallanches-prod-").removesuffix("-1")
        return "".join(f"{line}\n" for line in self.logs.get(service, []))

    def answer_query(self, args: Sequence[str]) -> str:
        return "15333043|6|85240\n"

    def answer_tunnel(self, args: Sequence[str]) -> str:
        return ""

    def answer_journalctl(self, args: Sequence[str]) -> str:
        return "\n".join(self.backup_journal)

    def answer_openssl_s_client(self, args: Sequence[str]) -> str:
        return "certificado"

    def answer_openssl_x509(self, args: Sequence[str]) -> str:
        return "notAfter=Mar 18 22:26:15 2027 GMT\n"

    def count(self, kind: str) -> int:
        return sum(self.kind_of(call) == kind for call in self.calls)


class FakeWeb:
    def __init__(self) -> None:
        self.requested: list[str] = []
        self.api_status = 200
        self.watchdog_down = False

    def fetch_status(self, url: str) -> int:
        self.requested.append(url)
        if "vigia" not in url:
            return self.api_status
        if self.watchdog_down:
            raise OSError("sem internet")
        return 200


class CollectorTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.root = Path(folder.name)
        self.export = self.root / "export"
        self.export.mkdir()
        self.write_fake_host()
        self.runner = FakeCommandRunner()
        self.web = FakeWeb()
        self.settings = CollectorSettings(root=self.root)
        self.state = load_state(self.settings.state_file, NOW, BOOT)

    def write_fake_host(self) -> None:
        (self.root / "proc").mkdir()
        (self.root / "proc/meminfo").write_text("MemTotal: 3976192 kB\nMemAvailable:    2965504 kB\n")
        (self.root / "proc/loadavg").write_text("0.25 0.00 0.00 1/283 978858\n")
        (self.root / "proc/stat").write_text(f"cpu  1 2 3\nbtime {int(BOOT)}\n")
        (self.root / "hwmon/hwmon1").mkdir(parents=True)
        (self.root / "hwmon/hwmon1/temp1_input").write_text("54000\n")
        for service in ("db", "backend"):
            scope = self.root / f"cgroup/docker-id-{service}.scope"
            scope.mkdir(parents=True)
            (scope / "memory.current").write_text("1000\n")
            (scope / "memory.events").write_text("max 7\noom 3\noom_kill 2\n")

    def tools(self) -> CollectorTools:
        return CollectorTools(self.runner, self.web.fetch_status, self.root / "proc", self.root / "hwmon",
                              self.root / "cgroup")

    def collect(self, now: float = NOW, watchdogs: WatchdogUrls = WatchdogUrls()) -> None:
        self.settings = CollectorSettings(root=self.root, ignored=self.settings.ignored, watchdogs=watchdogs)
        with redirect_stderr(StringIO()) as warnings:
            collect_once(self.state, self.tools(), self.settings, now)
        self.warnings = warnings.getvalue().splitlines()

    def restart(self, now: float = NOW) -> None:
        self.state = load_state(self.settings.state_file, now, BOOT)

    def metric(self, series: str) -> float | None:
        match = re.search(rf"^{re.escape(series)} (\S+)$", (self.export / "state.prom").read_text(), re.M)
        return float(match.group(1)) if match else None

    def logins(self) -> float | None:
        return self.metric('pl_events_total{source="backend",event="login_failed"}')

    def resets(self) -> float | None:
        return self.metric('pl_events_total{source="collector",event="state_reset"}')


class ProbesTest(CollectorTest):
    def test_full_round(self) -> None:
        self.collect()
        expected = {"pl_snapshot_timestamp_seconds": NOW, "pl_boot_timestamp_seconds": BOOT, "pl_load1": 0.25,
                    "pl_memory_available_bytes": 2965504 * 1024, "pl_temperature_celsius": 54, "pl_api_up": 1,
                    'pl_container_up{service="db"}': 1, 'pl_container_memory_bytes{service="db"}': 1000,
                    'pl_container_oom_kills_total{service="db"}': 2, "pl_db_size_bytes": 15333043,
                    "pl_db_connections": 6, "pl_assistant_month_cost_usd": 0.08524, "pl_tunnel_connected": 1,
                    "pl_backup_last_success_timestamp_seconds": NOW - 7200,
                    "pl_cert_expiry_timestamp_seconds": 1805408775}
        self.assertEqual(expected, {name: self.metric(name) for name in expected})
        self.assertTrue(0 < (self.metric("pl_disk_used_ratio") or 0) < 1)
        self.assertNotIn("} 0\n", "".join(re.findall(r"pl_probe_ok.*\n", (self.export / "state.prom").read_text())))

    def test_five_containers_are_watched_by_default(self) -> None:
        self.runner.containers = {}
        self.collect()
        values = [self.metric(f'pl_container_up{{service="{name}"}}')
                  for name in ("db", "backend", "web", "bot-web", "cloudflared")]
        self.assertEqual([0] * 5, values)

    def test_missing_stopped_or_unhealthy_container_is_down(self) -> None:
        del self.runner.containers["web"]
        self.runner.containers["backend"] = ["running", "unhealthy", "0"]
        self.runner.containers["db"] = ["restarting", "", "9"]
        self.collect()
        values = [self.metric(f'pl_container_up{{service="{name}"}}') for name in ("web", "backend", "db", "bot-web")]
        self.assertEqual([0, 0, 0, 1], values)
        self.assertEqual(9, self.metric('pl_container_restarts_total{service="db"}'))

    def test_starting_container_is_up(self) -> None:
        self.runner.containers["backend"] = ["running", "starting", "0"]
        self.collect()
        self.assertEqual(1, self.metric('pl_container_up{service="backend"}'))

    def test_backup_uses_backup_ok_not_uploaded(self) -> None:
        self.runner.backup_journal.append(journal_entry(NOW - 60, '{"event":"uploaded","file":"x","bytes":1}'))
        self.runner.backup_journal.append(json.dumps({"__REALTIME_TIMESTAMP": "1", "MESSAGE": [1, 2]}))
        self.collect()
        self.assertEqual(NOW - 7200, self.metric("pl_backup_last_success_timestamp_seconds"))

    def test_no_backup_at_all_is_very_late(self) -> None:
        self.runner.backup_journal = []
        self.collect()
        self.assertEqual(0, self.metric("pl_backup_last_success_timestamp_seconds"))

    def test_api_error_is_down(self) -> None:
        self.web.api_status = 502
        self.collect()
        self.assertEqual(0, self.metric("pl_api_up"))

    def test_tunnel_without_connection_is_down(self) -> None:
        self.runner.broken = {"tunnel"}
        self.collect()
        self.assertEqual(0, self.metric("pl_tunnel_connected"))
        self.assertEqual(1, self.metric('pl_probe_ok{probe="tunnel"}'))

    def test_database_command_is_read_only(self) -> None:
        self.collect()
        call = next(call for call in self.runner.calls if "psql" in call)
        self.assertIn("PGOPTIONS=-c default_transaction_read_only=on -c statement_timeout=5000", call)
        self.assertEqual("portallanches_app", call[call.index("-U") + 1])

    def test_docker_timeout_still_writes_the_snapshot_time(self) -> None:
        self.runner.broken = {"ps", "inspect", "logs", "query", "tunnel", "journalctl", "openssl_s_client"}
        self.collect()
        self.assertEqual(NOW, self.metric("pl_snapshot_timestamp_seconds"))
        self.assertEqual(0, self.metric('pl_container_up{service="db"}'))
        names = ("containers", "backup", "database", "logs-web", "logs-db", "host")
        self.assertEqual([0, 0, 0, 0, 0, 1], [self.metric(f'pl_probe_ok{{probe="{name}"}}') for name in names])
        self.collect(NOW + 60)
        self.assertEqual(0, self.metric('pl_probe_ok{probe="logs-db"}'))
        self.assertIsNone(self.metric("pl_backup_last_success_timestamp_seconds"))

    def test_failure_is_reported_once(self) -> None:
        self.runner.broken = {"ps"}
        self.collect()
        self.assertEqual(1, len(self.warnings))
        self.collect(NOW + 60)
        self.assertEqual([], self.warnings)

    def test_slow_probes_run_every_five_minutes(self) -> None:
        for minute in range(6):
            self.collect(NOW + 60 * minute)
        self.assertEqual((2, 6), (self.runner.count("query"), self.runner.count("ps")))
        self.assertEqual(15333043, self.metric("pl_db_size_bytes"))


class LogsTest(CollectorTest):
    def setUp(self) -> None:
        super().setUp()
        self.runner.logs["backend"] = [f"2026-12-28T23:19:30.000000001Z {FAILED_LOGIN}"]

    def test_same_log_line_is_counted_once(self) -> None:
        self.collect()
        self.collect(NOW + 60)
        self.assertEqual(1, self.logins())
        self.assertEqual(1, len((self.export / "events.jsonl").read_text().splitlines()))

    def test_restart_keeps_position_and_counters(self) -> None:
        self.collect()
        self.restart(NOW + 30)
        self.runner.logs["backend"].append(f"2026-12-28T23:20:40.000000001Z {FAILED_LOGIN}")
        self.collect(NOW + 60)
        self.assertEqual((2, 0), (self.logins(), self.resets()))

    def test_first_read_is_limited_in_time_and_size(self) -> None:
        self.collect()
        call = next(call for call in self.runner.calls if call[1] == "logs")
        self.assertEqual("2026-12-28T23:10:00.000000000Z", call[call.index("--since") + 1])
        self.assertEqual("20000", call[call.index("--tail") + 1])

    def test_cursor_in_the_future_uses_now(self) -> None:
        self.collect()
        self.restart(NOW - 7200)
        self.runner.calls.clear()
        self.collect(NOW - 7200)
        call = next(call for call in self.runner.calls if call[1] == "logs" and "backend" in call[-1])
        self.assertEqual("2026-12-28T21:20:00.000000000Z", call[call.index("--since") + 1])

    def test_http_answers_are_counted(self) -> None:
        self.runner.logs["bot-web"] = ["2026-12-28T23:19:30.000000001Z 2026-12-28T23:19:30+00:00 POST 200 1 0.0 US /x"]
        self.collect()
        self.assertEqual(1, self.metric('pl_http_requests_total{source="bot-web",class="2xx"}'))


class PowerLossTest(CollectorTest):
    def test_broken_state_starts_over(self) -> None:
        self.collect()
        good = self.settings.state_file.read_text()
        broken = ["", good[: len(good) // 2], "\0" * 200, "[]", "{}", '{"counters":{"backend/login_failed":"3"},"cursors":{}}',
                  '{"counters":{},"cursors":{"backend":7}}', '{"counters":{},"cursors":{"backend":"ontem"}}',
                  '{"counters":{},"cursors":{},"reported_backup":"x"}']
        for text in broken:
            self.settings.state_file.write_text(text)
            self.restart(NOW + 60)
            self.collect(NOW + 60)
            self.assertEqual((1, NOW + 60), (self.resets(), self.metric("pl_snapshot_timestamp_seconds")), repr(text))
            self.assertTrue((self.root / "state.json.bad").exists())

    def test_binary_state_starts_over(self) -> None:
        self.settings.state_file.write_bytes(b"\xff\xfe\x00")
        self.restart()
        self.collect()
        self.assertEqual(1, self.resets())

    def test_missing_state_is_not_a_reset(self) -> None:
        self.collect()
        self.assertEqual(0, self.resets())

    def test_broken_state_does_not_recount_old_logs(self) -> None:
        self.runner.logs["backend"] = [f"2026-12-28T10:00:00.000000001Z {FAILED_LOGIN}"]
        self.settings.state_file.write_text("{")
        self.restart()
        self.collect()
        self.assertEqual(0, self.logins())

    def test_after_power_loss_reads_since_the_boot(self) -> None:
        state = load_state(self.settings.state_file, NOW, NOW - 120)
        self.assertEqual("2026-12-28T23:18:00.000000000Z", state.cursors["db"])

    def test_broken_snapshot_and_events_are_rebuilt(self) -> None:
        self.collect()
        (self.export / "state.prom").write_text('pl_api_up{x="')
        (self.export / "events.jsonl").write_bytes(b'{"at":"x"}\n{"at":"20\0\0')
        collector.prepare_folders(self.settings)
        self.collect(NOW + 60)
        self.assertEqual(NOW + 60, self.metric("pl_snapshot_timestamp_seconds"))
        self.assertEqual('{"at":"x"}\n', (self.export / "events.jsonl").read_text())


class WatchdogTest(CollectorTest):
    urls = WatchdogUrls(NOTE_URL, BACKUP_URL)

    def pings(self, url: str) -> int:
        return self.web.requested.count(url)

    def test_note_ping_stops_when_api_is_down(self) -> None:
        self.collect(NOW, self.urls)
        self.assertEqual(1, self.pings(NOTE_URL))
        self.web.api_status = 502
        self.collect(NOW + 60, self.urls)
        self.assertEqual(1, self.pings(NOTE_URL))

    def test_backup_ping_once_per_backup(self) -> None:
        self.collect(NOW, self.urls)
        self.collect(NOW + 300, self.urls)
        self.restart(NOW + 600)
        self.collect(NOW + 600, self.urls)
        self.assertEqual(1, self.pings(BACKUP_URL))
        self.runner.backup_journal.append(journal_entry(NOW + 700, '{"event":"backup_ok","file":"y","bytes":1}'))
        self.collect(NOW + 900, self.urls)
        self.assertEqual(2, self.pings(BACKUP_URL))

    def test_old_backup_is_not_reported_as_new(self) -> None:
        self.runner.backup_journal = [journal_entry(NOW - 3 * 86_400, '{"event":"backup_ok"}')]
        self.collect(NOW, self.urls)
        self.assertEqual(0, self.pings(BACKUP_URL))

    def test_ping_failure_does_not_stop_the_snapshot(self) -> None:
        self.web.watchdog_down = True
        self.collect(NOW, self.urls)
        self.assertEqual(NOW, self.metric("pl_snapshot_timestamp_seconds"))
        self.assertNotIn("vigia", "".join(self.warnings))
        self.web.watchdog_down = False
        self.collect(NOW + 60, self.urls)
        self.assertEqual(2, self.pings(BACKUP_URL))

    def test_no_urls_means_no_requests(self) -> None:
        self.collect()
        self.assertEqual(["http://127.0.0.1:18480/api/"], self.web.requested)

    def test_broken_address_does_not_stop_the_snapshot(self) -> None:
        def refuse(url: str) -> int:
            if url == "sem-protocolo":
                raise ValueError("unknown url type")
            return 200

        self.web.fetch_status = refuse  # type: ignore[method-assign]
        self.collect(NOW, WatchdogUrls("sem-protocolo", "sem-protocolo"))
        self.assertEqual(NOW, self.metric("pl_snapshot_timestamp_seconds"))


class SystemToolsTest(unittest.TestCase):
    """O que os falsos escondem: os comandos e o HTTP de verdade."""

    def answer_once(self, reply: bytes) -> str:
        server = socket.create_server(("127.0.0.1", 0))
        self.addCleanup(server.close)

        def serve() -> None:
            connection, _ = server.accept()
            with connection:
                connection.recv(4096)
                connection.sendall(reply)

        threading.Thread(target=serve, daemon=True).start()
        return f"http://127.0.0.1:{server.getsockname()[1]}/api/"

    def test_command_output_error_and_timeout(self) -> None:
        runner = probes.SystemCommandRunner()
        self.assertEqual("oi", runner.run(["cat", "-"], timeout=5, stdin="oi"))
        for args in (["ls", "/nao/existe"], ["sleep", "5"]):
            with self.assertRaises(CommandFailed):
                runner.run(args, timeout=0.2)

    def test_status_of_a_good_answer(self) -> None:
        self.assertEqual(200, collector.fetch_status(self.answer_once(b"HTTP/1.1 200 OK\r\nContent-Length: 0\r\n\r\n")))

    def test_every_bad_answer_is_an_oserror(self) -> None:
        for reply in (b"HTTP/1.1 502 Bad Gateway\r\nContent-Length: 0\r\n\r\n", b"", b"lixo\r\n\r\n"):
            with self.assertRaises(OSError):
                collector.fetch_status(self.answer_once(reply))
        with self.assertRaises(OSError):
            collector.fetch_status("http://127.0.0.1:porta/")


class SettingsTest(unittest.TestCase):
    def test_ignore_never_drops_the_shop_containers(self) -> None:
        settings = CollectorSettings.from_env({"MONITOR_IGNORE": "bot-web cloudflared db web backend"}, Path("/x"))
        self.assertEqual(["db", "backend", "web"], settings.services())

    def test_ignored_tunnel_is_not_probed(self) -> None:
        settings = CollectorSettings.from_env({"MONITOR_IGNORE": "cloudflared"}, Path("/x"))
        self.assertEqual(["db", "backend", "web", "bot-web"], settings.services())

    def test_month_starts_in_the_store_time_zone(self) -> None:
        self.assertIn("America/Sao_Paulo", probes.DATABASE_QUERY)


if __name__ == "__main__":
    unittest.main()
