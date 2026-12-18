"""Testes de deploy/lego-cloudflare-hook.py sem rede: a Cloudflare é um falso que guarda as chamadas.

Uso: python3 -I deploy/tests/lego_cloudflare_hook_test.py   (o CI roda no job `scripts`)
"""

from __future__ import annotations

import importlib.util
import json
import sys
import unittest
import urllib.request
from pathlib import Path

# Sem __pycache__ ao lado do hook (o checkout do note fica limpo para o `git reset --hard` do deploy).
sys.dont_write_bytecode = True
HOOK_PATH = Path(__file__).resolve().parents[1] / "lego-cloudflare-hook.py"
_spec = importlib.util.spec_from_file_location("lego_cloudflare_hook", HOOK_PATH)
assert _spec is not None and _spec.loader is not None, f"hook não encontrado em {HOOK_PATH}"
hook = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(hook)

ZONE = "exemplo.com.br"
ZONE_ID = "a" * 32
NAME = "_acme-challenge.caixa.exemplo.com.br"
VALUE = "MsijOYZxqyjGnFGwhjrhfg-Xgbl5r68WPda0J9EgqqI"
TOKEN = "TokenDeTeste_1234567890-abcdefghij"
ENV = {"CLOUDFLARE_ZONE": ZONE, "CLOUDFLARE_DNS_API_TOKEN_FILE": "/fake/cloudflare.token"}


def txt_record(record_id: str, name: str, content: str) -> dict[str, object]:
    return {"id": record_id, "type": "TXT", "name": name, "content": content}


class FakeCloudflareApi:
    """Zona da Cloudflare em memória: responde como a API v4 e guarda cada chamada (método, caminho, corpo)."""

    def __init__(self, records: list[dict[str, object]] | None = None, zones: list[object] | None = None) -> None:
        self.records = list(records or [])
        self.zones = [{"id": ZONE_ID, "name": ZONE}] if zones is None else zones
        self.calls: list[tuple[str, str, object]] = []

    def call(self, method: str, path: str, body: dict[str, object] | None = None) -> object:
        self.calls.append((method, path, body))
        if path.startswith("/zones?"):
            return self.zones
        if method == "GET":
            return list(self.records)
        if method == "DELETE":
            record_id = path.rsplit("/", 1)[1]
            self.records = [record for record in self.records if record["id"] != record_id]
            return {"id": record_id}
        self.records.append({"id": f"{len(self.calls):032x}", **(body or {})})
        return self.records[-1]


class FakeHttpsSender:
    """Recebe a requisição montada pelo CloudflareHttpApi e devolve um corpo pronto, sem rede."""

    def __init__(self, body: bytes) -> None:
        self.body = body
        self.requests: list[urllib.request.Request] = []

    def __call__(self, request: urllib.request.Request) -> bytes:
        self.requests.append(request)
        return self.body


class FakeTokenFiles:
    """Arquivos de token em memória: caminho → conteúdo."""

    def __init__(self, files: dict[str, str]) -> None:
        self.files = files

    def __call__(self, path: str) -> str:
        if path not in self.files:
            raise hook.HookError(f"não deu para ler o token em {path}")
        return self.files[path]


class PresentChallengeTest(unittest.TestCase):
    def test_cria_o_txt_com_ttl_curto(self) -> None:
        api = FakeCloudflareApi()
        hook.present_challenge(api, ZONE_ID, NAME, VALUE)
        expected = {"type": "TXT", "name": NAME, "content": VALUE, "ttl": 120}
        self.assertIn(("POST", f"/zones/{ZONE_ID}/dns_records", expected), api.calls)

    def test_apaga_so_a_sobra_do_mesmo_nome(self) -> None:
        spf = txt_record("b" * 32, ZONE, "v=spf1 -all")
        other_host = txt_record("c" * 32, "_acme-challenge.outro.exemplo.com.br", VALUE)
        leftover = txt_record("d" * 32, NAME, "valor-antigo")
        api = FakeCloudflareApi([spf, other_host, leftover])
        hook.present_challenge(api, ZONE_ID, NAME, VALUE)
        self.assertIn(spf, api.records)
        self.assertIn(other_host, api.records)
        self.assertNotIn(leftover, api.records)


class CleanupChallengeTest(unittest.TestCase):
    def test_apaga_so_o_txt_com_o_mesmo_valor(self) -> None:
        mine = txt_record("b" * 32, NAME, f'"{VALUE}"')
        sibling = txt_record("c" * 32, NAME, "outro-valor")
        api = FakeCloudflareApi([mine, sibling])
        self.assertIn("1 registro(s)", hook.cleanup_challenge(api, ZONE_ID, NAME, VALUE))
        self.assertEqual(api.records, [sibling])

    def test_ignora_registro_com_id_estranho(self) -> None:
        api = FakeCloudflareApi([txt_record("../../zones", NAME, VALUE)])
        hook.cleanup_challenge(api, ZONE_ID, NAME, VALUE)
        self.assertFalse([call for call in api.calls if call[0] == "DELETE"])


class ParseHookArgsTest(unittest.TestCase):
    def test_aceita_o_que_o_lego_passa(self) -> None:
        self.assertEqual(hook.parse_hook_args(["present", f"{NAME}.", VALUE], ZONE), ("present", NAME, VALUE))

    def test_aceita_a_raiz_da_zona(self) -> None:
        args = ["cleanup", "_acme-challenge.exemplo.com.br.", VALUE]
        self.assertEqual(hook.parse_hook_args(args, ZONE)[1], "_acme-challenge.exemplo.com.br")

    def test_recusa_argumentos_errados(self) -> None:
        cases = {
            "ação desconhecida": ["timeout", f"{NAME}.", VALUE],
            "argumento faltando": ["present", f"{NAME}."],
            "fora da zona": ["present", "_acme-challenge.caixa.outro.com.br.", VALUE],
            "sufixo parecido": ["present", "_acme-challenge.caixaexemplo.com.br.", VALUE],
            "sem _acme-challenge": ["present", "caixa.exemplo.com.br.", VALUE],
            "nome com barra": ["present", "_acme-challenge.a/b.exemplo.com.br.", VALUE],
            "valor curto": ["present", f"{NAME}.", "abc"],
            "valor com aspas": ["present", f"{NAME}.", VALUE[:-1] + '"'],
        }
        for label, argv in cases.items():
            with self.subTest(label), self.assertRaises(hook.HookError):
                hook.parse_hook_args(argv, ZONE)


class TokenTest(unittest.TestCase):
    def test_tira_a_quebra_de_linha(self) -> None:
        self.assertEqual(hook.parse_token(f"{TOKEN}\n", "/x"), TOKEN)

    def test_erro_nao_mostra_o_token(self) -> None:
        with self.assertRaises(hook.HookError) as caught:
            hook.parse_token("segredo com espaço", "/x")
        self.assertNotIn("segredo", str(caught.exception))

    def test_caminho_vazio(self) -> None:
        with self.assertRaises(hook.HookError):
            hook.read_token_file("")


class FindZoneIdTest(unittest.TestCase):
    def test_devolve_o_id_da_unica_zona(self) -> None:
        self.assertEqual(hook.find_zone_id(FakeCloudflareApi(), ZONE), ZONE_ID)

    def test_recusa_nenhuma_zona(self) -> None:
        with self.assertRaises(hook.HookError):
            hook.find_zone_id(FakeCloudflareApi(zones=[]), ZONE)


class CloudflareHttpApiTest(unittest.TestCase):
    def test_token_vai_so_no_cabecalho(self) -> None:
        sender = FakeHttpsSender(json.dumps({"success": True, "result": []}).encode())
        hook.CloudflareHttpApi(TOKEN, sender).call("POST", "/zones/x/dns_records", {"name": NAME})
        request = sender.requests[0]
        self.assertEqual(request.get_header("Authorization"), f"Bearer {TOKEN}")
        self.assertTrue(request.full_url.startswith("https://api.cloudflare.com/client/v4/"))
        self.assertNotIn(TOKEN, request.full_url + (request.data or b"").decode())

    def test_recusa_da_api_vira_erro_sem_token(self) -> None:
        body = {"success": False, "errors": [{"code": 10000, "message": "Authentication error"}]}
        sender = FakeHttpsSender(json.dumps(body).encode())
        with self.assertRaises(hook.HookError) as caught:
            hook.CloudflareHttpApi(TOKEN, sender).call("GET", "/zones?name=exemplo.com.br")
        self.assertIn("10000", str(caught.exception))
        self.assertNotIn(TOKEN, str(caught.exception))

    def test_resposta_sem_json(self) -> None:
        sender = FakeHttpsSender(b"<html>502</html>")
        with self.assertRaises(hook.HookError):
            hook.CloudflareHttpApi(TOKEN, sender).call("GET", "/zones")


class RunHookTest(unittest.TestCase):
    def test_present_de_ponta_a_ponta(self) -> None:
        api = FakeCloudflareApi()
        tokens_seen: list[str] = []

        def open_api(token: str) -> FakeCloudflareApi:
            tokens_seen.append(token)
            return api

        files = FakeTokenFiles({"/fake/cloudflare.token": f"{TOKEN}\n"})
        line = hook.run_hook(["present", f"{NAME}.", VALUE], ENV, files, open_api)
        self.assertEqual(line, f"TXT {NAME} criado")
        self.assertEqual(tokens_seen, [TOKEN])
        self.assertEqual([record["content"] for record in api.records], [VALUE])

    def test_sem_zona_no_ambiente(self) -> None:
        files = FakeTokenFiles({})
        with self.assertRaises(hook.HookError):
            hook.run_hook(["present", f"{NAME}.", VALUE], {}, files, lambda token: FakeCloudflareApi())


if __name__ == "__main__":
    unittest.main()
