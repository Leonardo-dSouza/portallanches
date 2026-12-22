#!/usr/bin/env bash
# Confere o Cloudflare Tunnel do bot sem conta nem rede: as rotas do exemplo (deploy/tunnel/config.example.yml), com
# a mesma imagem do cloudflared da produção, e o isolamento dos dois contêineres no docker-compose.prod.yml.
# Uso: deploy/tests/tunnel-config.test.sh   (precisa de docker; o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly COMPOSE_FILE="$REPO_DIR/docker-compose.prod.yml"
readonly HOST_URL="https://bot.exemplo.com.br"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
FAILED=0

# Ex.: check "sem o profile" "backend db" "$servicos"
check() {
  local name="$1" wanted="$2" actual="$3"
  if [[ "$actual" == "$wanted" ]]; then
    echo "ok   - $name"
    return 0
  fi
  echo "FAIL - $name: esperado \"$wanted\", veio \"$actual\""
  FAILED=1
}

# Só o que o compose exige hoje: nenhuma variável do bot nem do Tunnel.
prod_config() {
  printf '%s\n' POSTGRES_PASSWORD=x APP_DB_PASSWORD=x >"$WORK_DIR/env"
  env -u COMPOSE_PROFILES docker compose --env-file "$WORK_DIR/env" -f "$COMPOSE_FILE" "$@" config --format json
}

# Lê o compose resolvido com node (o CI e o PC têm). Ex.: query com-tunnel.json 'c.services.web.ports.length'
query() {
  node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1])); console.log(eval(process.argv[2]))' \
    "$WORK_DIR/$1" "$2"
}

test_off_by_default() {
  if ! prod_config >"$WORK_DIR/sem.json"; then
    echo "FAIL - o compose não resolve sem as variáveis do Tunnel"
    FAILED=1
    return 0
  fi
  check "sem o profile, só a pilha da loja" "backend db migrate web" \
    "$(query sem.json 'Object.keys(c.services).sort().join(" ")')"
}

test_isolation() {
  prod_config --profile tunnel >"$WORK_DIR/com.json" || FAILED=1
  check "com o profile, entram os dois" "backend bot-web cloudflared db migrate web" \
    "$(query com.json 'Object.keys(c.services).sort().join(" ")')"
  check "nenhum dos dois publica porta" "0 0" \
    "$(query com.json '["bot-web","cloudflared"].map((s) => (c.services[s].ports ?? []).length).join(" ")')"
  check "cloudflared só na rede tunel" "tunel" \
    "$(query com.json 'Object.keys(c.services.cloudflared.networks).join(" ")')"
  check "bot-web liga as duas redes" "tunel web" \
    "$(query com.json 'Object.keys(c.services["bot-web"].networks).sort().join(" ")')"
  check "ninguém da loja na rede tunel" "" \
    "$(query com.json '["web","backend","db","migrate"].filter((s) => "tunel" in (c.services[s].networks ?? {})).join(" ")')"
  check "ninguém da loja depende dos dois" "" \
    "$(query com.json '["web","backend","db","migrate"].filter((s) => /bot-web|cloudflared/.test(JSON.stringify(c.services[s].depends_on ?? {}))).join(" ")')"
  check "sub-rede fixa, a mesma do firewall" "172.31.250.0/24" \
    "$(query com.json 'c.networks.tunel.ipam.config[0].subnet')"
  check "log com rotação em todos os que ficam no ar" "" \
    "$(query com.json 'Object.entries(c.services).filter(([s, v]) => s !== "migrate" && (v.logging?.options?.["max-size"] !== "10m" || v.logging.options["max-file"] !== "3")).map(([s]) => s).sort().join(" ")')"
  check "os dois sem privilégio" "ALL ALL" \
    "$(query com.json '["bot-web","cloudflared"].map((s) => c.services[s].cap_drop.join()).join(" ")')"
}

cloudflared() {
  docker run --rm --network none -v "$REPO_DIR/deploy/tunnel/config.example.yml:/etc/cloudflared/config.yml:ro" \
    "$(query com.json 'c.services.cloudflared.image')" tunnel --config /etc/cloudflared/config.yml "$@" 2>&1
}

# Para onde o Tunnel manda uma URL. Ex.: service_for https://bot.exemplo.com.br/caixa
service_for() {
  cloudflared ingress rule "$1" | awk '/service:/ { print $2 }'
}

test_ingress() {
  local path url
  cloudflared ingress validate >"$WORK_DIR/validate" || { cat "$WORK_DIR/validate"; FAILED=1; }
  for path in /webhook/whatsapp /privacidade; do
    check "$path vai para o bot-web" "http://bot-web:8081" "$(service_for "$HOST_URL$path")"
  done
  for url in "$HOST_URL/" "$HOST_URL/api/auth/login" "$HOST_URL/webhook/whatsapp/x" "$HOST_URL/x/webhook/whatsapp" \
    "https://caixa.exemplo.com.br/webhook/whatsapp"; do
    check "$url não passa" "http_status:404" "$(service_for "$url")"
  done
}

test_off_by_default
test_isolation
test_ingress
exit "$FAILED"
