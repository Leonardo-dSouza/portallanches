#!/usr/bin/env bash
# Renova o certificado do HTTPS da loja quando faltam 30 dias ou menos (antes disso o lego não faz nada) e, se
# renovou, chama deploy/tls-install.sh. Roda no note pelo timer de usuário deploy/systemd/portallanches-tls-renew.timer.
# Variáveis (~/.config/portallanches-https/env, fora do git, modo 600):
#   TLS_DOMAIN=loja.duckdns.org   (caixa.exemplo.com.br quando o domínio vier)
#   ACME_EMAIL=...                         contato da conta no Let's Encrypt
#   LEGO_DNS_PROVIDER=duckdns              (cloudflare quando o domínio vier)
#   DUCKDNS_TOKEN_FILE=...                 ou CLOUDFLARE_DNS_API_TOKEN_FILE, o token do provedor
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/tls-common.sh
source "$REPO_DIR/deploy/lib/tls-common.sh"

main() {
  require_tls_domain "${TLS_DOMAIN:-}"
  require_env_vars ACME_EMAIL LEGO_DNS_PROVIDER
  lego --accept-tos --email "$ACME_EMAIL" --dns "$LEGO_DNS_PROVIDER" --domains "$TLS_DOMAIN" \
    --path "${LEGO_PATH:-$HOME/.local/share/lego}" \
    renew --days 30 --renew-hook "$REPO_DIR/deploy/tls-install.sh"
}

main "$@"
