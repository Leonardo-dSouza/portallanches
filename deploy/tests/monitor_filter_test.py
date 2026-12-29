#!/usr/bin/env python3
"""Testes de deploy/monitoring/log_filter.py: o que pode sair do note (monitoramento, 2026-12-28).

Todos os dados pessoais daqui são inventados. Uso: python3 -I deploy/tests/monitor_filter_test.py
"""

import json
import re
import sys
import unittest
from dataclasses import asdict
from pathlib import Path

sys.dont_write_bytecode = True
REPO_DIR = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_DIR / "deploy" / "monitoring"))

from log_filter import CLOSED_VALUES, EVENTS_BY_SOURCE, SafeEvent, http_class, safe_event  # noqa: E402

AT = "2026-12-28T22:46:02.000000001Z"
SECRETS = ("5511900000001", "Fulana de Teste", "fulana", "Rua Exemplo, 123", "203.0.113.7", "token-ficticio",
           "35261200000000000000650010000000011000000019")
ALLOWED_FIELDS = ("status", "errorCode", "error", "code", "step", "action", "reason", "ms", "durationMs", "inputTokens")
NOT_LOGGED_IN_PRODUCTION = {"close", "text", "app_db_role_ready"}


def web_line(status: int, request: str = "GET /api/orders HTTP/2.0", referer: str = "-") -> str:
    return f'203.0.113.7 - - [28/Dec/2026:22:46:02 +0000] "{request}" {status} 552 "{referer}" "Mozilla/5.0" "-"'


def bot_line(status: int, method: str = "POST") -> str:
    return f"2026-12-28T22:59:26+00:00 {method} {status} 1272 0.003 US /webhook/whatsapp"


def lines_with(secret: str) -> list[str]:
    """Os lugares onde um dado pessoal pode aparecer numa linha de log."""
    events = [name for names in EVENTS_BY_SOURCE.values() for name in names]
    json_lines = [json.dumps({"event": event, **{field: secret for field in ALLOWED_FIELDS}, "extra": secret})
                  for event in events]
    return json_lines + [
        json.dumps({"event": secret}), json.dumps([secret]), '{"event":"login_failed","origin":"' + secret,
        f"[Nest] 1  - 12/28/2026, 10:46:02 PM   ERROR [ExceptionsHandler] {secret}",
        web_line(500, f"GET /api/{secret}/x?name={secret} HTTP/2.0", f"https://exemplo.com.br/?q={secret}"),
        web_line(502, f"{secret} /api/orders HTTP/2.0"),
        f"2026-12-28T22:59:26+00:00 POST 502 1272 0.003 {secret} /webhook/whatsapp?hub.verify_token={secret}",
        f"2026-12-28 22:46:02.235 UTC [1] a@b app=x client={secret} ERROR:  duplicate key",
        f"2026-12-28 22:46:02.235 UTC [1] a@b DETAIL:  Key (phone)=({secret}) already exists. FATAL:  {secret}",
        f"2026-12-29T00:38:59Z ERR Failed to dial a quic connection error={secret} ip={secret}",
    ]


class PersonalDataTest(unittest.TestCase):
    def test_no_secret_leaves_from_any_source(self) -> None:
        for source in EVENTS_BY_SOURCE:
            for secret in SECRETS:
                for line in lines_with(secret):
                    event = safe_event(source, AT, line)
                    text = json.dumps(asdict(event), ensure_ascii=False) if event else ""
                    self.assertNotIn(secret, text, f"{source}: {line}")

    def test_login_failed_keeps_only_the_name(self) -> None:
        event = safe_event("backend", AT, '{"event":"login_failed","origin":"203.0.113.7","username":"fulana"}')
        self.assertEqual(SafeEvent(AT, "backend", "login_failed", {}), event)

    def test_ignored_phone_drops_last4(self) -> None:
        event = safe_event("backend", AT, '{"event":"whatsapp_ignored","last4":"0001","reason":"unknown_phone"}')
        assert event is not None
        self.assertEqual({"reason": "unknown_phone"}, event.fields)

    def test_unknown_event_has_no_text(self) -> None:
        event = safe_event("backend", AT, '{"event":"fulana_comprou","reason":"unknown_phone"}')
        self.assertEqual(SafeEvent(AT, "backend", "unknown_event", {}), event)
        self.assertEqual(event, safe_event("backend", AT, '{"event":["fulana"]}'))


class BackendTest(unittest.TestCase):
    def fields_of(self, line: str) -> tuple[str, dict[str, str | int]]:
        event = safe_event("backend", AT, line)
        assert event is not None
        return event.event, event.fields

    def test_run_keeps_numbers_and_known_codes(self) -> None:
        line = ('{"event":"assistant_run","runId":3,"userId":1,"status":"FAILED","errorCode":"PROVIDER_LIMIT",'
                '"detail":"status=429 type=rate_limit_error","tools":["x"],"costMicroUsd":120,"durationMs":true}')
        self.assertEqual(("assistant_run", {"status": "FAILED", "errorCode": "PROVIDER_LIMIT", "costMicroUsd": 120}),
                         self.fields_of(line))

    def test_no_credit_becomes_its_own_event(self) -> None:
        name, _ = self.fields_of('{"event":"assistant_run","status":"FAILED","errorCode":"PROVIDER_NO_CREDIT"}')
        self.assertEqual("assistant_no_credit", name)

    def test_new_bot_events_are_accepted(self) -> None:
        line = '{"event":"bot_action_failed","userId":1,"action":"expense","step":"confirm","error":"TypeError"}'
        self.assertEqual(("bot_action_failed", {"action": "expense", "step": "confirm", "error": "TypeError"}),
                         self.fields_of(line))
        # `action` e `step` só saem depois de cadastrados: a lista é fechada.
        unknown = '{"event":"bot_action_answered","action":"maria","step":"padaria","ms":80}'
        self.assertEqual(("bot_action_answered", {"ms": 80}), self.fields_of(unknown))

    def test_bot_action_names_match_the_backend(self) -> None:
        source = (REPO_DIR / "backend" / "src" / "bot-actions" / "bot-action-log.ts").read_text(encoding="utf-8")
        for key, kind in (("action", "BotActionName"), ("step", "BotActionStep")):
            union = re.search(rf"export type {kind} =([^;]+);", source)
            assert union, f"tipo {kind} não achado em bot-action-log.ts"
            names = set(re.findall(r"'([a-z]+)'", union.group(1)))
            self.assertTrue(names and names <= CLOSED_VALUES[key], f"{key}: {names - CLOSED_VALUES[key]}")

    def test_error_class_and_prisma_code(self) -> None:
        line = '{"event":"prisma_error","name":"PrismaClientKnownRequestError","code":"P2010","summary":"Invalid"}'
        self.assertEqual(("prisma_error", {"code": "P2010"}), self.fields_of(line))
        self.assertEqual({"error": "TypeError"}, self.fields_of('{"event":"whatsapp_receive_failed","error":"TypeError"}')[1])

    def test_nest_error_with_colors(self) -> None:
        line = "\x1b[31m[Nest] 1  - \x1b[39m12/28/2026, 10:46:02 PM \x1b[31m  ERROR\x1b[39m \x1b[38;5;3m[X] \x1b[39mfalhou"
        self.assertEqual(("api_error", {}), self.fields_of(line))

    def test_other_text_is_not_an_event(self) -> None:
        for line in ("", "    at Object.run (file.js:1:2)", "[Nest] 1  - 12/28/2026   LOG [X] pronto", '{"event":'):
            self.assertIsNone(safe_event("backend", AT, line), line)

    def test_every_event_in_the_backend_code_is_listed(self) -> None:
        # Só o `event:` seguido de nomes entre aspas, inclusive as uniões de tipo do TypeScript.
        union = re.compile(r"event:\s*((?:\|?\s*'[a-z_]+'\s*)+)")
        found: set[str] = set()
        for path in (REPO_DIR / "backend" / "src").rglob("*.ts"):
            if not path.name.endswith((".spec.ts", ".fixture.ts")):
                for names in union.findall(path.read_text(encoding="utf-8")):
                    found.update(re.findall(r"'([a-z_]+)'", names))
        self.assertIn("whatsapp_answer_failed", found)
        self.assertEqual(set(), found - NOT_LOGGED_IN_PRODUCTION - set(EVENTS_BY_SOURCE["backend"]),
                         "evento novo no backend: acrescente em deploy/monitoring/log_filter.py")


class OtherSourcesTest(unittest.TestCase):
    def name_of(self, source: str, line: str) -> str | None:
        event = safe_event(source, AT, line)
        return event.event if event else None

    def test_web_error_keeps_route_without_id(self) -> None:
        event = safe_event("web", AT, web_line(500, "POST /api/orders/901/items?name=Fulana HTTP/2.0"))
        self.assertEqual(SafeEvent(AT, "web", "http_500", {"status": 500, "method": "POST", "route": "orders"}), event)

    def test_web_unavailable(self) -> None:
        self.assertEqual(["http_unavailable"] * 3, [self.name_of("web", web_line(code)) for code in (502, 503, 504)])

    def test_web_success_is_not_an_event(self) -> None:
        self.assertIsNone(self.name_of("web", web_line(200)))
        self.assertEqual("2xx", http_class(web_line(200)))

    def test_http_class_reads_both_formats(self) -> None:
        self.assertEqual(["4xx", "2xx", None], [http_class(line) for line in (bot_line(401), bot_line(200), "outra")])

    def test_bot_rejections(self) -> None:
        names = [self.name_of("bot-web", bot_line(code)) for code in (200, 401, 403, 404, 429, 500, 502)]
        self.assertEqual([None, "bot_rejected", "bot_rejected", None, "bot_rate_limited", "http_500",
                          "http_unavailable"], names)

    def test_postgres_levels(self) -> None:
        prefix = "2026-12-28 22:46:02.235 UTC [1] a@b app=x client=[local] "
        cases = {"ERROR:  x": "db_error", "FATAL:  x": "db_fatal", "PANIC:  x": "db_crash", "LOG:  checkpoint": None,
                 "LOG:  server process (PID 9) was terminated by signal 9: Killed": "db_crash",
                 "LOG:  database system was not properly shut down; automatic recovery in progress": "db_recovered",
                 "STATEMENT:  select 'ERROR:  x'": None}
        for text, expected in cases.items():
            self.assertEqual(expected, self.name_of("db", prefix + text), text)

    def test_tunnel_errors(self) -> None:
        self.assertEqual("tunnel_error", self.name_of("cloudflared", "2026-12-29T00:38:59Z ERR Failed to dial"))
        self.assertIsNone(self.name_of("cloudflared", "2026-12-29T00:38:59Z INF Registered"))


if __name__ == "__main__":
    unittest.main()
