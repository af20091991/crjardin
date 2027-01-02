#!/usr/bin/env bash
# Bootstrap one-shot for the Pilot Pro o2switch storage copy.
# Downloads the reviewed Node utility from the isolated delivery branch,
# reuses a matching private config or prompts once for the service-role key,
# runs an inventory, then performs one bounded, resumable batch. Supabase source objects are never deleted.
set -Eeuo pipefail
umask 077

HOME_DIR="${HOME:?HOME absent}"
STORAGE="$HOME_DIR/pp-private-storage"
TOOLS="$STORAGE/tools"
CONFIG="$HOME_DIR/.config/pp-storage-migration.env"
# Détection robuste du runtime Node.js cPanel.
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
  if "$candidate" --version >/dev/null 2>&1; then
    NODE="$candidate"
    break
  fi
done
RAW="https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage-clean/scripts/storage-migration/migrate-storage.mjs"
SCRIPT="$TOOLS/migrate-storage.mjs"
LOG="$STORAGE/logs/storage-migration-bootstrap-$(date +%Y%m%d-%H%M%S).log"
COPY_LIMIT="${PP_STORAGE_MAX_NEW:-200}"
if ! [[ "$COPY_LIMIT" =~ ^[1-9][0-9]*$ ]]; then echo "PP_STORAGE_MAX_NEW doit être un entier positif." >&2; exit 2; fi

if [[ -z "$NODE" ]]; then
  echo "Node.js introuvable dans les emplacements cPanel habituels." >&2
  echo "HOME=$HOME_DIR" >&2
  echo "PATH=$PATH" >&2
  if [[ -d "$HOME_DIR/nodevenv" ]]; then
    echo "Exécutables Node repérés dans nodevenv :" >&2
    find "$HOME_DIR/nodevenv" -maxdepth 6 -type f -name node -print 2>/dev/null | head -n 30 >&2
  else
    echo "Répertoire $HOME_DIR/nodevenv absent." >&2
  fi
  echo "Aucun transfert n'a été lancé." >&2
  exit 1
fi
if ! command -v curl >/dev/null 2>&1; then
  echo "curl est requis pour récupérer l'utilitaire." >&2
  exit 1
fi

mkdir -p "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
chmod 700 "$STORAGE" "$TOOLS" "$STORAGE/objects" "$STORAGE/staging" "$STORAGE/quarantine" "$STORAGE/manifests" "$STORAGE/logs" "$HOME_DIR/.config"
# Keep all progress visible in the interactive cPanel terminal.
# The migration utility writes its own manifest; no output redirection is used.

echo "=== Pilot Pro — préparation de la copie privée ==="
echo "Node : $("$NODE" --version)"
echo "Stockage : $STORAGE"
echo "Journal de manifeste : $STORAGE/manifests"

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
  printf "%s" "Clé Supabase service_role de production (saisie masquée) : "
  if [[ -r /dev/tty ]]; then read -r -s SERVICE_ROLE_KEY </dev/tty; else echo "Terminal interactif requis pour saisir la clé." >&2; exit 2; fi
  printf "\\n"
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

exec > >(tee -a "$LOG") 2>&1

echo "Récupération de l'utilitaire depuis la branche de livraison..."
curl --fail --location --show-error "$RAW" -o "$SCRIPT"
chmod 600 "$SCRIPT"
"$NODE" --check "$SCRIPT"
"$NODE" "$SCRIPT" --help

echo
echo "=== INVENTAIRE SANS COPIE ==="
"$NODE" "$SCRIPT"

echo
echo "=== LOT DE COPIE REPRENABLE : maximum $COPY_LIMIT nouveaux objets (aucune suppression source) ==="
COPY_STARTED="$(date +%s)"
set +e
"$NODE" "$SCRIPT" --copy --max-new="$COPY_LIMIT"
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
echo "Manifeste : ${MANIFEST:-non créé}"
echo "Les fichiers source Supabase et les références en base n'ont pas été modifiés."
echo "Pour continuer, relancer le script : les objets déjà vérifiés seront repris sans nouveau téléchargement."
exit "$COPY_STATUS"
