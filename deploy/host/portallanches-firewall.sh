#!/bin/sh
# Firewall do note (item 3 de "Cuidados com o servidor", lote 7 do mapa de segurança). Instalado por
# deploy/harden-note.sh em /usr/local/sbin/portallanches-firewall e reaplicado no boot pelo
# portallanches-firewall.service. Só a rede da loja (LAN_CIDR em /etc/default/portallanches-firewall) chega no SSH
# e nas portas que o Docker publica (18480 e 443); as respostas do que os contêineres pedem lá fora (SEFAZ, R2,
# API da Anthropic) passam. O Docker passa por cima do INPUT nas portas publicadas: a regra delas fica na DOCKER-USER.
# Com TUNNEL_CIDR no mesmo arquivo (a rede `tunel` do docker-compose.prod.yml), o que vem do Cloudflare Tunnel só
# alcança a própria rede e a internet: nem a loja, nem os outros contêineres, nem o note. Sem ele, nada muda.
# Uso: portallanches-firewall aplicar | remover
set -eu
# O teste (deploy/tests/firewall.test.sh) aponta para outro arquivo.
# shellcheck disable=SC1090
. "${FIREWALL_DEFAULTS:-/etc/default/portallanches-firewall}"
TUNNEL_CIDR="${TUNNEL_CIDR:-}"

# Antes da regra da loja e depois das conexões já abertas: a resposta do bot ao cloudflared precisa passar.
isolate_tunnel() {
  [ -n "$TUNNEL_CIDR" ] || return 0
  iptables -A DOCKER-USER -s "$TUNNEL_CIDR" -d "$TUNNEL_CIDR" -j RETURN
  for private in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16; do
    iptables -A DOCKER-USER -s "$TUNNEL_CIDR" -d "$private" -j DROP
  done
}

apply_rules() {
  iptables -N DOCKER-USER 2>/dev/null || true
  iptables -F DOCKER-USER
  iptables -A DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
  isolate_tunnel
  iptables -A DOCKER-USER -i "$LAN_IFACE" ! -s "$LAN_CIDR" -j DROP
  iptables -A DOCKER-USER -j RETURN
  iptables -N PL-INPUT 2>/dev/null || true
  iptables -F PL-INPUT
  [ -z "$TUNNEL_CIDR" ] || iptables -A PL-INPUT -s "$TUNNEL_CIDR" -j DROP
  iptables -A PL-INPUT -i "$LAN_IFACE" -p tcp --dport 22 ! -s "$LAN_CIDR" -j DROP
  iptables -A PL-INPUT -j RETURN
  iptables -C INPUT -j PL-INPUT 2>/dev/null || iptables -I INPUT -j PL-INPUT
}

remove_rules() {
  iptables -D INPUT -j PL-INPUT 2>/dev/null || true
  iptables -F PL-INPUT 2>/dev/null || true
  iptables -X PL-INPUT 2>/dev/null || true
  iptables -F DOCKER-USER 2>/dev/null || true
  iptables -A DOCKER-USER -j RETURN 2>/dev/null || true
}

case "${1:-}" in
  aplicar) apply_rules ;;
  remover) remove_rules ;;
  *) echo "uso: portallanches-firewall aplicar|remover (veio: '${1:-}')" >&2; exit 2 ;;
esac
