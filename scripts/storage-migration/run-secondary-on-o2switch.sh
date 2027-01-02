#!/usr/bin/env bash
# Resumable, isolated copy of the secondary Pilot Pro Supabase project.
# Source objects and the production project are never modified.
set -Eeuo pipefail
umask 077

HOME_DIR="${HOME:?HOME absent}"
STORAGE="$HOME_DIR/pp-private-storage"
TOOLS="$STORAGE/tools"
CONFIG="$HOME_DIR/.config/pp-storage-migration-secondary.env"
NODE=""
for candidate in \
  "${PP_NODE_BIN:-}" \
  "$HOME_DIR/nodevenv/pp/24/bin/node" \
  "$HOME_DIR/nodevenv/pp/22/bin/node" \
  "$HOME_DIR/nodevenv/pp/20/bin/node" \
  "$HOME_DIR"/nodevenv/*/*/bin/node \
  "$HOME_DIR"/.nvm/versions/node/*/bin/node \
  "/opt/alt/alt-nodejs24/root/usr/bin/node" \
  "/opt/alt/alt-nodejs22/root/usr/bin/node" \
  "/usr/local/bin/node" \
  "/usr/bin/node" \
  "$(command -v node 2>/dev/null || true)"
do
  [[ -n "$candidate" && -x "$candidate" ]] || continue
  if "$candidate" --version >/dev/null 2>&1; then NODE="$candidate"; break; fi
done

RAW="https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage-clean/scripts/storage-migration/migrate-storage.mjs"
SCRIPT="$TOOLS/migrate-storage.mjs"
LOG="$STORAGE/logs/storage-migration-pp-secours-$(date +%Y%m%d-%H%M%S).log"
COPY_LIMIT="${PP_STORAGE_MAX_NEW:-200}"
BATCHES="${PP_STORAGE_BATCHES:-8}"

if [[ -z "$NODE" ]]; then echo "Node.js introuvable dans les emplacements cPanel habituels." >&2; exit 1; fi
if ! command -v curl >/dev/null 2>&1; then echo "curl est requis." >&2; exit 1; fi
if ! [[ "$COPY_LIMIT" =~ ^[1-9][0-9]*$ && "$BATCHES" =~ ^[1-9][0-9]*$ ]]; then
  echo "PP_STORAGE_MAX_NEW et PP_STORAGE_BATCHES doivent être des entiers positifs." >&2
  exit 2
fi

mkdir -p "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
chmod 700 "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
exec > >(tee -a "$LOG") 2>&1

echo "=== Pilot Pro — copie isolée du projet secondaire ==="
echo "Node : $("$NODE" --version)"
echo "Destination : $STORAGE/objects/pp-secours"
echo "Configuration : $CONFIG"

if [[ -f "$CONFIG" ]]; then
  if grep -qF "https://twvtczjoepbufltsqzzm.supabase.co" "$CONFIG" &&
     grep -Eq '^SUPABASE_SERVICE_ROLE_KEY=.+$' "$CONFIG"; then
    echo "Configuration secondaire existante réutilisée."
  else
    echo "Le fichier $CONFIG existe mais ne correspond pas au projet secondaire attendu."
    echo "Aucun écrasement automatique effectué."
    exit 2
  fi
else
  printf "%s" "Clé service_role du projet secondaire (saisie masquée) : "
  if [[ -r /dev/tty ]]; then read -r -s SERVICE_ROLE_KEY </dev/tty; else echo "Terminal interactif requis." >&2; exit 2; fi
  printf "\\n"
  if [[ -z "$SERVICE_ROLE_KEY" ]]; then echo "Clé vide : arrêt." >&2; exit 2; fi
  {
    printf '%s\\n' 'SUPABASE_URL=https://twvtczjoepbufltsqzzm.supabase.co'
    printf 'SUPABASE_SERVICE_ROLE_KEY=%s\\n' "$SERVICE_ROLE_KEY"
  } > "$CONFIG"
  unset SERVICE_ROLE_KEY
  chmod 600 "$CONFIG"
fi
chmod 600 "$CONFIG"

echo "Récupération de l'utilitaire..."
curl --fail --location --show-error "$RAW" -o "$SCRIPT"
chmod 600 "$SCRIPT"
"$NODE" --check "$SCRIPT"
"$NODE" "$SCRIPT" --help

echo "=== INVENTAIRE INITIAL (sans copie) ==="
PP_STORAGE_MIGRATION_ENV="$CONFIG" "$NODE" "$SCRIPT" --project=pp-secours

for batch in $(seq 1 "$BATCHES"); do
  echo "========== LOT $batch / $BATCHES (maximum $COPY_LIMIT nouveaux objets) =========="
  PP_STORAGE_MIGRATION_ENV="$CONFIG" "$NODE" "$SCRIPT" --project=pp-secours --copy --max-new="$COPY_LIMIT"
done

echo "=== INVENTAIRE FINAL ==="
PP_STORAGE_MIGRATION_ENV="$CONFIG" "$NODE" "$SCRIPT" --project=pp-secours
echo "Copie secondaire terminée sans suppression de source."
echo "Journal : $LOG"
echo "Les objets Supabase et les cinq buckets legacy vides ont été préservés."
