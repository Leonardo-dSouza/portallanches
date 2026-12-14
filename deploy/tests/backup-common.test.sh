#!/usr/bin/env bash
# Testes de deploy/lib/backup-common.sh (o backup diário sem docker nem rede).
# Uso: deploy/tests/backup-common.test.sh   (o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/backup-common.sh
source "$REPO_DIR/deploy/lib/backup-common.sh"
# shellcheck source=deploy/tests/test-helpers.sh
source "$REPO_DIR/deploy/tests/test-helpers.sh"

# Chave pública de exemplo da documentação do age (não abre nada deste projeto).
readonly SAMPLE_RECIPIENT="age1ql3z7hjy54pw3hyww5ayyfg7zqgvc7w3j2elw8zmrj2kg5sfn9aqmcac8p"

test_require_age_recipient() {
  expect pass "chave pública" require_age_recipient "$SAMPLE_RECIPIENT"
  expect fail "vazia" require_age_recipient ""
  # Montada aqui, e não escrita por extenso, para o arquivo não parecer um segredo aos scanners.
  expect fail "chave privada" require_age_recipient "AGE-SECRET-KEY-1$(printf 'Q%.0s' {1..58})"
  expect fail "curta" require_age_recipient "${SAMPLE_RECIPIENT:0:40}"
  expect fail "com letra fora do bech32 (b)" require_age_recipient "${SAMPLE_RECIPIENT:0:61}b"
  expect fail "com espaço no fim" require_age_recipient "$SAMPLE_RECIPIENT "
}

test_require_backup_remote() {
  expect pass "remote e bucket" require_backup_remote r2:portallanches-backup
  expect fail "vazio" require_backup_remote ""
  expect fail "sem bucket" require_backup_remote r2:
  expect fail "com pasta" require_backup_remote r2:portallanches-backup/diario
  expect fail "com barra no fim" require_backup_remote r2:portallanches-backup/
  expect fail "bucket com maiúscula" require_backup_remote r2:PortalLanches
  expect fail "caminho local" require_backup_remote /home/leonardo/backups
}

test_monthly_object_name() {
  expect pass "um nome por mês" test "$(monthly_object_name 20261214-233000)" == prod-202612.dump.age
  expect pass "virada do ano" test "$(monthly_object_name 20270101-001500)" == prod-202701.dump.age
  expect fail "carimbo sem hora" monthly_object_name 20261214
  expect fail "carimbo vazio" monthly_object_name ""
}

test_log_event() {
  expect pass "linha JSON" test "$(log_event backup_ok prod-20261214-233000.dump 245760)" \
    == '{"event":"backup_ok","file":"prod-20261214-233000.dump","bytes":245760}'
}

test_require_age_recipient
test_require_backup_remote
test_monthly_object_name
test_log_event
exit "$FAILED"
