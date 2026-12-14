# shellcheck shell=bash
# Funções do backup diário (deploy/backup-daily.sh), carregadas com `source` depois de prod-common.sh.
# Ficam aqui, sem docker nem rede, para o teste deploy/tests/backup-common.test.sh rodar no CI.

# Aceita só uma chave pública do age (age1 + 58 caracteres bech32). A privada (AGE-SECRET-KEY-...) nunca vai
# para o note: com ela, quem pegasse o note abriria todos os backups do R2.
# Ex.: require_age_recipient "$AGE_RECIPIENT"
require_age_recipient() {
  local recipient="${1:-}"
  [[ "$recipient" =~ ^age1[02-9ac-hj-np-z]{58}$ ]] && return 0
  fail "AGE_RECIPIENT inválida: '${recipient:0:12}...' (esperado: a chave pública age1... de 62 caracteres)"
}

# Aceita "remote:bucket" do rclone, sem barra no fim nem pasta. Ex.: require_backup_remote r2:portallanches-backup
require_backup_remote() {
  local remote="${1:-}"
  [[ "$remote" =~ ^[A-Za-z0-9_-]+:[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] && return 0
  fail "BACKUP_REMOTE inválido: '$remote' (esperado: remote:bucket do rclone, ex.: r2:portallanches-backup)"
}

# Nome do backup do mês no R2 a partir do carimbo AAAAMMDD-HHMMSS. O 1º backup do mês grava; os outros acham o
# arquivo e pulam (rclone --ignore-existing). Ex.: monthly_object_name 20261214-233000 → prod-202612.dump.age
monthly_object_name() {
  local stamp="$1"
  [[ "$stamp" =~ ^[0-9]{8}-[0-9]{6}$ ]] || fail "carimbo inválido: '$stamp' (esperado: AAAAMMDD-HHMMSS)"
  echo "prod-${stamp:0:6}.dump.age"
}

# Uma linha JSON por evento, para o journalctl. Os valores vêm do próprio script (nomes de arquivo e números),
# sem aspas nem barra invertida. Ex.: log_event backup_ok prod-20261214-233000.dump 245760
log_event() {
  local event="$1" file="${2:-}" bytes="${3:-0}"
  printf '{"event":"%s","file":"%s","bytes":%d}\n' "$event" "$file" "$bytes"
}
