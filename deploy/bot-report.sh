#!/usr/bin/env bash
# Resumo de quem bate nas rotas públicas do bot do WhatsApp: assinatura inválida, rajada, método proibido, países e
# números ignorados, por dia. Roda no note e só lê os logs dos contêineres.
# Uso: deploy/bot-report.sh [dias]   (padrão: 7)
# O log recomeça quando o contêiner é recriado (deploy) e guarda no máximo 30 MB do `bot-web`. Tentativas em outros
# caminhos morrem no cloudflared: o total e os IPs delas ficam no painel da Cloudflare (Security > Analytics).
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

# Ex.: service_log bot-web 7
service_log() {
  prod_compose --profile tunnel logs --no-log-prefix --no-color --since "$(($2 * 24))h" "$1"
}

started_at() {
  docker inspect -f '{{.Created}}' "$(prod_compose --profile tunnel ps -aq "$1")" | cut -c1-16
}

main() {
  local days="${1:-7}"
  [[ "$days" =~ ^[1-9][0-9]{0,2}$ ]] || fail "dias inválido: '$days' (esperado: 1 a 999)"
  [[ -n "$(prod_compose --profile tunnel ps -aq bot-web)" ]] || fail "o bot-web não existe neste servidor (esperado: Tunnel ligado)"
  service_log bot-web "$days" >"$WORK_DIR/bot-web.log"
  service_log backend "$days" >"$WORK_DIR/backend.log"
  echo "Últimos $days dias. Log do bot-web desde $(started_at bot-web) e do backend desde $(started_at backend) (UTC)."
  echo
  python3 -I -B "$REPO_DIR/deploy/lib/bot_report.py" "$WORK_DIR/bot-web.log" "$WORK_DIR/backend.log"
}

main "$@"
