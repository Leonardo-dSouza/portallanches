#!/usr/bin/env bash
# Sobe o nginx da imagem `web` com a configuração do bot do WhatsApp (frontend/nginx-bot.conf), na frente de um
# backend falso que ecoa o pedido, e confere que só as 2 rotas públicas passam, os limites e que o token de
# verificação (vai na URL) nunca chega ao log.
# Uso: deploy/tests/bot-nginx.test.sh   (precisa de docker; o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly NETWORK="portallanches-bot-nginx-test"
readonly BOT="$NETWORK-bot"
readonly BACKEND="$NETWORK-backend"
readonly DEFAULT_WEB="$NETWORK-padrao"
readonly PORT="18996"
readonly BASE_URL="http://127.0.0.1:$PORT"
readonly WEBHOOK="$BASE_URL/webhook/whatsapp"
readonly SECRET_QUERY="hub.verify_token=segredo-teste"

WORK_DIR="$(mktemp -d)"
trap 'docker rm -f "$BOT" "$BACKEND" "$DEFAULT_WEB" >/dev/null 2>&1; docker network rm "$NETWORK" >/dev/null 2>&1; rm -rf "$WORK_DIR"' EXIT
FAILED=0

nginx_image() {
  awk '/^FROM nginx/ { print $2 }' "$REPO_DIR/frontend/Dockerfile"
}

# Ex.: check "GET /" 404 "$status"
check() {
  local name="$1" wanted="$2" actual="$3"
  if [[ "$actual" == "$wanted" ]]; then
    echo "ok   - $name: $wanted"
    return 0
  fi
  echo "FAIL - $name: esperado \"$wanted\", veio \"$actual\""
  FAILED=1
}

status_of() {
  curl -s -o /dev/null -w '%{http_code}' "$@"
}

start_backend() {
  cat >"$WORK_DIR/backend.conf" <<'CONF'
server {
    listen 3000;
    client_max_body_size 10m;
    location / { return 200 "$request_method $request_uri"; }
}
CONF
  docker run -d --name "$BACKEND" --network "$NETWORK" --network-alias backend \
    -v "$WORK_DIR/backend.conf:/etc/nginx/conf.d/default.conf:ro" "$(nginx_image)" >/dev/null
}

# Os arquivos montados como o Dockerfile os copia, com as mesmas permissões cortadas da produção.
start_bot() {
  docker run -d --name "$BOT" --network "$NETWORK" -p "127.0.0.1:$PORT:8081" \
    --security-opt no-new-privileges:true --cap-drop ALL \
    --cap-add CHOWN --cap-add SETUID --cap-add SETGID --cap-add NET_BIND_SERVICE \
    -v "$REPO_DIR/frontend/nginx-bot.conf:/etc/nginx/bot-nginx.conf:ro" \
    -v "$REPO_DIR/frontend/nginx-snippets:/etc/nginx/snippets:ro" \
    -v "$REPO_DIR/frontend/bot:/usr/share/nginx/bot:ro" \
    "$(nginx_image)" nginx -c /etc/nginx/bot-nginx.conf -g 'daemon off;' >/dev/null || return 1
  for _ in $(seq 1 50); do
    curl -fs -o /dev/null "$BASE_URL/privacidade" && return 0
    sleep 0.2
  done
  return 1
}

test_routes() {
  local path method
  check "GET do webhook chega ao backend com o caminho e a consulta" \
    "GET /webhook/whatsapp?$SECRET_QUERY" "$(curl -s "$WEBHOOK?$SECRET_QUERY")"
  check "POST do webhook chega ao backend" "POST /webhook/whatsapp" "$(curl -s -d '{}' "$WEBHOOK")"
  for method in PUT DELETE; do
    check "$method no webhook" 403 "$(status_of -X "$method" "$WEBHOOK")"
  done
  check "POST na privacidade" 403 "$(status_of -d x "$BASE_URL/privacidade")"
  for path in / /caixa /api/ /api/auth/login /webhook/whatsapp/ /webhook/whatsapp/x /assets/ /privacidade/; do
    check "$path" 404 "$(status_of "$BASE_URL$path")"
  done
}

test_privacy_page() {
  local headers wanted
  headers="$(curl -s -o /dev/null -D - "$BASE_URL/privacidade" | tr -d '\r' | tr '[:upper:]' '[:lower:]')"
  for wanted in "http/1.1 200 ok" "content-type: text/html; charset=utf-8" \
    "content-security-policy: default-src 'self'" "x-content-type-options: nosniff"; do
    check "privacidade tem \"$wanted\"" 1 "$(grep -cF -- "$wanted" <<<"$headers")"
  done
  check "privacidade sem a versão do nginx" 0 "$(grep -c 'server: nginx/' <<<"$headers")"
}

test_body_limit() {
  check "POST de 2 MB" 200 "$(head -c 2000000 /dev/zero | status_of --data-binary @- "$WEBHOOK")"
  check "POST de 4 MB" 413 "$(head -c 4000000 /dev/zero | status_of --data-binary @- "$WEBHOOK")"
}

# O ritmo é por quem a Cloudflare viu: a rajada de um endereço não pode calar a Meta, que vem de outros.
test_rate_limit() {
  local statuses
  statuses="$(seq 1 200 | xargs -P 20 -I{} curl -s -o /dev/null -w '%{http_code}\n' \
    -H 'CF-Connecting-IP: 203.0.113.1' -d '{}' "$WEBHOOK?$SECRET_QUERY")"
  check "200 POST do mesmo endereço: parte recebe 429" sim "$(grep -q '^429$' <<<"$statuses" && echo sim)"
  check "outro endereço logo depois da rajada" 200 \
    "$(status_of -H 'CF-Connecting-IP: 203.0.113.2' -d '{}' "$WEBHOOK")"
}

# Já passaram pedidos normais e 429 com o token na URL; aqui falta o backend parado.
test_token_never_logged() {
  docker stop -t 1 "$BACKEND" >/dev/null
  check "backend parado: erro do nginx, e ele continua de pé" sim \
    "$([[ "$(status_of -m 15 "$WEBHOOK?$SECRET_QUERY")" =~ ^50[24]$ ]] && echo sim)"
  check "o log não tem o token (normal, 429 e backend parado)" 0 \
    "$(docker logs "$BOT" 2>&1 | grep -c 'segredo-teste')"
}

# O registro é o que alimenta o deploy/bot-report.sh: resposta e país, sem o endereço de quem chamou.
test_access_log() {
  curl -s -o /dev/null -H 'CF-IPCountry: NL' -H 'CF-Connecting-IP: 203.0.113.9' -X PUT "$WEBHOOK?$SECRET_QUERY"
  check "o webhook recusado fica no log com resposta e país" 1 \
    "$(docker logs "$BOT" 2>/dev/null | grep -cE '^[^ ]+ PUT 403 [0-9]+ [0-9.]+ NL /webhook/whatsapp$')"
  check "a rajada (429) fica no log" sim \
    "$(grep -qE '^[^ ]+ POST 429 .* /webhook/whatsapp$' <<<"$(docker logs "$BOT" 2>/dev/null)" && echo sim)"
  check "o log não tem o IP de quem chamou" 0 "$(docker logs "$BOT" 2>&1 | grep -c '203\.0\.113\.')"
}

port_answers() {
  docker exec "$DEFAULT_WEB" wget -q -O /dev/null "http://127.0.0.1:$1/" 2>/dev/null
}

# O nginx do caixa usa a mesma imagem: a configuração do bot não pode abrir porta nele.
test_default_command_ignores_bot() {
  docker run -d --name "$DEFAULT_WEB" --network "$NETWORK" \
    -v "$REPO_DIR/frontend/nginx-bot.conf:/etc/nginx/bot-nginx.conf:ro" "$(nginx_image)" >/dev/null
  local open=""
  for _ in $(seq 1 50); do
    port_answers 80 && open="80" && break
    sleep 0.2
  done
  port_answers 8081 && open="$open 8081"
  check "com o comando padrão, só a 80 responde" 80 "$open"
}

docker network create "$NETWORK" >/dev/null
start_backend
if ! start_bot; then
  echo "FAIL - o nginx do bot não subiu"
  docker logs "$BOT" 2>&1 | tail -20
  exit 1
fi
test_routes
test_privacy_page
test_body_limit
test_rate_limit
test_access_log
test_token_never_logged
test_default_command_ignores_bot
exit "$FAILED"
