"""Contadores e arquivos do monitoramento: o que o coletor grava e o Alloy lê (state.prom e events.jsonl)."""

from __future__ import annotations

import json
import os
from collections.abc import Mapping, Sequence
from dataclasses import dataclass, field
from pathlib import Path

from log_filter import EVENTS_BY_SOURCE, SafeEvent, Source

HTTP_SOURCES: tuple[Source, ...] = ("web", "bot-web")
HTTP_CLASSES = ("2xx", "3xx", "4xx", "5xx")
MAX_EVENTS_BYTES = 1_000_000


@dataclass(frozen=True)
class Gauge:
    """Um valor de uma métrica `pl_*`. Nome terminado em `_total` é contador."""

    name: str
    value: float
    labels: dict[str, str] = field(default_factory=dict)


class EventCounters:
    """Conta eventos e respostas. Toda série nasce em 0: sem isso, o increase() do alerta perde o primeiro evento.

    Ex.: EventCounters(saved).add(event)
    """

    def __init__(self, saved: Mapping[str, int]) -> None:
        self._events = {f"{source}/{event}": 0 for source, events in EVENTS_BY_SOURCE.items() for event in events}
        self._http = {f"{source}/{name}": 0 for source in HTTP_SOURCES for name in HTTP_CLASSES}
        for counts in (self._events, self._http):
            counts.update({key: saved[key] for key in counts if key in saved})

    def add(self, event: SafeEvent) -> None:
        self._events[f"{event.source}/{event.event}"] += 1

    def add_http(self, source: Source, http_class: str) -> None:
        key = f"{source}/{http_class}"
        if key in self._http:
            self._http[key] += 1

    def gauges(self) -> list[Gauge]:
        return self._as_gauges("pl_events_total", "event", self._events) + \
            self._as_gauges("pl_http_requests_total", "class", self._http)

    def to_saved(self) -> dict[str, int]:
        return {**self._events, **self._http}

    @staticmethod
    def _as_gauges(name: str, label: str, counts: Mapping[str, int]) -> list[Gauge]:
        return [Gauge(name, value, dict(zip(("source", label), key.split("/"), strict=True)))
                for key, value in counts.items()]


def render_prom(gauges: Sequence[Gauge]) -> str:
    """Formato de texto do Prometheus, com as séries de cada métrica juntas. Ex.: render_prom([Gauge("pl_up", 1)])"""
    by_name: dict[str, list[Gauge]] = {}
    for gauge in gauges:
        by_name.setdefault(gauge.name, []).append(gauge)
    lines: list[str] = []
    for name, series in by_name.items():
        lines.append(f"# TYPE {name} {'counter' if name.endswith('_total') else 'gauge'}")
        lines.extend(f"{name}{_render_labels(gauge.labels)} {gauge.value!r}" for gauge in series)
    return "".join(f"{line}\n" for line in lines)


def _render_labels(labels: Mapping[str, str]) -> str:
    if not labels:
        return ""
    escaped = {key: text.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n") for key, text in labels.items()}
    return "{" + ",".join(f'{key}="{text}"' for key, text in escaped.items()) + "}"


def write_atomically(target: Path, text: str) -> None:
    """Troca o arquivo inteiro de uma vez: quem lê vê o antigo ou o novo, nunca a metade.

    O note não tem bateria: sem o fsync antes do replace, uma queda de luz pode deixar o nome novo com um arquivo vazio.
    """
    partial = target.with_name(f"{target.name}.partial")
    with open(os.open(partial, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600), "w", encoding="utf-8") as stream:
        stream.write(text)
        stream.flush()
        os.fsync(stream.fileno())
    os.replace(partial, target)
    folder = os.open(target.parent, os.O_RDONLY)
    try:
        os.fsync(folder)
    finally:
        os.close(folder)


def append_events(target: Path, events: Sequence[SafeEvent], max_bytes: int = MAX_EVENTS_BYTES) -> None:
    """Uma linha JSON por evento. Passou do limite, o arquivo vira `.1` (uma cópia só) e começa outro."""
    if target.exists() and target.stat().st_size > max_bytes:
        os.replace(target, target.with_name(f"{target.name}.1"))
    with open(os.open(target, os.O_WRONLY | os.O_CREAT | os.O_APPEND, 0o600), "a", encoding="utf-8") as stream:
        for event in events:
            entry = {"at": event.at, "source": event.source, "event": event.event, **event.fields}
            stream.write(json.dumps(entry) + "\n")


def repair_events(target: Path) -> None:
    """Corta o arquivo na última linha inteira: uma queda de luz pode deixar o fim pela metade ou com bytes zero."""
    if not target.exists():
        return
    content = target.read_bytes()
    whole = 0
    for line in content.splitlines(keepends=True):
        if not (line.endswith(b"\n") and _is_json(line)):
            break
        whole += len(line)
    if whole < len(content):
        os.truncate(target, whole)


def _is_json(line: bytes) -> bool:
    try:
        json.loads(line)
    except ValueError:
        return False
    return True
