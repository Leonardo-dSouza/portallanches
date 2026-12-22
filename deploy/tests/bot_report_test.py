#!/usr/bin/env python3
"""Testes de deploy/lib/bot_report.py (resumo dos acessos às rotas públicas do bot do WhatsApp).

Uso: python3 -I deploy/tests/bot_report_test.py   (o CI roda no job `scripts`)
"""

import sys
import unittest
from pathlib import Path

# Sem __pycache__ em deploy/lib (o checkout do note fica limpo para o `git reset --hard` do deploy).
sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "lib"))

from bot_report import parse_access, parse_ignored, render_report  # noqa: E402

REJECTED = "2026-12-22T02:04:11+00:00 POST 401 512 0.004 NL /webhook/whatsapp"
IGNORED = '{"event":"whatsapp_ignored","last4":"6666","reason":"unknown_phone","at":"2026-12-22T14:00:00.000Z"}'


class ParseAccessTest(unittest.TestCase):
    def test_reads_fields_and_uses_the_local_day(self) -> None:
        access = parse_access(REJECTED)
        assert access is not None
        # 02h04 UTC ainda é a noite anterior na loja.
        self.assertEqual("2026-12-21", access.day)
        self.assertEqual(("401", "NL", "/webhook/whatsapp"), (access.status, access.country, access.path))

    def test_path_with_spaces_does_not_shift_fields(self) -> None:
        access = parse_access("2026-12-22T12:00:00+00:00 GET 404 90 0.000 - /a 200 b")
        assert access is not None
        self.assertEqual(("404", "/a 200 b"), (access.status, access.path))

    def test_ignores_other_log_lines(self) -> None:
        for line in ("", "/docker-entrypoint.sh: ready for start up", "2026/12/22 [error] 7#7: *1 limiting requests",
                     "ontem GET 200 1 0.0 BR /privacidade"):
            self.assertIsNone(parse_access(line), line)


class ParseIgnoredTest(unittest.TestCase):
    def test_reads_ignored_phone(self) -> None:
        ignored = parse_ignored(IGNORED)
        assert ignored is not None
        self.assertEqual(("2026-12-22", "unknown_phone", "6666"), (ignored.day, ignored.reason, ignored.last4))

    def test_ignores_other_events_and_broken_json(self) -> None:
        for line in ("", "texto", "{quebrado", "[1]", '{"event":"whatsapp_disabled","problem":"x"}',
                     '{"event":"whatsapp_ignored"}'):
            self.assertIsNone(parse_ignored(line), line)


class RenderReportTest(unittest.TestCase):
    def test_groups_by_day_kind_and_country(self) -> None:
        burst = REJECTED.replace(" 401 ", " 429 ")
        report = render_report([REJECTED, REJECTED, burst], [IGNORED])
        self.assertRegex(report, r"2026-12-21 +2 +webhook: assinatura inválida \(401\) +NL 2")
        self.assertRegex(report, r"2026-12-21 +1 +webhook: rajada barrada \(429\) +NL 1")
        self.assertRegex(report, r"2026-12-22 +1 +número fora da lista +final 6666: 1")

    def test_unknown_status_and_path_still_appear(self) -> None:
        report = render_report(["2026-12-22T12:00:00+00:00 GET 418 90 0.000 BR /webhook/whatsapp",
                                "2026-12-22T12:00:00+00:00 GET 404 90 0.000 BR /x"], [])
        self.assertIn("webhook: resposta 418", report)
        self.assertIn("outro caminho (404)", report)

    def test_says_when_there_is_nothing(self) -> None:
        self.assertIn("nenhum acesso", render_report([], []))
        self.assertIn("nenhum número ignorado", render_report([], []))


if __name__ == "__main__":
    unittest.main()
