#!/usr/bin/env python3
"""Envia as regras de alerts.json ao Grafana Cloud. Roda no PC, não no note.

Sem --apply, só mostra as regras. Com --apply, pede o token de uma conta de serviço (papel Editor, validade curta) sem
mostrá-lo na tela. Rodar de novo troca o grupo inteiro pelas regras do arquivo.
Uso: GRAFANA_URL=https://<stack>.grafana.net python3 deploy/monitoring/apply_alerts.py --apply
GRAFANA_DATASOURCE_UID só se a fonte das métricas não for a padrão da conta (grafanacloud-prom).
"""

from __future__ import annotations

import getpass
import json
import os
import sys
import urllib.error
import urllib.request
from collections.abc import Callable, Mapping, Sequence
from pathlib import Path
from typing import Literal, TypedDict

FOLDER = "portallanches"
GROUP = "portallanches"
EVALUATE_SECONDS = 60
Send = Callable[[str, str, dict[str, object]], None]

# `for` é palavra reservada: a forma de função aceita qualquer nome de campo.
AlertRule = TypedDict("AlertRule", {
    "uid": str, "title": str, "query": str, "op": Literal["gt", "lt"], "threshold": float, "for": str,
    "keepFiringFor": str, "noDataState": Literal["OK", "Alerting"], "summary": str, "action": str})


def load_rules() -> list[AlertRule]:
    return json.loads((Path(__file__).parent / "alerts.json").read_text(encoding="utf-8"))


def rule_group(rules: Sequence[AlertRule], datasource_uid: str, folder_uid: str) -> dict[str, object]:
    """Corpo do PUT rule-groups. Ex.: rule_group(load_rules(), "grafanacloud-prom", "portallanches")"""
    return {"title": GROUP, "folderUid": folder_uid, "interval": EVALUATE_SECONDS,
            "rules": [_grafana_rule(rule, datasource_uid, folder_uid) for rule in rules]}


def _grafana_rule(rule: AlertRule, datasource_uid: str, folder_uid: str) -> dict[str, object]:
    return {
        "uid": rule["uid"], "title": rule["title"], "orgID": 1, "folderUID": folder_uid, "ruleGroup": GROUP,
        "condition": "B", "data": _query_and_threshold(rule, datasource_uid), "for": rule["for"],
        # Com este nome, e não o keepFiringFor da documentação, que o Grafana 13.0.2 ignora sem avisar.
        "keep_firing_for": rule["keepFiringFor"], "noDataState": rule["noDataState"],
        # Falha passageira do próprio Grafana não vira aviso.
        "execErrState": "KeepLast",
        "annotations": {"summary": rule["summary"], "description": rule["action"]},
    }


def _query_and_threshold(rule: AlertRule, datasource_uid: str) -> list[dict[str, object]]:
    # O valor e o limite ficam separados: com a comparação na consulta, "tudo bem" viraria "sem dado".
    query = {"refId": "A", "expr": rule["query"], "instant": True, "range": False}
    threshold = {"refId": "B", "type": "threshold", "expression": "A",
                 "datasource": {"type": "__expr__", "uid": "__expr__"},
                 "conditions": [{"evaluator": {"type": rule["op"], "params": [rule["threshold"]]}}]}
    return [
        {"refId": "A", "datasourceUid": datasource_uid, "relativeTimeRange": {"from": 600, "to": 0}, "model": query},
        {"refId": "B", "datasourceUid": "__expr__", "relativeTimeRange": {"from": 0, "to": 0}, "model": threshold},
    ]


def build_request(base_url: str, token: str, method: str, path: str, body: dict[str, object]) -> urllib.request.Request:
    return urllib.request.Request(f"{base_url}{path}", data=json.dumps(body).encode(), method=method, headers={
        "Authorization": f"Bearer {token}", "Content-Type": "application/json",
        # Deixa editar e silenciar as regras pela tela.
        "X-Disable-Provenance": "true"})


def apply(send: Send, datasource_uid: str) -> None:
    try:
        send("POST", "/api/folders", {"uid": FOLDER, "title": "PortalLanches"})
    except urllib.error.HTTPError as error:
        # 409 e 412: a pasta já existe.
        if error.code not in (409, 412):
            raise SystemExit(f"o Grafana recusou criar a pasta: status {error.code} (esperado: 200)") from error
    try:
        send("PUT", f"/api/v1/provisioning/folder/{FOLDER}/rule-groups/{GROUP}",
             rule_group(load_rules(), datasource_uid, FOLDER))
    except urllib.error.HTTPError as error:
        reason = error.read(300).decode("utf-8", "replace")
        raise SystemExit(f"o Grafana recusou as regras: status {error.code} (esperado: 200) {reason}") from error


def main(args: Sequence[str], env: Mapping[str, str], ask_token: Callable[[str], str] = getpass.getpass) -> None:
    for rule in load_rules():
        print(f"{rule['title']}: {rule['query']} {rule['op']} {rule['threshold']} por {rule['for']}")
    if "--apply" not in args:
        print("\nNada foi enviado. Para enviar: --apply")
        return
    base_url = env.get("GRAFANA_URL", "").rstrip("/")
    if not base_url.startswith("https://"):
        raise SystemExit(f"GRAFANA_URL inválida: '{base_url}' (esperado: https://<stack>.grafana.net)")
    token = ask_token("Token da conta de serviço (não aparece na tela): ").strip()

    def send(method: str, path: str, body: dict[str, object]) -> None:
        with urllib.request.urlopen(build_request(base_url, token, method, path, body), timeout=20):
            pass

    apply(send, env.get("GRAFANA_DATASOURCE_UID") or "grafanacloud-prom")
    print(f"\n{len(load_rules())} regras enviadas para {base_url}")


if __name__ == "__main__":
    main(sys.argv[1:], os.environ)
