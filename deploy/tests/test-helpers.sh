# shellcheck shell=bash
# Ajudante dos testes das funções de deploy/lib (deploy/tests/*.test.sh), carregado com `source`.
# O teste termina com `exit "$FAILED"`: 0 se tudo passou.

FAILED=0

# Roda num subshell (o `fail` encerra o processo) e compara com o esperado: pass ou fail.
# Ex.: expect fail "sha vazio" require_commit_ref ""
expect() {
  local expected="$1" name="$2" actual=pass
  shift 2
  ("$@") >/dev/null 2>&1 || actual=fail
  if [[ "$actual" == "$expected" ]]; then
    echo "ok   - $name"
    return 0
  fi
  echo "FAIL - $name (esperado $expected, veio $actual)"
  FAILED=1
}
