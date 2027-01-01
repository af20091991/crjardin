#!/usr/bin/env bash
# Finalize the production Storage copy and verify every local object.
# This script never deletes or changes Supabase objects or database records.
set -Eeuo pipefail
umask 077

HOME_DIR="${HOME:?HOME absent}"
STORAGE="$HOME_DIR/pp-private-storage"
TOOLS="$STORAGE/tools"
LOG_DIR="$STORAGE/logs"
LOG="$LOG_DIR/storage-migration-finalize-$(date +%Y%m%d-%H%M%S).log"
SCRIPT="$TOOLS/migrate-storage.mjs"
RAW="https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage-latest-main/scripts/storage-migration/migrate-storage.mjs"

NODE="${PP_NODE_BIN:-$HOME_DIR/nodevenv/pp/24/bin/node}"
if [[ ! -x "$NODE" ]]; then NODE="$(command -v node || true)"; fi
if [[ -z "$NODE" || ! -x "$NODE" ]]; then
  echo "Node.js introuvable. Aucun transfert lancé." >&2
  exit 1
fi
CONFIG="$HOME_DIR/.config/pp-storage-migration.env"
if [[ -L "$CONFIG" || ! -f "$CONFIG" ]]; then
  echo "Configuration production absente ou lien symbolique : $CONFIG" >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1 || ! command -v pgrep >/dev/null 2>&1; then
  echo "curl et pgrep sont requis." >&2
  exit 1
fi

if [[ -L "$STORAGE" ]]; then
  echo "Le répertoire de stockage privé est un lien symbolique : $STORAGE" >&2
  exit 2
fi
mkdir -p "$STORAGE"
if [[ -L "$TOOLS" || -L "$LOG_DIR" ]]; then
  echo "Un répertoire tools/logs est un lien symbolique. Arrêt sans écriture." >&2
  exit 2
fi
mkdir -p "$TOOLS" "$LOG_DIR"
if [[ -L "$SCRIPT" ]]; then
  echo "L'utilitaire local est un lien symbolique. Arrêt sans écriture." >&2
  exit 2
fi
chmod 700 "$STORAGE" "$TOOLS" "$LOG_DIR"
exec > >(tee -a "$LOG") 2>&1
if pgrep -af '[m]igrate-storage\.mjs' >/dev/null; then
  echo "Un processus migrate-storage.mjs est encore actif."
  echo "Attendre sa fin, puis relancer ce script. Aucun nouveau transfert lancé."
  exit 3
fi

echo "Journal : $LOG"
echo "Mise à jour de l'utilitaire depuis la branche validée..."
curl --fail --location --silent --show-error "$RAW" -o "$SCRIPT"
chmod 600 "$SCRIPT"
"$NODE" --check "$SCRIPT"

for batch in $(seq 1 26); do
  echo "===== VERIFICATION AVANT LOT $batch / 26 ====="
  if "$NODE" "$SCRIPT" --verify-local; then
    echo "Tous les objets de production sont présents et vérifiés."
    exit 0
  fi
  echo "===== COPIE REPRENABLE LOT $batch / 26 ====="
  "$NODE" "$SCRIPT" --copy --max-new=200
done

echo "===== VERIFICATION FINALE ====="
"$NODE" "$SCRIPT" --verify-local
