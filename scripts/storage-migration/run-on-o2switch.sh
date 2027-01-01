#!/usr/bin/env bash
# Bootstrap one-shot for the Pilot Pro o2switch storage copy.
# Downloads the reviewed Node utility from the isolated preparation branch,
# reuses a matching private config or prompts once for the service-role key,
# runs an inventory, then copies. Supabase source objects are never deleted.
set -Eeuo pipefail
umask 077

HOME_DIR="\${HOME:?HOME absent}"
STORAGE="$HOME_DIR/pp-private-storage"
TOOLS="$STORAGE/tools"
CONFIG="$HOME_DIR/.config/pp-storage-migration.env"
NODE="$HOME_DIR/nodevenv/pp/24/bin/node"
RAW="https://raw.githubusercontent.com/af20091991/crjardin/chore/storage-migration-preparation/scripts/storage-migration/migrate-storage.mjs"
SCRIPT="$TOOLS/migrate-storage.mjs"
LOG="$STORAGE/logs/storage-migration-bootstrap-$(date +%Y%m%d-%H%M%S).log"

if [[ ! -x "$NODE" ]]; then
  NODE="$(command -v node || true)"
fi
if [[ -z "$NODE" || ! -x "$NODE" ]]; then
  echo "Node.js introuvable. Chemin cPanel attendu : $HOME_DIR/nodevenv/pp/24/bin/node" >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1; then
  echo "curl est requis pour récupérer l'utilitaire." >&2
  exit 1
fi

mkdir -p "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
chmod 700 "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
exec > >(tee -a "$LOG") 2>&1

echo "=== Pilot Pro — préparation de la copie privée ==="
echo "Node : $("$NODE" --version)"
echo "Stockage : $STORAGE"
echo "Journal : $LOG"

if [[ -f "$CONFIG" ]]; then
  if grep -qF "https://wdygsbmivqxvgkgpbrqc.supabase.co" "$CONFIG" &&
     grep -Eq '^SUPABASE_SERVICE_ROLE_KEY=.+$' "$CONFIG"; then
    echo "Configuration Supabase de production existante réutilisée."
  else
    echo "Le fichier $CONFIG existe mais ne correspond pas à la configuration attendue."
    echo "Aucun écrasement automatique effectué. Corrige ce fichier avec l'URL de production et la clé service_role, puis relance."
    exit 2
  fi
else
  read -r -s -p "Clé Supabase service_role de production (saisie masquée) : " SERVICE_ROLE_KEY
  echo
  if [[ -z "$SERVICE_ROLE_KEY" ]]; then
    echo "Clé vide : arrêt sans transfert." >&2
    exit 2
  fi
  {
    printf '%s\n' 'SUPABASE_URL=https://wdygsbmivqxvgkgpbrqc.supabase.co'
    printf 'SUPABASE_SERVICE_ROLE_KEY=%s\n' "$SERVICE_ROLE_KEY"
  } > "$CONFIG"
  unset SERVICE_ROLE_KEY
  chmod 600 "$CONFIG"
fi
chmod 600 "$CONFIG"

echo "Récupération de l'utilitaire depuis la branche de préparation..."
curl --fail --location --silent --show-error "$RAW" -o "$SCRIPT"
chmod 600 "$SCRIPT"
"$NODE" --check "$SCRIPT"
"$NODE" "$SCRIPT" --help

echo
echo "=== INVENTAIRE SANS COPIE ==="
"$NODE" "$SCRIPT"

echo
echo "=== COPIE VERS LE STOCKAGE PRIVÉ (AUCUNE SUPPRESSION SOURCE) ==="
COPY_STARTED="$(date +%s)"
set +e
"$NODE" "$SCRIPT" --copy
COPY_STATUS=$?
set -e

MANIFEST="$(find "$STORAGE/manifests" -maxdepth 1 -type f -name 'storage-migration-*.jsonl' -printf '%T@ %p\n' | awk -v since="$COPY_STARTED" '$1 >= since { $1=""; sub(/^ /,""); print }' | sort -r | head -n 1)"
if [[ -n "$MANIFEST" && -f "$MANIFEST" ]]; then
  echo
  echo "=== CONTROLE DU MANIFESTE ==="
  "$NODE" - "$MANIFEST" <<'NODE'
const fs = require("node:fs");
const path = process.argv[2];
const lines = fs.readFileSync(path, "utf8").split(/\r?\n/).filter(Boolean);
const rows = lines.map((line) => JSON.parse(line));
const errors = rows.filter((row) => row.status === "error");
const verified = rows.filter((row) => row.status !== "error");
const bytes = verified.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
console.log("Manifeste :", path);
console.log("Objets vérifiés :", verified.length);
console.log("Objets en erreur :", errors.length);
console.log("Octets vérifiés :", bytes);
if (errors.length) process.exitCode = 2;
NODE
fi

echo
echo "Statut de copie : $COPY_STATUS"
echo "Journal complet : $LOG"
echo "Manifeste : \${MANIFEST:-non créé}"
echo "Les fichiers source Supabase et les références en base n'ont pas été modifiés."
exit "$COPY_STATUS"
