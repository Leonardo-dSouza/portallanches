#!/usr/bin/env bash
# Backup diário da produção (I-1 do roadmap). Roda no note pelo timer de usuário
# deploy/systemd/portallanches-backup.timer:
#   1. dump do banco (deploy/dump-prod-db.sh), conferido como os outros (começa com PGDMP);
#   2. cópia local em ~/backups/portallanches/diario (pasta 700, arquivo 600), guardando as 14 últimas;
#   3. cópia cifrada com age no Cloudflare R2: diario/ (o próprio bucket apaga com 35 dias) e o 1º do mês em
#      mensal/ (fica).
# O note só tem a chave pública do age: cifra, mas não abre. A privada fica no PC e no gerenciador de senhas.
# Variáveis (o timer lê de ~/.config/portallanches-backup/env, fora do git):
#   AGE_RECIPIENT=age1...                  chave pública
#   BACKUP_REMOTE=r2:portallanches-backup  remote do rclone e bucket (as chaves do R2 ficam no rclone.conf)
# Uso à mão: systemctl --user start portallanches-backup.service; journalctl --user -u portallanches-backup -n 20
set -euo pipefail

REPO_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=deploy/lib/prod-common.sh
source "$REPO_DIR/deploy/lib/prod-common.sh"
# shellcheck source=deploy/lib/backup-common.sh
source "$REPO_DIR/deploy/lib/backup-common.sh"

readonly LOCAL_DIR="${BACKUP_LOCAL_DIR:-$HOME/backups/portallanches/diario}"
readonly KEEP_LOCAL=14

# Arquivos pela metade (dump ou cifra) saem mesmo se o script cair no meio.
PARTIAL_FILES=()
trap 'rm -f "${PARTIAL_FILES[@]}"' EXIT

main() {
  require_age_recipient "${AGE_RECIPIENT:-}"
  require_backup_remote "${BACKUP_REMOTE:-}"
  ensure_private_dir "$LOCAL_DIR"
  local stamp dump
  stamp="$(date +%Y%m%d-%H%M%S)"
  dump="$LOCAL_DIR/prod-$stamp.dump"
  write_local_dump "$dump"
  upload_encrypted "$dump" "$stamp"
  keep_newest_files "$LOCAL_DIR" 'prod-*.dump' "$KEEP_LOCAL"
  log_event backup_ok "$(basename "$dump")" "$(stat -c %s "$dump")"
}

# Dump no arquivo .partial (600) e só vira o nome final depois de conferido.
write_local_dump() {
  local target="$1" partial="$1.partial"
  PARTIAL_FILES+=("$partial")
  create_private_file "$partial"
  "$REPO_DIR/deploy/dump-prod-db.sh" >"$partial" || fail "o dump falhou: $partial (a pilha da produção está de pé?)"
  require_pg_dump_file "$partial"
  mv "$partial" "$target"
}

# Cifra para a chave pública e manda ao R2. O .age local é apagado no fim: o note já guarda o dump aberto.
upload_encrypted() {
  local dump="$1" stamp="$2" sealed="$1.age"
  PARTIAL_FILES+=("$sealed")
  create_private_file "$sealed"
  age --encrypt --recipient "$AGE_RECIPIENT" --output "$sealed" "$dump"
  # --s3-no-head: o HEAD que o rclone 1.60 (Debian 13) faz depois do PUT volta 501 NotImplemented no R2, e o
  # envio só passava na 2ª tentativa (visto em 2026-12-14). Sem ele, o rclone confere o MD5 pelo ETag do PUT.
  rclone copyto --s3-no-head "$sealed" "$BACKUP_REMOTE/diario/$(basename "$sealed")" \
    || fail "envio ao R2 falhou: $BACKUP_REMOTE/diario (confira o rclone.conf e o token do bucket)"
  rclone copyto --s3-no-head --ignore-existing "$sealed" "$BACKUP_REMOTE/mensal/$(monthly_object_name "$stamp")" \
    || fail "envio ao R2 falhou: $BACKUP_REMOTE/mensal (confira o rclone.conf e o token do bucket)"
  log_event uploaded "$(basename "$sealed")" "$(stat -c %s "$sealed")"
}

main "$@"
