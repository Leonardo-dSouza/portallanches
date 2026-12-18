#!/usr/bin/env bash
# Testes de deploy/lib/tls-common.sh (o HTTPS da loja sem docker nem rede).
# Uso: deploy/tests/tls-common.test.sh   (o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/tls-common.sh
source "$REPO_DIR/deploy/lib/tls-common.sh"
# shellcheck source=deploy/tests/test-helpers.sh
source "$REPO_DIR/deploy/tests/test-helpers.sh"

test_require_tls_domain() {
  expect pass "nome com hífen" require_tls_domain loja-1.exemplo.com.br
  expect pass "nome de um domínio próprio" require_tls_domain caixa.exemplo.com.br
  expect fail "vazio" require_tls_domain ""
  expect fail "sem ponto" require_tls_domain localhost
  expect fail "IP" require_tls_domain 10.0.0.5
  expect fail "com barra" require_tls_domain "caixa.exemplo.com.br/x"
  expect fail "com aspas" require_tls_domain "a'b.exemplo.com.br"
  expect fail "com maiúscula" require_tls_domain Caixa.exemplo.com.br
}

test_require_env_vars() {
  expect pass "todas definidas" env A=1 B=2 bash -c "source '$REPO_DIR/deploy/lib/prod-common.sh'; source '$REPO_DIR/deploy/lib/tls-common.sh'; require_env_vars A B"
  expect fail "uma vazia" env A=1 B= bash -c "source '$REPO_DIR/deploy/lib/prod-common.sh'; source '$REPO_DIR/deploy/lib/tls-common.sh'; require_env_vars A B"
  expect fail "uma faltando" env -u B A=1 bash -c "source '$REPO_DIR/deploy/lib/prod-common.sh'; source '$REPO_DIR/deploy/lib/tls-common.sh'; require_env_vars A B"
}

test_require_tls_domain
test_require_env_vars
exit "$FAILED"
