#!/usr/bin/env bash
# Testes de deploy/lib/host-common.sh (o endurecimento do note sem root nem rede).
# Uso: deploy/tests/host-common.test.sh   (o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/host-common.sh
source "$REPO_DIR/deploy/lib/host-common.sh"
# shellcheck source=deploy/tests/test-helpers.sh
source "$REPO_DIR/deploy/tests/test-helpers.sh"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

test_require_lan_cidr() {
  expect pass "rede 10/24" require_lan_cidr 10.0.0.0/24
  expect pass "rede 172.16/12" require_lan_cidr 172.20.5.0/24
  expect pass "rede 192.168/24" require_lan_cidr 192.168.50.0/24
  expect fail "vazia" require_lan_cidr ""
  expect fail "sem máscara" require_lan_cidr 10.0.0.0
  expect fail "rede pública" require_lan_cidr 8.8.8.0/24
  expect fail "172.32 não é privada" require_lan_cidr 172.32.0.0/16
  expect fail "máscara /0 (a internet toda)" require_lan_cidr 10.0.0.0/0
  expect fail "máscara /32" require_lan_cidr 10.0.0.5/32
  expect fail "octeto acima de 255" require_lan_cidr 10.0.0.256/24
  expect fail "com espaço" require_lan_cidr "10.0.0.0/24 "
}

test_count_ssh_keys() {
  local file="$WORK_DIR/authorized_keys"
  printf '%s\n' "# comentário" "" "ssh-ed25519 AAAA pc-dev" "  ssh-ed25519 AAAB windows" >"$file"
  expect pass "conta 2 chaves e ignora comentário e linha vazia" test "$(count_ssh_keys "$file")" == 2
  expect pass "arquivo ausente conta 0" test "$(count_ssh_keys "$WORK_DIR/nada")" == 0
  : >"$WORK_DIR/vazio"
  expect pass "arquivo vazio conta 0" test "$(count_ssh_keys "$WORK_DIR/vazio")" == 0
}

test_require_lan_cidr
test_count_ssh_keys
exit "$FAILED"
