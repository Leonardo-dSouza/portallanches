#!/usr/bin/env bash
# Confere o Alloy do monitoramento sem conta: o isolamento no docker-compose.prod.yml, a configuração aceita pela mesma
# imagem da produção, o envio a um receptor local e a volta sozinho depois de uma queda com arquivos cortados.
# Uso: deploy/tests/monitor-alloy.test.sh   (precisa de docker, node e python3; ~1 min; o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly COMPOSE_FILE="$REPO_DIR/docker-compose.prod.yml"
readonly CONFIG="$REPO_DIR/deploy/monitoring/config.alloy"
readonly CONTAINER="monitor-alloy-test-$$"

WORK_DIR="$(mktemp -d)"
FAILED=0
RECEIVER_PID=""

# shellcheck disable=SC2317,SC2329  # quem chama é o trap
cleanup() {
  docker rm -f "$CONTAINER" >/dev/null 2>&1
  [[ -n "$RECEIVER_PID" ]] && kill "$RECEIVER_PID" 2>/dev/null
  rm -rf "$WORK_DIR"
}
trap cleanup EXIT

# Ex.: check "sem portas" "0" "$portas"
check() {
  local name="$1" wanted="$2" actual="$3"
  if [[ "$actual" == "$wanted" ]]; then
    echo "ok   - $name"
    return 0
  fi
  echo "FAIL - $name: esperado \"$wanted\", veio \"$actual\""
  FAILED=1
}

prod_config() {
  printf '%s\n' POSTGRES_PASSWORD=x APP_DB_PASSWORD=x >"$WORK_DIR/env"
  env -u COMPOSE_PROFILES docker compose --env-file "$WORK_DIR/env" -f "$COMPOSE_FILE" "$@" config --format json
}

# Lê o compose resolvido. `a` = o serviço alloy. Ex.: query 'a.mem_limit'
query() {
  node -e 'const c = JSON.parse(require("fs").readFileSync(process.argv[1])); const a = c.services.alloy ?? {};
    console.log(eval(process.argv[2]))' "$WORK_DIR/com.json" "$1"
}

test_compose() {
  check "sem o profile, sem o Alloy" "backend db migrate web" "$(prod_config | node -e \
    'const c = JSON.parse(require("fs").readFileSync(0)); console.log(Object.keys(c.services).sort().join(" "))')"
  prod_config --profile monitor >"$WORK_DIR/com.json" || FAILED=1
  check "com o profile, entra o alloy" "alloy backend db migrate web" "$(query 'Object.keys(c.services).sort().join(" ")')"
  check "nenhuma porta" "0" "$(query '(a.ports ?? []).length')"
  check "só na rede monitor" "monitor" "$(query 'Object.keys(a.networks ?? {}).join(" ")')"
  check "ninguém mais na rede monitor" "alloy" \
    "$(query 'Object.entries(c.services).filter(([, s]) => "monitor" in (s.networks ?? {})).map(([n]) => n).join(" ")')"
  check "ninguém depende dele, nem ele de ninguém" "0" \
    "$(query 'Object.entries(c.services).filter(([n, s]) => n === "alloy" ? s.depends_on : "alloy" in (s.depends_on ?? {})).length')"
  check "256 MB sem swap e um quarto de núcleo" "268435456 268435456 0.25" \
    "$(query '[a.mem_limit, a.memswap_limit, a.cpus].join(" ")')"
  check "primeiro a sair se faltar memória no note" "1000" "$(query 'a.oom_score_adj')"
  check "sem privilégio, raiz só leitura" "ALL true no-new-privileges:true" \
    "$(query '[a.cap_drop, a.read_only, a.security_opt].join(" ")')"
  check "imagem com versão e digest" "true" "$(query '/^grafana\/alloy:v[\d.]+@sha256:[0-9a-f]{64}$/.test(a.image)')"
  check "só enxerga a pasta do coletor e a configuração, sem escrever" "/etc/alloy/config.alloy:true /var/lib/portallanches-monitor:true" \
    "$(query '(a.volumes ?? []).map((v) => v.target + ":" + v.read_only).sort().join(" ")')"
  check "da pasta do coletor, só a parte exportada" "true" \
    "$(query '(a.volumes ?? []).some((v) => v.source.endsWith("/export"))')"
  check "dados só em memória" "true" "$(query '(a.tmpfs ?? []).some((t) => t.startsWith("/var/lib/alloy:"))')"
}

# Receptor local: anota o caminho e o tamanho de cada envio.
start_receiver() {
  cat >"$WORK_DIR/receiver.py" <<'PY'
import http.server
import sys


class Receiver(http.server.BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        size = len(self.rfile.read(int(self.headers["content-length"])))
        with open(sys.argv[1] + "/received", "a", encoding="utf-8") as log:
            log.write(f"{self.path} {size}\n")
        self.send_response(204)
        self.end_headers()

    def log_message(self, *_: object) -> None:
        pass


server = http.server.HTTPServer(("127.0.0.1", 0), Receiver)
with open(sys.argv[1] + "/port", "w", encoding="utf-8") as port:
    port.write(str(server.server_address[1]))
server.serve_forever()
PY
  python3 -I "$WORK_DIR/receiver.py" "$WORK_DIR" &
  RECEIVER_PID=$!
  timeout 10 sh -c "until [ -s '$WORK_DIR/port' ]; do sleep 0.1; done"
}

write_snapshot() {
  { echo "# TYPE pl_api_up gauge"; for i in $(seq 60); do echo "pl_api_up{n=\"$i\"} 1"; done; } >"$WORK_DIR/export/new"
  mv "$WORK_DIR/export/new" "$WORK_DIR/export/state.prom"
}

add_event() {
  printf '{"at":"%s","source":"web","event":"http_500","status":500}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    >>"$WORK_DIR/export/events.jsonl"
}

# As mesmas travas do compose, com a coleta acelerada de 60 para 5 s.
start_alloy() {
  local url
  url="http://127.0.0.1:$(cat "$WORK_DIR/port")"
  sed 's/"60s"/"5s"/; s/"10s"/"4s"/' "$CONFIG" >"$WORK_DIR/config.alloy"
  docker run -d --name "$CONTAINER" --user "$(id -u)" --network host --read-only --cap-drop ALL \
    --memory 256m --memory-swap 256m --tmpfs "/var/lib/alloy:uid=$(id -u),mode=700,size=32m" \
    -e GRAFANA_METRICS_URL="$url/metricas" -e GRAFANA_METRICS_USER=1 -e GRAFANA_LOGS_URL="$url/eventos" \
    -e GRAFANA_LOGS_USER=2 -e GRAFANA_CLOUD_TOKEN=ficticio \
    -v "$WORK_DIR/config.alloy:/etc/alloy/config.alloy:ro" -v "$WORK_DIR/export:/var/lib/portallanches-monitor:ro" \
    "$(query 'a.image')" run /etc/alloy/config.alloy --storage.path=/var/lib/alloy/data --disable-reporting \
    "--server.http.listen-addr=127.0.0.1:$((20000 + RANDOM % 10000))" >/dev/null
}

# Espera um envio grande o bastante para ter os dados. Para antes se o Alloy caiu. Ex.: received /metricas 300
received() {
  local deadline=$((SECONDS + 25))
  while ((SECONDS < deadline)); do
    if awk -v path="$1" -v least="$2" '$1 == path && $2 > least { found = 1 } END { exit !found }' \
      "$WORK_DIR/received" 2>/dev/null; then
      echo sim
      return 0
    fi
    [[ "$(docker inspect -f '{{.State.Status}}' "$CONTAINER")" == running ]] || break
    sleep 0.5
  done
  docker logs --tail 3 "$CONTAINER" >&2
  echo não
}

test_sending() {
  mkdir "$WORK_DIR/export"
  write_snapshot
  add_event
  start_receiver
  start_alloy
  check "chegam as métricas" sim "$(received /metricas 300)"
  check "chegam os eventos" sim "$(received /eventos 50)"
}

test_power_loss() {
  docker kill -s KILL "$CONTAINER" >/dev/null
  head -c 700 "$WORK_DIR/export/state.prom" >"$WORK_DIR/export/cut"
  mv "$WORK_DIR/export/cut" "$WORK_DIR/export/state.prom"
  printf '{"at":"2026-12-29T00:0\0\0\0' >>"$WORK_DIR/export/events.jsonl"
  : >"$WORK_DIR/received"
  docker start "$CONTAINER" >/dev/null
  # O coletor conserta os dois arquivos na subida dele.
  sleep 3
  write_snapshot
  check "depois da queda, voltam as métricas" sim "$(received /metricas 300)"
  check "depois da queda, voltam os eventos" sim "$(received /eventos 50)"
  check "e ele continua de pé" running "$(docker inspect -f '{{.State.Status}}' "$CONTAINER")"
}

test_compose
if docker run --rm -v "$CONFIG:/c.alloy:ro" "$(query 'a.image')" validate /c.alloy; then
  echo "ok   - o Alloy aceita a configuração"
  test_sending
  test_power_loss
else
  echo "FAIL - o Alloy recusou $CONFIG"
  FAILED=1
fi
exit "$FAILED"
