# shellcheck shell=bash
# Funções do endurecimento do note (deploy/harden-note.sh), carregadas depois de prod-common.sh.
# Sem rede nem root, para o teste deploy/tests/host-common.test.sh rodar no CI.

# Aceita só uma rede privada IPv4 em CIDR (10/8, 172.16/12, 192.168/16), de /8 a /30: é a rede da loja que o
# firewall libera. Ex.: require_lan_cidr 10.0.0.0/24
require_lan_cidr() {
  local cidr="${1:-}" octet='(25[0-5]|2[0-4][0-9]|1?[0-9]?[0-9])'
  local private="^(10\.$octet|172\.(1[6-9]|2[0-9]|3[01])|192\.168)(\.$octet){1,2}/([89]|[12][0-9]|30)$"
  [[ "$cidr" =~ ^$octet(\.$octet){3}/[0-9]+$ && "$cidr" =~ $private ]] && return 0
  fail "rede inválida: '$cidr' (esperado: a rede privada da loja em CIDR, ex.: 10.0.0.0/24)"
}

# Quantas chaves públicas o authorized_keys tem (linhas que não são comentário nem vazias). Arquivo ausente = 0.
# Ex.: count_ssh_keys ~/.ssh/authorized_keys
count_ssh_keys() {
  local file="$1"
  [[ -f "$file" ]] || { echo 0; return 0; }
  grep -c -E '^[[:space:]]*[^#[:space:]]' "$file" || true
}
