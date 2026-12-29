#!/usr/bin/env python3
"""Testes de deploy/monitoring/snapshot.py (contadores e arquivos do monitoramento).

Uso: python3 -I deploy/tests/monitor_snapshot_test.py
"""

import json
import os
import stat
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "monitoring"))

import snapshot  # noqa: E402
from log_filter import EVENTS_BY_SOURCE, SafeEvent  # noqa: E402
from snapshot import EventCounters, Gauge, append_events, render_prom, repair_events, write_atomically  # noqa: E402

EVENT = SafeEvent("2026-12-28T22:46:02Z", "backend", "login_failed", {})
KEY = {"source": "backend", "event": "login_failed"}


class TemporaryFolderTest(unittest.TestCase):
    def setUp(self) -> None:
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.target = self.folder / "events.jsonl"


class EventCountersTest(unittest.TestCase):
    def value(self, counters: EventCounters, name: str, labels: dict[str, str]) -> float:
        return next(gauge.value for gauge in counters.gauges() if gauge.name == name and gauge.labels == labels)

    def test_every_event_starts_at_zero(self) -> None:
        gauges = [gauge for gauge in EventCounters({}).gauges() if gauge.name == "pl_events_total"]
        expected = {(source, event) for source, events in EVENTS_BY_SOURCE.items() for event in events}
        self.assertEqual(expected, {(gauge.labels["source"], gauge.labels["event"]) for gauge in gauges})
        self.assertEqual({0}, {gauge.value for gauge in gauges})

    def test_counts_survive_a_restart(self) -> None:
        counters = EventCounters({})
        counters.add(EVENT)
        counters.add_http("bot-web", "2xx")
        again = EventCounters(json.loads(json.dumps(counters.to_saved())))
        again.add(EVENT)
        self.assertEqual(2, self.value(again, "pl_events_total", KEY))
        self.assertEqual(1, self.value(again, "pl_http_requests_total", {"source": "bot-web", "class": "2xx"}))

    def test_saved_event_that_left_the_list_is_dropped(self) -> None:
        self.assertNotIn("backend/antigo", EventCounters({"backend/antigo": 3}).to_saved())

    def test_series_stay_under_one_hundred(self) -> None:
        self.assertLess(len(EventCounters({}).gauges()), 100)


class RenderPromTest(unittest.TestCase):
    def test_groups_escapes_and_types(self) -> None:
        text = render_prom([Gauge("pl_a_total", 2, {"x": 'a"b\\c\nd'}), Gauge("pl_b", 0.5, {}), Gauge("pl_a_total", 3, {"x": "z"})])
        self.assertEqual('# TYPE pl_a_total counter\npl_a_total{x="a\\"b\\\\c\\nd"} 2\npl_a_total{x="z"} 3\n'
                         "# TYPE pl_b gauge\npl_b 0.5\n", text)

    def test_large_numbers_keep_all_digits(self) -> None:
        self.assertIn("pl_t 1798502762.25\n", render_prom([Gauge("pl_t", 1798502762.25, {})]))


class WriteAtomicallyTest(TemporaryFolderTest):
    def test_leaves_only_the_private_final_file(self) -> None:
        write_atomically(self.target, "um")
        write_atomically(self.target, "dois")
        self.assertEqual(["events.jsonl"], os.listdir(self.folder))
        self.assertEqual(("dois", 0o600), (self.target.read_text(), stat.S_IMODE(self.target.stat().st_mode)))

    def test_syncs_the_file_before_the_rename_and_the_folder_after(self) -> None:
        calls: list[str] = []
        real_replace = os.replace

        def fake_replace(source: Path, target: Path) -> None:
            calls.append("replace")
            real_replace(source, target)

        with mock.patch.object(snapshot.os, "fsync", lambda number: calls.append("fsync")), \
                mock.patch.object(snapshot.os, "replace", fake_replace):
            write_atomically(self.target, "x")
        self.assertEqual(["fsync", "replace", "fsync"], calls)


class EventsFileTest(TemporaryFolderTest):
    def test_one_json_line_per_event(self) -> None:
        append_events(self.target, [EVENT, SafeEvent("2026-12-28T22:47:00Z", "web", "http_500", {"status": 500})])
        lines = [json.loads(line) for line in self.target.read_text().splitlines()]
        self.assertEqual({"at": "2026-12-28T22:46:02Z", "source": "backend", "event": "login_failed"}, lines[0])
        self.assertEqual(500, lines[1]["status"])

    def test_rotates_and_keeps_a_single_old_copy(self) -> None:
        for _ in range(9):
            append_events(self.target, [EVENT, EVENT], max_bytes=300)
        self.assertEqual(["events.jsonl", "events.jsonl.1"], sorted(os.listdir(self.folder)))
        self.assertLess(self.target.stat().st_size, 600)

    def test_no_events_creates_an_empty_file(self) -> None:
        append_events(self.target, [])
        self.assertEqual(b"", self.target.read_bytes())

    def test_repair_keeps_only_whole_lines(self) -> None:
        good = b'{"at":"x"}\n'
        cases = {b"": b"", good: good, good + b'{"at":"2026': good, good + b"\0" * 20: good, b"\0" * 20: b"",
                 good + b"\0" * 20 + b"\n" + good: good, good + b'{"at"\n': good}
        for broken, expected in cases.items():
            self.target.write_bytes(broken)
            repair_events(self.target)
            self.assertEqual(expected, self.target.read_bytes(), broken)

    def test_repair_without_a_file_does_nothing(self) -> None:
        repair_events(self.target)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
