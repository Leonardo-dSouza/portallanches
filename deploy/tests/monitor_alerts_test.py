#!/usr/bin/env python3
"""Testes das regras de alerta (deploy/monitoring/alerts.json) e do envio delas (apply_alerts.py).

As condições rodam de verdade no promtool, em contêiner. Uso: python3 -I deploy/tests/monitor_alerts_test.py
"""

import json
import re
import subprocess
import sys
import tempfile
import unittest
import urllib.error
from collections.abc import Mapping
from contextlib import redirect_stdout
from io import BytesIO, StringIO
from pathlib import Path

sys.dont_write_bytecode = True
MONITORING = Path(__file__).resolve().parents[1] / "monitoring"
sys.path.insert(0, str(MONITORING))

import apply_alerts  # noqa: E402
from apply_alerts import AlertRule, load_rules, rule_group  # noqa: E402

PROMETHEUS = "prom/prometheus@sha256:a6f2ddb4d32d78318cb4b13444db5bc15121785be19b74599ae1067a9a20761c"
SNAPSHOT = "pl_snapshot_timestamp_seconds"
RULES = {rule["uid"]: rule for rule in load_rules()}


def event(source: str, name: str) -> str:
    return f'pl_events_total{{source="{source}",event="{name}"}}'


def http(status: str) -> str:
    return f'pl_http_requests_total{{source="bot-web",class="{status}"}}'


def up(service: str) -> str:
    return f'pl_container_up{{service="{service}"}}'


def jump(count: int) -> str:
    """Contador parado em 0 por 40 min, que sobe `count` em 2 min e para. A conferência é aos 45 min."""
    return f"0x40 {count // 2} {count}x60"


class Case:
    """Um cenário: séries, a regra, o minuto e se ela deve estar disparada."""

    def __init__(self, name: str, uid: str, minute: int, firing: bool, series: Mapping[str, str]) -> None:
        self.name, self.uid, self.minute, self.firing, self.series = name, uid, minute, firing, series

    def as_promtool(self) -> dict[str, object]:
        expr = f'count(ALERTS{{alertname="{self.uid}",alertstate="firing"}}) or vector(0)'
        return {
            "name": self.name, "interval": "1m",
            "input_series": [{"series": series, "values": values} for series, values in self.series.items()],
            "promql_expr_test": [{"expr": expr, "eval_time": f"{self.minute}m",
                                  "exp_samples": [{"labels": "{}", "value": int(self.firing)}]}],
        }


GAP_3 = {SNAPSHOT: "0+60x30 _x3 2040+60x60"}
GAP_20 = {SNAPSHOT: "0+60x30 _x20 3060+60x60"}
STUCK = {SNAPSHOT: "0+60x30 1800x30"}
QUIET = {event(source, name): "0x1500" for source, name in (
    ("web", "http_500"), ("web", "http_unavailable"), ("db", "db_crash"), ("backend", "login_failed"),
    ("backend", "whatsapp_token_rejected"), ("backend", "whatsapp_answer_failed"), ("bot-web", "bot_rejected"))} | {
    http("2xx"): "0x1500", SNAPSHOT: "0+60x1500", "pl_api_up": "1x1500", up("backend"): "1x1500",
    'pl_container_oom_kills_total{service="db"}': "0x1500", "pl_tunnel_connected": "1x1500",
    "pl_backup_last_success_timestamp_seconds": "0x1500", "pl_disk_used_ratio": "0.26x1500",
    "pl_cert_expiry_timestamp_seconds": "9000000x1500", "pl_assistant_month_cost_usd": "0.08x1500",
    'pl_probe_ok{probe="host"}': "1x1500"}

CASES = [
    Case("queda de 3 min não avisa", "pl-sem-sinal", 34, False, GAP_3),
    Case("queda de 20 min avisa", "pl-sem-sinal", 37, True, GAP_20),
    Case("logo depois da volta ainda segura", "pl-sem-sinal", 55, True, GAP_20),
    Case("dez minutos depois da volta, some", "pl-sem-sinal", 65, False, GAP_20),
    Case("coletor travado avisa", "pl-sem-sinal", 40, True, STUCK),
    Case("API 2 min fora, como num deploy", "pl-api", 34, False, {"pl_api_up": "1x31 0x1 1x60"}),
    Case("API 4 min fora", "pl-api", 36, True, {"pl_api_up": "1x31 0x3 1x60"}),
    Case("backend 2 min fora, como num deploy", "pl-conteiner", 34, False, {up("backend"): "1x31 0x1 1x60"}),
    Case("backend 4 min fora", "pl-conteiner", 36, True, {up("backend"): "1x31 0x3 1x60"}),
    Case("banco morto por falta de memória", "pl-banco", 45, True,
         {'pl_container_oom_kills_total{service="db"}': jump(1), event("db", "db_crash"): "0x100"}),
    Case("banco caiu por outro motivo", "pl-banco", 45, True, {event("db", "db_crash"): jump(1)}),
    Case("backup com 25 h", "pl-backup", 25 * 60, False, {"pl_backup_last_success_timestamp_seconds": "0x1700"}),
    Case("backup com 26 h 35 min", "pl-backup", 26 * 60 + 35, True, {"pl_backup_last_success_timestamp_seconds": "0x1700"}),
    Case("disco em 79%", "pl-disco", 20, False, {"pl_disk_used_ratio": "0.79x60"}),
    Case("disco em 81%", "pl-disco", 20, True, {"pl_disk_used_ratio": "0.81x60"}),
    Case("um erro 500", "pl-erro-500", 45, False, {event("web", "http_500"): jump(1)}),
    Case("dois erros 500", "pl-erro-500", 45, True, {event("web", "http_500"): jump(2)}),
    Case("cinco 502, como num deploy", "pl-indisponivel", 45, False, {event("web", "http_unavailable"): jump(5)}),
    Case("seis 502", "pl-indisponivel", 45, True, {event("web", "http_unavailable"): jump(6)}),
    Case("certificado com 20 dias e 1 h", "pl-certificado", 60, False, {"pl_cert_expiry_timestamp_seconds": "1735200x300"}),
    Case("certificado com menos de 20 dias", "pl-certificado", 190, True, {"pl_cert_expiry_timestamp_seconds": "1735200x300"}),
    Case("token recusado", "pl-bot-parado", 45, True, {event("backend", "whatsapp_token_rejected"): jump(1)}),
    Case("IA sem crédito", "pl-bot-parado", 45, True, {event("backend", "assistant_no_credit"): jump(1)}),
    Case("duas falhas do bot", "pl-bot-falhando", 45, False, {event("backend", "whatsapp_answer_failed"): jump(2)}),
    Case("três falhas do bot, de tipos diferentes", "pl-bot-falhando", 45, True,
         {event("backend", "whatsapp_answer_failed"): jump(2), event("backend", "bot_action_failed"): jump(1)}),
    Case("túnel 5 min sem conexão", "pl-tunel", 45, False, {"pl_tunnel_connected": "1x35 0x4 1x60"}),
    Case("túnel 25 min sem conexão", "pl-tunel", 60, True, {"pl_tunnel_connected": "1x35 0x60"}),
    Case("o dia mais cheio do bot em 10 min", "pl-bot-movimento", 45, False, {http("2xx"): jump(34), event("bot-web", "bot_rejected"): "0x100"}),
    Case("300 pedidos em 10 min", "pl-bot-movimento", 45, True, {http("2xx"): jump(300), event("bot-web", "bot_rejected"): "0x100"}),
    Case("20 recusas", "pl-bot-movimento", 45, False, {event("bot-web", "bot_rejected"): jump(20), http("4xx"): jump(20)}),
    Case("30 recusas", "pl-bot-movimento", 45, True,
         {event("bot-web", "bot_rejected"): jump(16), event("bot-web", "bot_rate_limited"): jump(14),
          http("4xx"): jump(30)}),
    Case("nove logins recusados", "pl-logins", 45, False, {event("backend", "login_failed"): jump(9)}),
    Case("dez logins recusados", "pl-logins", 45, True, {event("backend", "login_failed"): jump(10)}),
    Case("IA em US$ 3,90", "pl-custo-ia", 20, False, {"pl_assistant_month_cost_usd": "3.9x60"}),
    Case("IA em US$ 4,10", "pl-custo-ia", 20, True, {"pl_assistant_month_cost_usd": "4.1x60"}),
    Case("uma leitura que falhou", "pl-leitura", 45, False, {'pl_probe_ok{probe="backup"}': "1x35 0x5 1x60"}),
    Case("leitura falhando há 40 min", "pl-leitura", 75, True, {'pl_probe_ok{probe="backup"}': "1x35 0x60"}),
]

# Recesso: loja fechada, nenhum pedido e bot parado por um dia inteiro. Nenhuma regra pode disparar em hora nenhuma.
RECESS = {"name": "recesso sem movimento", "interval": "1m",
          "input_series": [{"series": series, "values": values} for series, values in QUIET.items()],
          "promql_expr_test": [{"expr": 'count(ALERTS{alertstate="firing"}) or vector(0)', "eval_time": f"{hour}h",
                                "exp_samples": [{"labels": "{}", "value": 0}]} for hour in (1, 6, 12, 18, 24)]}

# Note desligado por 19 h, com o último backup já velho: no Grafana só "Sem sinal" avisa. O backup sem dado fica calado
# lá, e quem avisa dele é o Healthchecks.
OFF_SERIES = {**{series: values.replace("x1500", "x60") for series, values in QUIET.items()},
              "pl_backup_last_success_timestamp_seconds": "-36000x60"}
NOTE_OFF = {"name": "note desligado", "interval": "1m",
            "input_series": [{"series": series, "values": values} for series, values in OFF_SERIES.items()],
            "promql_expr_test": [{"expr": 'count by (alertname) (ALERTS{alertstate="firing"})', "eval_time": "20h",
                                  "exp_samples": [{"labels": '{alertname="pl-sem-sinal"}', "value": 1}]}]}


def as_prometheus(rule: AlertRule) -> dict[str, object]:
    sign = {"gt": ">", "lt": "<"}[rule["op"]]
    return {"alert": rule["uid"], "expr": f"({rule['query']}) {sign} {rule['threshold']}", "for": rule["for"],
            "keep_firing_for": rule["keepFiringFor"]}


class ConditionsTest(unittest.TestCase):
    def test_every_condition_in_promtool(self) -> None:
        with tempfile.TemporaryDirectory() as name:
            folder = Path(name)
            folder.chmod(0o755)
            groups = [{"name": "g", "interval": "1m", "rules": [as_prometheus(rule) for rule in RULES.values()]}]
            # JSON também é YAML: o promtool lê os dois.
            (folder / "rules.yml").write_text(json.dumps({"groups": groups}))
            (folder / "tests.yml").write_text(json.dumps({
                "rule_files": ["rules.yml"], "evaluation_interval": "1m", "tests": [RECESS, NOTE_OFF, *(case.as_promtool() for case in CASES)]}))
            done = subprocess.run(["docker", "run", "--rm", "--network", "none", "-v", f"{folder}:/r:ro", "--entrypoint",
                                   "promtool", PROMETHEUS, "test", "rules", "/r/tests.yml"],
                                  capture_output=True, text=True, timeout=120, check=False)
        self.assertEqual(0, done.returncode, done.stdout + done.stderr)

    def test_every_rule_is_seen_firing(self) -> None:
        self.assertEqual(set(RULES), {case.uid for case in CASES if case.firing})


class RulesFileTest(unittest.TestCase):
    def test_sixteen_unique_rules(self) -> None:
        self.assertEqual((16, 16), (len(load_rules()), len(RULES)))

    def test_only_the_no_signal_rule_fires_without_data(self) -> None:
        self.assertEqual({"pl-sem-sinal"}, {uid for uid, rule in RULES.items() if rule["noDataState"] == "Alerting"})

    def test_metrics_and_events_exist_in_the_collector(self) -> None:
        sources = "".join((MONITORING / f"{name}.py").read_text() for name in ("collector", "probes", "snapshot"))
        listed = (MONITORING / "log_filter.py").read_text()
        for rule in RULES.values():
            for metric in re.findall(r"pl_[a-z0-9_]+", rule["query"]):
                self.assertIn(f'"{metric}"', sources, rule["uid"])
            for names in re.findall(r'event=~?"([a-z_0-9|]+)"', rule["query"]):
                for name in names.split("|"):
                    self.assertIn(f'"{name}"', listed, rule["uid"])

    def test_every_alert_says_what_to_do(self) -> None:
        self.assertTrue(all(len(rule["summary"]) > 20 and len(rule["action"]) > 20 for rule in RULES.values()))


class FakeGrafana:
    """Guarda os pedidos. A pasta já existe (409); `refuse` = o status que o envio das regras recebe."""

    def __init__(self, refuse: int = 0) -> None:
        self.refuse = refuse
        self.requests: list[tuple[str, str, dict[str, object]]] = []

    def send(self, method: str, path: str, body: dict[str, object]) -> None:
        self.requests.append((method, path, body))
        status = 409 if path == "/api/folders" else self.refuse
        if status:
            raise urllib.error.HTTPError(path, status, "recusado", {}, BytesIO(b"{}"))  # type: ignore[arg-type]


class ApplyTest(unittest.TestCase):
    def test_group_has_value_and_threshold_apart(self) -> None:
        group = rule_group(load_rules(), "fonte", "pasta")
        rule = next(item for item in group["rules"] if item["uid"] == "pl-sem-sinal")  # type: ignore[union-attr]
        query, threshold = rule["data"]
        self.assertEqual(("fonte", RULES["pl-sem-sinal"]["query"], True),
                         (query["datasourceUid"], query["model"]["expr"], query["model"]["instant"]))
        self.assertNotIn("> 300", query["model"]["expr"])
        self.assertEqual([{"evaluator": {"type": "gt", "params": [300]}}], threshold["model"]["conditions"])
        self.assertEqual(("B", "Alerting", "KeepLast", 60),
                         (rule["condition"], rule["noDataState"], rule["execErrState"], group["interval"]))

    def test_keep_firing_uses_the_name_grafana_reads(self) -> None:
        # A documentação da API diz keepFiringFor, mas o Grafana 13.0.2 ignora esse nome sem avisar e grava 0s.
        group = rule_group(load_rules(), "fonte", "pasta")
        self.assertEqual({"10m"}, {rule.get("keep_firing_for") for rule in group["rules"]})  # type: ignore[union-attr]

    def test_existing_folder_is_fine_and_rules_are_sent_once(self) -> None:
        grafana = FakeGrafana()
        apply_alerts.apply(grafana.send, "fonte")
        self.assertEqual([("POST", "/api/folders"),
                          ("PUT", "/api/v1/provisioning/folder/portallanches/rule-groups/portallanches")],
                         [request[:2] for request in grafana.requests])

    def test_refusal_stops_with_the_status(self) -> None:
        with self.assertRaisesRegex(SystemExit, "403"):
            apply_alerts.apply(FakeGrafana(refuse=403).send, "fonte")

    def test_without_apply_nothing_is_sent_nor_asked(self) -> None:
        with redirect_stdout(StringIO()) as output:
            apply_alerts.main([], {}, ask_token=lambda prompt: self.fail("pediu o token"))
        self.assertIn("Sem sinal", output.getvalue())

    def test_address_must_be_https(self) -> None:
        with self.assertRaisesRegex(SystemExit, "GRAFANA_URL"):
            with redirect_stdout(StringIO()):
                apply_alerts.main(["--apply"], {"GRAFANA_URL": "http://exemplo.com.br"}, lambda prompt: "token-ficticio")

    def test_token_only_goes_in_the_header(self) -> None:
        request = apply_alerts.build_request("https://x.exemplo.com.br", "token-ficticio", "PUT", "/api/x", {"a": 1})
        self.assertEqual("Bearer token-ficticio", request.get_header("Authorization"))
        self.assertNotIn("token-ficticio", request.full_url + str(request.data))


if __name__ == "__main__":
    unittest.main()
