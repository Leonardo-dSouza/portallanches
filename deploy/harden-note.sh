#!/usr/bin/env bash
# Endurece o note da produção: itens 1, 3 e 6 de "Cuidados com o servidor" (lote 7 do mapa de segurança, S-07),
# pré-requisito do Tunnel. Roda no note, como root:
#   ssh-so-chave       SSH só com chave e sem login de root. Só fecha a senha com 2+ chaves no authorized_keys de
#                      quem rodou o sudo (o PC de dev e o Windows da loja): com uma só, ficaria um único caminho.
#   atualizacoes       unattended-upgrades com as atualizações de segurança do Debian (o Docker fica de fora:
#                      atualizar o Docker reinicia os contêineres no meio do expediente).
#   firewall <rede>    só a rede da loja chega no SSH e nas portas do Docker; reaplicado no boot pelo
#                      portallanches-firewall.service. Desfazer: firewall-desligar.
#   tudo <rede>        os três, nessa ordem.
# Uso: sudo ~/portallanches/deploy/harden-note.sh tudo 10.0.0.0/24
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/host-common.sh
source "$REPO_DIR/deploy/lib/host-common.sh"

readonly SSHD_DROPIN="/etc/ssh/sshd_config.d/10-portallanches.conf"
readonly FIREWALL_BIN="/usr/local/sbin/portallanches-firewall"
readonly FIREWALL_UNIT="portallanches-firewall.service"
readonly FIREWALL_DEFAULTS="/etc/default/portallanches-firewall"

main() {
  [[ "$(id -u)" == 0 ]] || fail "rode com sudo (esperado: root; veio uid $(id -u))"
  case "${1:-}" in
    ssh-so-chave) ssh_keys_only ;;
    atualizacoes) enable_security_updates ;;
    firewall) install_firewall "${2:-}" ;;
    firewall-desligar) remove_firewall ;;
    tudo) require_lan_cidr "${2:-}"; ssh_keys_only; enable_security_updates; install_firewall "$2" ;;
    *) fail "comando inválido: '${1:-}' (esperado: ssh-so-chave, atualizacoes, firewall <rede>, firewall-desligar ou tudo <rede>)" ;;
  esac
}

ssh_keys_only() {
  local keys_file count
  keys_file="$(getent passwd "${SUDO_USER:-root}" | cut -d: -f6)/.ssh/authorized_keys"
  count="$(count_ssh_keys "$keys_file")"
  if (( count < 2 )); then
    echo "ssh: a senha CONTINUA ligada: $keys_file tem $count chave(s), esperado 2+ (PC de dev e Windows da loja)"
    return 0
  fi
  printf '%s\n' "# deploy/harden-note.sh (lote 7, item 1): só chave, sem root." \
    "PasswordAuthentication no" "KbdInteractiveAuthentication no" "PermitRootLogin no" >"$SSHD_DROPIN"
  if ! sshd -t; then
    rm -f "$SSHD_DROPIN"
    fail "o sshd recusou $SSHD_DROPIN (nada mudou; a senha continua ligada)"
  fi
  systemctl reload ssh
  echo "ssh: só com chave ($count chaves em $keys_file); as sessões abertas continuam"
}

enable_security_updates() {
  DEBIAN_FRONTEND=noninteractive apt-get install -y -q unattended-upgrades >/dev/null
  printf '%s\n' 'APT::Periodic::Update-Package-Lists "1";' 'APT::Periodic::Unattended-Upgrade "1";' \
    >/etc/apt/apt.conf.d/20auto-upgrades
  unattended-upgrade --dry-run >/dev/null 2>&1 || fail "unattended-upgrade --dry-run falhou (rode-o à mão para ver)"
  echo "atualizações: segurança do Debian todo dia, sem reiniciar o note sozinho"
}

install_firewall() {
  local cidr="${1:-}" iface tunnel_line
  require_lan_cidr "$cidr"
  iface="$(ip -4 -o route show "$cidr" | awk '{ print $3; exit }')"
  [[ -n "$iface" ]] || fail "nenhuma placa de rede do note está em $cidr (esperado: a rede da loja)"
  install -m 755 "$REPO_DIR/deploy/host/portallanches-firewall.sh" "$FIREWALL_BIN"
  # Reinstalar o firewall não pode soltar a rede do Tunnel: a linha dela, posta à mão, continua.
  tunnel_line="$(grep -E '^TUNNEL_CIDR=' "$FIREWALL_DEFAULTS" 2>/dev/null || true)"
  printf 'LAN_CIDR=%s\nLAN_IFACE=%s\n%s\n' "$cidr" "$iface" "$tunnel_line" >"$FIREWALL_DEFAULTS"
  install -m 644 "$REPO_DIR/deploy/host/$FIREWALL_UNIT" "/etc/systemd/system/$FIREWALL_UNIT"
  systemctl daemon-reload
  systemctl enable --quiet "$FIREWALL_UNIT"
  systemctl restart "$FIREWALL_UNIT"
  check_containers_reach_internet
  echo "firewall: só $cidr ($iface) chega no SSH, na 18480 e na 443"
}

# As respostas do que os contêineres pedem lá fora passam pela DOCKER-USER: se a regra de "já estabelecida"
# falhasse, a nota da SEFAZ, o R2 e o assistente parariam. Testa e desfaz se não passar.
check_containers_reach_internet() {
  local backend
  backend="$(docker ps --filter name=portallanches-prod-backend --format '{{.Names}}' | head -n1)"
  [[ -n "$backend" ]] || { echo "firewall: backend parado, teste de saída pulado"; return 0; }
  if docker exec "$backend" node -e "fetch('https://1.1.1.1').then(()=>process.exit(0),()=>process.exit(1))"; then
    return 0
  fi
  remove_firewall
  fail "com o firewall, o backend não chegou na internet (https://1.1.1.1): regras desfeitas"
}

remove_firewall() {
  systemctl disable --now --quiet "$FIREWALL_UNIT" 2>/dev/null || true
  [[ -x "$FIREWALL_BIN" ]] && "$FIREWALL_BIN" remover
  echo "firewall: desligado"
}

main "$@"
