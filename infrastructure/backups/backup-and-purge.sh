#!/usr/bin/env bash
# Encrypted MongoDB backup & retention purge script for Narayan Chat.
# Usage:
#   MONGODB_URI="mongodb://..." BACKUP_ENC_PASSPHRASE="..." BACKUP_RETENTION_DAYS=30 ./infrastructure/backups/backup-and-purge.sh
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-30}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/narayan_chat_${TIMESTAMP}.archive.enc"

if [[ -z "${MONGODB_URI:-}" ]]; then
  echo "ERROR: MONGODB_URI is required" >&2
  exit 1
fi
if [[ -z "${BACKUP_ENC_PASSPHRASE:-}" ]]; then
  echo "ERROR: BACKUP_ENC_PASSPHRASE is required (never store plaintext backups)" >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

echo "[backup] Creating AES-256-CBC/PBKDF2 encrypted MongoDB archive -> ${OUT_FILE}"
mongodump --uri="${MONGODB_URI}" --archive --gzip \
  | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_ENC_PASSPHRASE -out "${OUT_FILE}"
chmod 600 "${OUT_FILE}"

echo "[purge] Removing encrypted archives older than ${RETENTION_DAYS} day(s)"
find "${BACKUP_DIR}" -type f -name '*.archive.enc' -mtime "+${RETENTION_DAYS}" -delete

echo "[done] Backup and local retention purge complete"
