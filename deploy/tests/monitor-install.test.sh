#!/usr/bin/env bash
# Confere deploy/monitoring/install.sh sem systemd: um HOME de mentira e um `systemctl` falso que anota as chamadas.
# Uso: deploy/tests/monitor-install.test.sh   (o CI roda no job `scripts`)
# Quem chama as funções daqui é o `expect`, por nome.
# shellcheck disable=SC2317,SC2329
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly INSTALL="$REPO_DIR/deploy/monitoring/install.sh"
# shellcheck source=deploy/tests/test-helpers.sh
source "$REPO_DIR/deploy/tests/test-helpers.sh"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
readonly FAKE_HOME="$WORK_DIR/home"
readonly LIB="$FAKE_HOME/.local/lib/portallanches-monitor"
readonly STATE="$FAKE_HOME/.local/state/portallanches-monitor"
readonly UNIT="$FAKE_HOME/.config/systemd/user/portallanches-monitor.service"

mkdir -p "$WORK_DIR/bin" "$FAKE_HOME"
printf '#!/bin/sh\necho "$*" >>"%s/calls"\n' "$WORK_DIR" >"$WORK_DIR/bin/systemctl"
chmod +x "$WORK_DIR/bin/systemctl"

install_monitor() { HOME="$FAKE_HOME" PATH="$WORK_DIR/bin:$PATH" "$INSTALL" "$@"; }
imports_alone() { (cd / && python3 -I -B -c "import sys; sys.path.insert(0, '$LIB'); import collector"); }
mode_is() { [[ "$(stat -c %a "$1")" == "$2" ]]; }
called() { grep -qF -- "$1" "$WORK_DIR/calls"; }

expect fail "sem comando" install_monitor
expect pass "instala" install_monitor instalar
expect pass "a cópia funciona fora do repositório" imports_alone
expect pass "a pasta que o Alloy lê já existe, só do dono" mode_is "$STATE/export" 700
expect pass "o arquivo de variáveis nasce fechado" mode_is "$FAKE_HOME/.config/portallanches-monitor/env" 600
expect pass "o serviço foi copiado" test -s "$UNIT"
expect pass "o serviço liga no boot" called "--user enable --quiet portallanches-monitor.service"
expect pass "o serviço pega o código novo" called "--user restart portallanches-monitor.service"

echo 'HC_NOTE_URL=https://vigia.exemplo.com.br/x' >"$FAKE_HOME/.config/portallanches-monitor/env"
echo '{}' >"$STATE/state.json"
expect pass "instala de novo" install_monitor instalar
expect pass "as variáveis do usuário continuam" grep -q HC_NOTE_URL "$FAKE_HOME/.config/portallanches-monitor/env"
expect pass "remove" install_monitor remover
expect fail "o serviço saiu" test -e "$UNIT"
expect fail "a cópia saiu" test -e "$LIB"
expect pass "os dados ficam" test -s "$STATE/state.json"
if command -v systemd-analyze >/dev/null; then
  expect pass "o systemd aceita o serviço" systemd-analyze --user verify --man=no \
    "$REPO_DIR/deploy/systemd/portallanches-monitor.service"
fi
exit "$FAILED"
