#!/usr/bin/env python3
"""Resume os acessos às rotas públicas do bot do WhatsApp (2026-12-21): quem chama é o deploy/bot-report.sh.

Lê o log do nginx do `bot-web` (formato `acessos` de frontend/nginx-bot.conf) e as linhas `whatsapp_ignored` do
backend. Os dois já nascem sem IP, texto, token nem telefone inteiro.

Uso: python3 -I -B deploy/lib/bot_report.py <log do bot-web> <log do backend>
"""

from __future__ import annotations

import json
import sys
from collections import Counter
from collections.abc import Iterable
from datetime import datetime
from pathlib import Path
from typing import NamedTuple
from zoneinfo import ZoneInfo

# O log sai em UTC; o dia que interessa é o da loja.
STORE_ZONE = ZoneInfo("America/Sao_Paulo")
WEBHOOK_PATH = "/webhook/whatsapp"
PRIVACY_PATH = "/privacidade"
WEBHOOK_KINDS = {
    "200": "webhook: aceito",
    "201": "webhook: aceito",
    "401": "webhook: assinatura inválida",
    "403": "webhook: método ou verificação recusados",
    "404": "webhook: bot desligado",
    "413": "webhook: corpo grande demais",
    "429": "webhook: rajada barrada",
    "502": "webhook: backend fora do ar",
    "504": "webhook: backend fora do ar",
}
IGNORED_KINDS = {
    "unknown_phone": "número fora da lista",
    "not_active_admin": "número da lista sem admin ativo",
}


class Access(NamedTuple):
    day: str
    status: str
    country: str
    path: str


class Ignored(NamedTuple):
    day: str
    reason: str
    last4: str


class Row(NamedTuple):
    day: str
    kind: str
    detail: str


def _store_day(timestamp: str) -> str | None:
    try:
        moment = datetime.fromisoformat(timestamp)
    except ValueError:
        return None
    return moment.astimezone(STORE_ZONE).date().isoformat()


def parse_access(line: str) -> Access | None:
    """Lê uma linha de acesso do bot-web; None para qualquer outra linha do contêiner.

    Ex.: parse_access("2026-12-22T12:00:00+00:00 POST 401 512 0.004 NL /webhook/whatsapp").status == "401"
    """
    # O caminho vem por último porque quem chama escolhe o que há nele, até espaço.
    fields = line.rstrip("\n").split(" ", 6)
    if len(fields) != 7:
        return None
    timestamp, _method, status, _size, _seconds, country, path = fields
    day = _store_day(timestamp)
    if day is None or not status.isdigit():
        return None
    return Access(day, status, country, path)


def parse_ignored(line: str) -> Ignored | None:
    """Lê uma linha `whatsapp_ignored` do backend; None para as outras.

    Ex.: parse_ignored('{"event":"whatsapp_ignored","last4":"6666","reason":"unknown_phone","at":"..."}')
    """
    try:
        entry = json.loads(line)
    except ValueError:
        return None
    if not isinstance(entry, dict) or entry.get("event") != "whatsapp_ignored":
        return None
    day = _store_day(str(entry.get("at", "")))
    if day is None:
        return None
    return Ignored(day, str(entry.get("reason", "?")), str(entry.get("last4", "?")))


def _access_kind(access: Access) -> str:
    if access.path == WEBHOOK_PATH:
        known = WEBHOOK_KINDS.get(access.status)
        return f"{known} ({access.status})" if known else f"webhook: resposta {access.status}"
    name = "página de privacidade" if access.path == PRIVACY_PATH else "outro caminho"
    return f"{name} ({access.status})"


def _access_row(access: Access) -> Row:
    return Row(access.day, _access_kind(access), access.country)


def _ignored_row(ignored: Ignored) -> Row:
    kind = IGNORED_KINDS.get(ignored.reason, f"ignorado: {ignored.reason}")
    return Row(ignored.day, kind, f"final {ignored.last4}")


def _table(rows: Iterable[Row], separator: str) -> list[str]:
    groups: dict[tuple[str, str], Counter[str]] = {}
    for row in rows:
        groups.setdefault((row.day, row.kind), Counter())[row.detail] += 1
    return [
        f"{day}  {details.total():>6}  {kind:<48}  "
        + ", ".join(f"{name}{separator}{count}" for name, count in details.most_common(5))
        for (day, kind), details in sorted(groups.items())
    ]


def render_report(web_lines: Iterable[str], backend_lines: Iterable[str]) -> str:
    """Monta o resumo por dia da loja: total, tipo e os 5 países (ou finais de telefone) mais frequentes.

    Ex.: print(render_report(open("bot-web.log"), open("backend.log")))
    """
    accesses = [_access_row(access) for access in map(parse_access, web_lines) if access]
    ignored = [_ignored_row(phone) for phone in map(parse_ignored, backend_lines) if phone]
    return "\n".join([
        "Acessos às rotas públicas (dia, total, tipo, países)",
        *(_table(accesses, " ") or ["nenhum acesso no período"]),
        "",
        "Mensagens assinadas pela Meta que o bot ignorou (dia, total, motivo, telefone)",
        *(_table(ignored, ": ") or ["nenhum número ignorado no período"]),
    ])


def main(arguments: list[str]) -> int:
    if len(arguments) != 2:
        print(f"erro: vieram {len(arguments)} arquivos (esperado: 2, log do bot-web e do backend)", file=sys.stderr)
        return 2
    web_log, backend_log = (Path(name).read_text(errors="replace").splitlines() for name in arguments)
    print(render_report(web_log, backend_log))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
