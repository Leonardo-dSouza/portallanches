#!/usr/bin/env bash
# Instala ou remove o coletor do monitoramento no note, para o usuário atual e sem sudo.
#   instalar   copia o coletor, cria as pastas e liga o serviço. Rodar de novo depois de um deploy que mude o coletor.
#   remover    desliga o serviço e apaga a cópia. Os dados e as variáveis ficam.
# O serviço roda de uma cópia: o rollback do deploy faz `git reset --hard` e apagaria o coletor do repositório.
# Uso: ~/portallanches/deploy/monitoring/install.sh instalar
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"

readonly UNIT="portallanches-monitor.service"
readonly LIB_DIR="$HOME/.local/lib/portallanches-monitor"
readonly STATE_DIR="$HOME/.local/state/portallanches-monitor"
readonly ENV_DIR="$HOME/.config/portallanches-monitor"
readonly UNIT_DIR="$HOME/.config/systemd/user"
readonly MODULES=(collector.py log_filter.py probes.py snapshot.py)

main() {
  case "${1:-}" in
    instalar) install_monitor ;;
    remover) remove_monitor ;;
    *) fail "comando inválido: '${1:-}' (esperado: instalar ou remover)" ;;
  esac
}

install_monitor() {
  # Antes do Alloy: se o Docker criar esta pasta, ela nasce do root e o coletor não grava nela.
  ensure_private_dir "$STATE_DIR"
  ensure_private_dir "$STATE_DIR/export"
  ensure_private_dir "$ENV_DIR"
  [[ -e "$ENV_DIR/env" ]] || create_private_file "$ENV_DIR/env"
  mkdir -p "$LIB_DIR" "$UNIT_DIR"
  install -m 644 "${MODULES[@]/#/$REPO_DIR/deploy/monitoring/}" "$LIB_DIR/"
  install -m 644 "$REPO_DIR/deploy/systemd/$UNIT" "$UNIT_DIR/$UNIT"
  systemctl --user daemon-reload
  systemctl --user enable --quiet "$UNIT"
  systemctl --user restart "$UNIT"
  echo "coletor ligado; conferir: systemctl --user status $UNIT"
}

remove_monitor() {
  systemctl --user disable --now --quiet "$UNIT" || true
  rm -f "$UNIT_DIR/$UNIT"
  systemctl --user daemon-reload
  rm -rf "$LIB_DIR"
  echo "coletor removido; os dados continuam em $STATE_DIR"
}

main "$@"
