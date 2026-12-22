#!/usr/bin/env bash
# Confere as regras de deploy/host/portallanches-firewall.sh sem root: um `iptables` falso no PATH grava as chamadas.
# Uso: deploy/tests/firewall.test.sh   (o CI roda no job `scripts`)
set -uo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
readonly FIREWALL="$REPO_DIR/deploy/host/portallanches-firewall.sh"
readonly LAN_RULES='DOCKER-USER -i eth9 ! -s 10.0.0.0/24 -j DROP
DOCKER-USER -j RETURN'
readonly SSH_RULES='PL-INPUT -i eth9 -p tcp --dport 22 ! -s 10.0.0.0/24 -j DROP
PL-INPUT -j RETURN'
readonly ESTABLISHED='DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN'
readonly TUNNEL_RULES='DOCKER-USER -s 172.31.250.0/24 -d 172.31.250.0/24 -j RETURN
DOCKER-USER -s 172.31.250.0/24 -d 10.0.0.0/8 -j DROP
DOCKER-USER -s 172.31.250.0/24 -d 172.16.0.0/12 -j DROP
DOCKER-USER -s 172.31.250.0/24 -d 192.168.0.0/16 -j DROP'

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT
FAILED=0

# O -C (a regra já existe?) responde que não, para o script seguir o caminho da primeira vez.
prepare_fake_iptables() {
  mkdir "$WORK_DIR/bin"
  cat >"$WORK_DIR/bin/iptables" <<'FAKE'
#!/bin/sh
echo "$*" >>"$IPTABLES_CALLS"
[ "$1" != "-C" ]
FAKE
  chmod +x "$WORK_DIR/bin/iptables"
}

# Roda o firewall com as linhas dadas no arquivo de padrões e devolve as regras acrescentadas, na ordem.
rules_with() {
  : >"$WORK_DIR/calls"
  printf '%s\n' "$@" >"$WORK_DIR/defaults"
  PATH="$WORK_DIR/bin:$PATH" IPTABLES_CALLS="$WORK_DIR/calls" FIREWALL_DEFAULTS="$WORK_DIR/defaults" \
    sh "$FIREWALL" aplicar || echo "saiu com erro $?"
  sed -n 's/^-A //p' "$WORK_DIR/calls"
}

expect_rules() {
  local name="$1" wanted="$2" actual="$3"
  if [[ "$actual" == "$wanted" ]]; then
    echo "ok   - $name"
    return 0
  fi
  echo "FAIL - $name"
  diff <(echo "$wanted") <(echo "$actual")
  FAILED=1
}

prepare_fake_iptables
expect_rules "sem o Tunnel, as regras de sempre" \
  "$ESTABLISHED"$'\n'"$LAN_RULES"$'\n'"$SSH_RULES" \
  "$(rules_with LAN_CIDR=10.0.0.0/24 LAN_IFACE=eth9)"
expect_rules "com o Tunnel, a rede dele não alcança a loja, os outros contêineres nem o note" \
  "$ESTABLISHED"$'\n'"$TUNNEL_RULES"$'\n'"$LAN_RULES"$'\n''PL-INPUT -s 172.31.250.0/24 -j DROP'$'\n'"$SSH_RULES" \
  "$(rules_with LAN_CIDR=10.0.0.0/24 LAN_IFACE=eth9 TUNNEL_CIDR=172.31.250.0/24)"
exit "$FAILED"
