# shellcheck shell=bash
# Funções do HTTPS da loja (deploy/tls-install.sh e deploy/tls-renew.sh), carregadas depois de prod-common.sh.
# Sem docker nem rede, para o teste deploy/tests/tls-common.test.sh rodar no CI.

# Aceita só um nome de host com ponto (o nome do certificado). Ele entra no caminho dos arquivos do lego e num
# comando do contêiner, então nada de barra, aspas ou espaço.
# Ex.: require_tls_domain caixa.exemplo.com.br
require_tls_domain() {
  local domain="${1:-}"
  [[ "$domain" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$ ]] && return 0
  fail "TLS_DOMAIN inválido: '$domain' (esperado: nome com ponto, ex.: caixa.exemplo.com.br)"
}

# Exige cada variável da lista com valor. Ex.: require_env_vars ACME_EMAIL LEGO_DNS_PROVIDER
require_env_vars() {
  local name
  for name in "$@"; do
    [[ -n "${!name:-}" ]] || fail "falta $name (esperado: definida em ~/.config/portallanches-https/env)"
  done
}
