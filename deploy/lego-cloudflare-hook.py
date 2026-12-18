#!/usr/bin/python3 -I
"""Hook do provedor `exec` do lego: cria e apaga na Cloudflare o TXT do desafio DNS-01 do Let's Encrypt.

O lego do Debian 13 (4.9.1) vem sem o provedor cloudflare (drop_providers.patch do pacote); o exec veio.
O lego chama, um desafio por vez: lego-cloudflare-hook.py present|cleanup <FQDN com ponto final> <valor do TXT>
Variáveis (~/.config/portallanches-https/env, fora do git):
  CLOUDFLARE_ZONE=exemplo.com.br        zona da Cloudflare que contém o nome do certificado
  CLOUDFLARE_DNS_API_TOKEN_FILE=...     arquivo 600 com o token só dessa zona (DNS:Edit e Zone:Read)
Ex.: EXEC_PATH=deploy/lego-cloudflare-hook.py lego --dns exec --domains caixa.exemplo.com.br ... run
Só a biblioteca padrão: o token vai no cabeçalho HTTPS, nunca na linha de comando (o `ps` mostraria) nem nos erros.
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from collections.abc import Callable, Mapping
from pathlib import Path
from typing import Protocol

API_URL = "https://api.cloudflare.com/client/v4"
HOOK_ACTIONS = ("present", "cleanup")
CHALLENGE_PREFIX = "_acme-challenge."
HOSTNAME_PATTERN = re.compile(r"^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$")
# O valor do desafio DNS-01 é o SHA-256 da autorização em base64url sem "=": sempre 43 caracteres.
CHALLENGE_VALUE_PATTERN = re.compile(r"^[A-Za-z0-9_-]{43}$")
TOKEN_PATTERN = re.compile(r"^[A-Za-z0-9_-]{20,200}$")
# Ids de zona e de registro da Cloudflare: entram no caminho da URL, então só hexadecimal.
CLOUDFLARE_ID_PATTERN = re.compile(r"^[0-9a-f]{32}$")
CHALLENGE_TTL_SECONDS = 120
REQUEST_TIMEOUT_SECONDS = 30

JsonBody = dict[str, object]


class HookError(Exception):
    """Falha que o lego precisa ver: a mensagem vai para o stderr e o hook sai com 1."""


class CloudflareApi(Protocol):
    def call(self, method: str, path: str, body: JsonBody | None = None) -> object: ...


def send_https_request(request: urllib.request.Request) -> bytes:
    """Envia e devolve o corpo da resposta, também nos erros HTTP (a Cloudflare explica o erro no corpo).

    Ex.: send_https_request(urllib.request.Request("https://api.cloudflare.com/client/v4/zones"))
    """
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return response.read()
    except urllib.error.HTTPError as error:
        return error.read()
    except urllib.error.URLError as error:
        where = f"{request.get_method()} {request.selector}"
        raise HookError(f"sem resposta da Cloudflare em {where}: {error.reason}") from None


class CloudflareHttpApi:
    """API v4 da Cloudflare com o token no cabeçalho Authorization. Devolve o `result` da resposta.

    Ex.: CloudflareHttpApi(token).call("GET", "/zones?name=exemplo.com.br")
    """

    def __init__(self, token: str, send: Callable[[urllib.request.Request], bytes] = send_https_request) -> None:
        self._token = token
        self._send = send

    def call(self, method: str, path: str, body: JsonBody | None = None) -> object:
        request = urllib.request.Request(
            API_URL + path,
            method=method,
            data=None if body is None else json.dumps(body).encode(),
            headers={"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"},
        )
        payload = parse_api_payload(self._send(request), f"{method} {path}")
        if payload.get("success") is not True:
            raise HookError(f"a Cloudflare recusou {method} {path}: {payload.get('errors')} (esperado: success=true)")
        return payload.get("result")


def parse_api_payload(raw: bytes, where: str) -> JsonBody:
    """Lê o JSON da resposta da API. Ex.: parse_api_payload(b'{"success": true}', "GET /zones")"""
    try:
        payload = json.loads(raw)
    except ValueError:
        raise HookError(f"resposta sem JSON da Cloudflare em {where}: {raw[:80]!r} (esperado: objeto JSON)") from None
    if not isinstance(payload, dict):
        raise HookError(f"resposta da Cloudflare em {where}: {payload!r} (esperado: objeto JSON)")
    return payload


def require_zone(zone: str) -> str:
    """Ex.: require_zone("exemplo.com.br")"""
    if HOSTNAME_PATTERN.match(zone):
        return zone
    raise HookError(f"CLOUDFLARE_ZONE '{zone}' (esperado: nome da zona, ex.: exemplo.com.br)")


def parse_hook_args(argv: list[str], zone: str) -> tuple[str, str, str]:
    """Valida o que o lego passou e devolve (ação, nome do TXT sem o ponto final, valor).

    Ex.: parse_hook_args(["present", "_acme-challenge.caixa.exemplo.com.br.", valor], "exemplo.com.br")
    """
    if len(argv) != 3 or argv[0] not in HOOK_ACTIONS:
        raise HookError(f"argumentos {argv!r} (esperado: present|cleanup <FQDN> <valor do TXT>)")
    action, fqdn, value = argv
    name = fqdn.removesuffix(".")
    host = name.removeprefix(CHALLENGE_PREFIX)
    if host == name or not HOSTNAME_PATTERN.match(host) or not f".{host}".endswith(f".{zone}"):
        raise HookError(f"nome '{fqdn}' (esperado: {CHALLENGE_PREFIX}<host>.{zone}.)")
    if not CHALLENGE_VALUE_PATTERN.match(value):
        raise HookError(f"valor do TXT '{value}' (esperado: 43 caracteres base64url)")
    return action, name, value


def parse_token(text: str, path: str) -> str:
    """Ex.: parse_token(Path(caminho).read_text(), caminho)"""
    token = text.strip()
    if TOKEN_PATTERN.match(token):
        return token
    # A mensagem não mostra o valor lido: é um segredo (exceção à regra de mostrar o valor recebido).
    raise HookError(f"token inválido em {path} (esperado: uma linha com letras, números, _ e -)")


def read_token_file(path: str) -> str:
    """Ex.: read_token_file("/home/usuario/.config/portallanches-https/cloudflare.token")"""
    if not path:
        raise HookError("falta CLOUDFLARE_DNS_API_TOKEN_FILE (esperado: caminho do arquivo do token)")
    try:
        return Path(path).read_text(encoding="utf-8")
    except OSError as error:
        raise HookError(f"não deu para ler o token em {path}: {error.strerror} (esperado: arquivo do dono)") from None


def records_with_id(result: object, where: str) -> list[JsonBody]:
    """Os itens de uma lista da API que têm id hexadecimal. Ex.: records_with_id(api.call("GET", p), p)"""
    if not isinstance(result, list):
        raise HookError(f"resposta da Cloudflare em {where}: {result!r} (esperado: lista)")
    return [item for item in result if isinstance(item, dict) and CLOUDFLARE_ID_PATTERN.match(str(item.get("id")))]


def find_zone_id(api: CloudflareApi, zone: str) -> str:
    """O token só enxerga a própria zona: a busca pelo nome tem que dar uma. Ex.: find_zone_id(api, "exemplo.com.br")"""
    path = "/zones?" + urllib.parse.urlencode({"name": zone})
    zones = records_with_id(api.call("GET", path), path)
    if len(zones) != 1:
        raise HookError(f"zona '{zone}': {len(zones)} resultado(s) (esperado: 1 zona visível para o token)")
    return str(zones[0]["id"])


def challenge_records(api: CloudflareApi, zone_id: str, name: str) -> list[JsonBody]:
    """Os TXT com exatamente este nome. Ex.: challenge_records(api, zone_id, "_acme-challenge.caixa.exemplo.com.br")"""
    path = f"/zones/{zone_id}/dns_records?" + urllib.parse.urlencode({"type": "TXT", "name": name})
    return [record for record in records_with_id(api.call("GET", path), path) if record.get("name") == name]


def txt_content(record: JsonBody) -> str:
    # A Cloudflare pode guardar o TXT entre aspas; o valor do lego vem sem elas.
    return str(record.get("content", "")).removeprefix('"').removesuffix('"')


def present_challenge(api: CloudflareApi, zone_id: str, name: str, value: str) -> str:
    """Cria o TXT do desafio. Ex.: present_challenge(api, zone_id, "_acme-challenge.caixa.exemplo.com.br", valor)"""
    # O exec do lego é sequencial (um desafio por vez): um TXT com este nome é sobra de execução que caiu.
    for record in challenge_records(api, zone_id, name):
        api.call("DELETE", f"/zones/{zone_id}/dns_records/{record['id']}")
    body: JsonBody = {"type": "TXT", "name": name, "content": value, "ttl": CHALLENGE_TTL_SECONDS}
    api.call("POST", f"/zones/{zone_id}/dns_records", body)
    return f"TXT {name} criado"


def cleanup_challenge(api: CloudflareApi, zone_id: str, name: str, value: str) -> str:
    """Apaga só o TXT com este nome e este valor. Ex.: cleanup_challenge(api, zone_id, nome, valor)"""
    matching = [record for record in challenge_records(api, zone_id, name) if txt_content(record) == value]
    for record in matching:
        api.call("DELETE", f"/zones/{zone_id}/dns_records/{record['id']}")
    return f"TXT {name} apagado ({len(matching)} registro(s))"


def run_hook(
    argv: list[str],
    env: Mapping[str, str],
    read_text: Callable[[str], str],
    open_api: Callable[[str], CloudflareApi],
) -> str:
    """Faz o que o lego pediu e devolve uma linha para o log. Ex.: run_hook(sys.argv[1:], os.environ, ...)"""
    zone = require_zone(env.get("CLOUDFLARE_ZONE", ""))
    action, name, value = parse_hook_args(argv, zone)
    token_path = env.get("CLOUDFLARE_DNS_API_TOKEN_FILE", "")
    api = open_api(parse_token(read_text(token_path), token_path))
    step = present_challenge if action == "present" else cleanup_challenge
    return step(api, find_zone_id(api, zone), name, value)


def main() -> int:
    try:
        print(run_hook(sys.argv[1:], os.environ, read_token_file, CloudflareHttpApi))
    except HookError as error:
        print(f"erro: {error}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
