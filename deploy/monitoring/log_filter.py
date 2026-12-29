"""O que pode sair do note: cada linha de log vira um evento novo, montado do zero, ou não vira nada.

Só entra o que está nas listas daqui; o resto (telefone, nome, IP, endereço, URL, mensagem de erro) nem é mascarado,
simplesmente não é copiado. Campo com valor inesperado cai fora, e o evento sai sem ele. Quem usa é o collector.py.
Evento novo no backend precisa entrar em EVENTS_BY_SOURCE: deploy/tests/monitor_filter_test.py cobra.
"""

from __future__ import annotations

import json
import re
from collections.abc import Callable
from dataclasses import dataclass, field
from typing import Literal

Source = Literal["backend", "web", "db", "bot-web", "cloudflared", "collector"]
FieldValue = str | int


@dataclass(frozen=True)
class SafeEvent:
    at: str
    source: Source
    event: str
    fields: dict[str, FieldValue] = field(default_factory=dict)


RUN_FIELDS = ("status", "errorCode", "inputTokens", "outputTokens", "cachedTokens", "costMicroUsd", "durationMs")
STEP_FIELDS = ("action", "step", "error", "ms")
# Os campos que cada evento do backend pode levar.
BACKEND_FIELDS: dict[str, tuple[str, ...]] = {
    "assistant_run": RUN_FIELDS,
    "assistant_no_credit": RUN_FIELDS,
    "assistant_run_failed": ("error",),
    "prisma_error": ("code",),
    "nfce_fetch_failed": (),
    "login_failed": (),
    "manager_denied": (),
    "whatsapp_ignored": ("reason",),
    "whatsapp_sender_without_phone": (),
    "whatsapp_delivery_failed": ("code",),
    "whatsapp_account_problem": ("code",),
    "whatsapp_receive_failed": ("error",),
    "whatsapp_token_rejected": (),
    "whatsapp_answer_failed": ("error",),
    "whatsapp_media_failed": ("error",),
    "whatsapp_startup_failed": ("error",),
    "whatsapp_disabled": (),
    "invoice_chat_answered": STEP_FIELDS,
    "invoice_chat_failed": STEP_FIELDS,
    "invoice_chat_startup_failed": ("error",),
    "bot_action_answered": STEP_FIELDS,
    "bot_action_failed": STEP_FIELDS,
    "api_error": (),
    "unknown_event": (),
}
EVENTS_BY_SOURCE: dict[Source, tuple[str, ...]] = {
    "backend": tuple(BACKEND_FIELDS),
    "web": ("http_500", "http_unavailable"),
    "bot-web": ("http_500", "http_unavailable", "bot_rejected", "bot_rate_limited"),
    "db": ("db_error", "db_fatal", "db_crash", "db_recovered"),
    "cloudflared": ("tunnel_error",),
    "collector": ("state_reset",),
}

# Listas fechadas, e não um formato: um nome de pessoa em minúsculas passaria por qualquer formato de "palavra".
CLOSED_VALUES: dict[str, frozenset[str]] = {
    "status": frozenset({"COMPLETED", "REPLACED", "FAILED"}),
    "errorCode": frozenset({"ASSISTANT_DISABLED", "ASSISTANT_BUSY", "ASSISTANT_DAILY_LIMIT", "PROVIDER_LIMIT",
                            "PROVIDER_NO_CREDIT", "PROVIDER_UNAVAILABLE", "ASSISTANT_TIMEOUT"}),
    "reason": frozenset({"unknown_phone", "not_active_admin"}),
    "step": frozenset({"photo", "text", "button", "discard", "next", "confirm"}),
    # As ações do bot: BotActionName em backend/src/bot-actions/bot-action-log.ts.
    "action": frozenset({"expense", "menu", "help"}),
}
ERROR_CLASS = re.compile(r"[A-Z][A-Za-z]{0,40}(Error|Exception)")
PRISMA_CODE = re.compile(r"P[0-9]{4}")
# Teto do inteiro: um telefone (13 dígitos) num campo numérico não passa.
MAX_NUMBER = 99_999_999

API_ROUTES = frozenset({
    "aliases", "analytics", "assistant", "auth", "closings", "costs", "customers", "delivery-zones", "expense-invoices",
    "expense-types", "expenses", "fiado", "live", "motoboy-rates", "orders", "payment-methods", "product-categories",
    "products", "purchases", "reports", "settings", "staff-consumptions", "stock", "supplies", "users", "webhook"})
METHODS = frozenset({"GET", "POST", "PUT", "PATCH", "DELETE"})

ANSI_COLOR = re.compile(r"\x1b\[[0-9;]*m")
NEST_ERROR = re.compile(r"\[Nest\] \d+\s.*?\s(ERROR|FATAL)\s")
WEB_ACCESS = re.compile(r'\S+ - \S+ \[[^\]]+\] "([^" ]*) ?([^" ]*)[^"]*" ([1-5]\d\d) ')
BOT_ACCESS = re.compile(r"\d{4}-\d\d-\d\dT\S+ ([A-Z]+) ([1-5]\d\d) \d+ ")
# Só o nível da própria linha: o texto depois dele (e o STATEMENT) pode ter qualquer coisa.
POSTGRES_LEVEL = re.compile(r"^\S+ \S+ \S+ \[\d+\][^:]*? ([A-Z]+):  (.*)$")
TUNNEL_ERROR = re.compile(r"\S+ (ERR|FTL) ")


def safe_event(source: Source, at: str, line: str) -> SafeEvent | None:
    """Evento permitido de uma linha de log, ou None.

    Ex.: safe_event("backend", "2026-12-28T22:46:02Z", '{"event":"login_failed","username":"x"}').fields == {}
    """
    found = READERS[source](line)
    return SafeEvent(at, source, *found) if found else None


def http_class(line: str) -> str | None:
    """Classe da resposta no log de acesso do web ou do bot-web. Ex.: http_class(linha_com_200) == "2xx" """
    match = WEB_ACCESS.match(line)
    status = match.group(3) if match else _bot_status(line)
    return f"{status[0]}xx" if status else None


Found = tuple[str, dict[str, FieldValue]]


def _backend_event(line: str) -> Found | None:
    if not line.startswith("{"):
        return ("api_error", {}) if NEST_ERROR.match(ANSI_COLOR.sub("", line)) else None
    try:
        entry = json.loads(line)
    except ValueError:
        return None
    name = entry.get("event")
    if not isinstance(name, str) or name not in BACKEND_FIELDS:
        return "unknown_event", {}
    if name == "assistant_run" and entry.get("errorCode") == "PROVIDER_NO_CREDIT":
        name = "assistant_no_credit"
    return name, {key: entry[key] for key in BACKEND_FIELDS[name] if _is_allowed(key, entry.get(key))}


def _is_allowed(key: str, value: object) -> bool:
    if isinstance(value, bool):
        return False
    if isinstance(value, int):
        return key not in CLOSED_VALUES and key != "error" and 0 <= value <= MAX_NUMBER
    if not isinstance(value, str):
        return False
    if key == "error":
        return ERROR_CLASS.fullmatch(value) is not None
    if key == "code":
        return PRISMA_CODE.fullmatch(value) is not None
    return value in CLOSED_VALUES.get(key, frozenset())


def _failure_name(status: str) -> str | None:
    if status == "500":
        return "http_500"
    return "http_unavailable" if status in ("502", "503", "504") else None


def _web_event(line: str) -> Found | None:
    match = WEB_ACCESS.match(line)
    name = _failure_name(match.group(3)) if match else None
    if not match or not name:
        return None
    method, target, status = match.groups()
    route = target.removeprefix("/api/").split("?")[0].split("/")[0]
    return name, {"status": int(status), "method": method if method in METHODS else "outro",
                  "route": route if route in API_ROUTES else "outro"}


def _bot_status(line: str) -> str | None:
    match = BOT_ACCESS.match(line)
    return match.group(2) if match else None


def _bot_event(line: str) -> Found | None:
    status = _bot_status(line)
    if status is None:
        return None
    rejected = {"401": "bot_rejected", "403": "bot_rejected", "429": "bot_rate_limited"}
    name = rejected.get(status) or _failure_name(status)
    return (name, {"status": int(status)}) if name else None


def _postgres_event(line: str) -> Found | None:
    match = POSTGRES_LEVEL.match(line)
    if not match:
        return None
    level, text = match.groups()
    if level == "PANIC" or (level == "LOG" and "was terminated by signal" in text):
        return "db_crash", {}
    if level == "LOG" and "was not properly shut down" in text:
        return "db_recovered", {}
    name = {"ERROR": "db_error", "FATAL": "db_fatal"}.get(level)
    return (name, {}) if name else None


def _tunnel_event(line: str) -> Found | None:
    return ("tunnel_error", {}) if TUNNEL_ERROR.match(line) else None


READERS: dict[Source, Callable[[str], Found | None]] = {
    "backend": _backend_event,
    "web": _web_event,
    "bot-web": _bot_event,
    "db": _postgres_event,
    "cloudflared": _tunnel_event,
    "collector": lambda line: None,
}
