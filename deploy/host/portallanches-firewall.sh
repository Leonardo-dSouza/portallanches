#!/bin/sh
# Firewall do note (item 3 de "Cuidados com o servidor", lote 7 do mapa de segurança). Instalado por
# deploy/harden-note.sh em /usr/local/sbin/portallanches-firewall e reaplicado no boot pelo
# portallanches-firewall.service. Só a rede da loja (LAN_CIDR em /etc/default/portallanches-firewall) chega no SSH
# e nas portas que o Docker publica (18480 e 443); as respostas do que os contêineres pedem lá fora (SEFAZ, R2,
# API da Anthropic) passam. O Docker passa por cima do INPUT nas portas publicadas: a regra delas fica na DOCKER-USER.
# Uso: portallanches-firewall aplicar | remover
set -eu
# shellcheck disable=SC1091
. /etc/default/portallanches-firewall

apply_rules() {
  iptables -N DOCKER-USER 2>/dev/null || true
  iptables -F DOCKER-USER
  iptables -A DOCKER-USER -m conntrack --ctstate RELATED,ESTABLISHED -j RETURN
  iptables -A DOCKER-USER -i "$LAN_IFACE" ! -s "$LAN_CIDR" -j DROP
  iptables -A DOCKER-USER -j RETURN
  iptables -N PL-INPUT 2>/dev/null || true
  iptables -F PL-INPUT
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
