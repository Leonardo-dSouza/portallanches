#!/usr/bin/env bash
# Copia o certificado do lego para o volume web_tls da produção, com dono root, e faz o nginx usar o novo:
# reload se o HTTPS já está ligado; restart do `web` se é a primeira vez (o 40-tls.sh só liga a 443 na subida).
# Roda no note: à mão depois do 1º certificado e pelo lego a cada renovação (deploy/tls-renew.sh).
# Variáveis: TLS_DOMAIN (ex.: caixa.exemplo.com.br); LEGO_PATH (padrão ~/.local/share/lego).
# Uso à mão: set -a; . ~/.config/portallanches-https/env; set +a; deploy/tls-install.sh
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/tls-common.sh
source "$REPO_DIR/deploy/lib/tls-common.sh"

# Nome que o Compose dá ao volume `web_tls` do projeto portallanches-prod.
readonly TLS_VOLUME="portallanches-prod_web_tls"
# A imagem do web já está no note (o deploy a carrega): a cópia não baixa nada.
readonly WEB_IMAGE="ghcr.io/leonardo-dsouza/portallanches-web:deployed"

main() {
  require_tls_domain "${TLS_DOMAIN:-}"
  local cert_dir="${LEGO_PATH:-$HOME/.local/share/lego}/certificates"
  [[ -s "$cert_dir/$TLS_DOMAIN.crt" && -s "$cert_dir/$TLS_DOMAIN.key" ]] \
    || fail "certificado não encontrado: $cert_dir/$TLS_DOMAIN.crt e .key (esperado: saída do lego run)"
  ensure_tls_volume
  copy_into_volume "$cert_dir"
  reload_web
}

ensure_tls_volume() {
  docker volume inspect "$TLS_VOLUME" >/dev/null 2>&1 && return 0
  # Com os rótulos do Compose, o `up` usa este volume sem reclamar que ele nasceu fora do Compose.
  docker volume create --label com.docker.compose.project=portallanches-prod \
    --label com.docker.compose.volume=web_tls "$TLS_VOLUME" >/dev/null
}

# Contêiner descartável, sem rede: root com as capacidades padrão lê a chave 600 do lego e grava a cópia de root.
copy_into_volume() {
  local cert_dir="$1"
  docker run --rm --network none --entrypoint sh \
    -v "$cert_dir:/src:ro" -v "$TLS_VOLUME:/tls" "$WEB_IMAGE" -c \
    "install -m 644 '/src/$TLS_DOMAIN.crt' /tls/fullchain.pem && install -m 600 '/src/$TLS_DOMAIN.key' /tls/privkey.pem"
  echo "certificado de $TLS_DOMAIN copiado para o volume $TLS_VOLUME"
}

reload_web() {
  if ! prod_compose exec -T web test -f /etc/nginx/tls-server.conf 2>/dev/null; then
    echo "o web no ar ainda não tem HTTPS (deploy pendente ou parado): o certificado entra na próxima subida"
    return 0
  fi
  if prod_compose exec -T web test -f /etc/nginx/conf.d/tls.conf; then
    prod_compose exec -T web nginx -s reload
    echo "nginx recarregado com o certificado novo"
    return 0
  fi
  prod_compose restart web
  echo "web reiniciado: HTTPS ligado na porta 443"
}

main "$@"
