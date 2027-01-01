# Migration du Storage Supabase vers o2switch

## État et sécurité

Cet outil est une première étape de transfert, pas une bascule applicative. Il :
- inventorie les sept buckets connus, y compris `pp-backups` ;
- copie les objets privés vers `~/pp-private-storage/objects/<bucket>/<chemin>` ;
- vérifie la taille annoncée par Storage et calcule SHA-256 ;
- écrit un journal JSONL dans `~/pp-private-storage/manifests` ;
- reprend les fichiers déjà présents en les comparant par SHA-256 ;
- place un fichier local différent en quarantaine avant remplacement.

Il ne modifie ni la base Supabase, ni les objets source, ni les politiques RLS. Il ne supprime aucun fichier. Il ne constitue pas encore le mécanisme de lecture/écriture utilisé par l'application.

## Pré-requis

- Node.js 20 ou plus (l'hébergement Pilot Pro utilise Node 24).
- Stockage privé déjà préparé : `/home/foan8002/pp-private-storage`, permissions 700.
- Au moins 2 Gio libres sont réservés par précaution.
- Une clé service role Supabase, conservée uniquement dans le fichier de configuration local, jamais dans Git ni dans le chat.

Créer `~/.config/pp-storage-migration.env` avec permissions 600 :

```bash
umask 077
mkdir -p "$HOME/.config"
cat > "$HOME/.config/pp-storage-migration.env" <<'EOF'
SUPABASE_URL=https://wdygsbmivqxvgkgpbrqc.supabase.co
SUPABASE_SERVICE_ROLE_KEY=COLLER_LA_CLE_SERVICE_ROLE_ICI
EOF
chmod 600 "$HOME/.config/pp-storage-migration.env"
```

La clé doit être saisie directement dans le terminal sécurisé. Ne jamais la copier dans un ticket, un dépôt, un rapport partagé ou une conversation.

## Exécution

Depuis la racine du dépôt, après avoir récupéré cette branche :

```bash
node scripts/storage-migration/migrate-storage.mjs
```

Cette commande réalise uniquement l'inventaire et ne copie aucun objet.

Copie complète, une fois l'inventaire contrôlé :

```bash
node scripts/storage-migration/migrate-storage.mjs --copy
```

Copie d'un bucket isolé :

```bash
node scripts/storage-migration/migrate-storage.mjs --copy --bucket=chantier-photos
```

Les buckets connus sont : `ap-orders`, `chantier-photos`, `chat-attachments`, `client-plannings`, `client-premium`, `intervention-reports`, `pp-backups`.

## Résultat attendu et contrôle

- Objets : `~/pp-private-storage/objects/`
- Fichiers temporaires : `~/pp-private-storage/staging/`
- Quarantaine locale : `~/pp-private-storage/quarantine/`
- Manifestes : `~/pp-private-storage/manifests/storage-migration-*.jsonl`

Chaque ligne de manifeste est indépendante et contient bucket, clé logique, taille, SHA-256, date source disponible et statut. Les erreurs sont consignées objet par objet ; le code de sortie est 2 si au moins une copie a échoué. Une relance est possible sans toucher aux objets Supabase.

**Ne pas mettre en production le nouveau stockage et ne pas supprimer Supabase après cette copie seule.** Il reste à développer et tester l'API privée Pilot Pro, recenser toutes les références métier indirectes, basculer lectures et écritures, valider les partages/permissions, et seulement ensuite envisager une rétention des sources.


## Projet secondaire `pp-secours` (namespace isolé)

L'outil accepte désormais `--project=pp-secours`. Ce mode :
- utilise exclusivement `~/.config/pp-storage-migration-secondary.env` (ou le chemin fourni par `PP_STORAGE_MIGRATION_ENV`) ;
- refuse de démarrer si l'hôte de l'URL ne correspond pas au projet secondaire attendu ;
- copie dans `~/pp-private-storage/objects/pp-secours/<bucket>/<chemin>` ;
- écrit des manifestes `storage-migration-pp-secours-*.jsonl` et ne lit que ces manifestes pour la reprise ;
- exclut `pp-backups`, qui n'existe pas dans ce projet, et ignore les buckets vides hors périmètre.

Créer la configuration secondaire séparément, directement dans le Terminal cPanel (ne jamais transmettre la clé dans une conversation) :

```bash
umask 077
mkdir -p "$HOME/.config"
cat > "$HOME/.config/pp-storage-migration-secondary.env" <<'EOF'
SUPABASE_URL=https://twvtczjoepbufltsqzzm.supabase.co
SUPABASE_SERVICE_ROLE_KEY=COLLER_ICI_LA_CLE_SERVICE_ROLE_DU_PROJET_SECONDAIRE
EOF
chmod 600 "$HOME/.config/pp-storage-migration-secondary.env"
```

Inventaire sans copie :

```bash
node scripts/storage-migration/migrate-storage.mjs --project=pp-secours
```

Copie par lots après contrôle de l'inventaire :

```bash
node scripts/storage-migration/migrate-storage.mjs --project=pp-secours --copy --max-new=200
```

**Important :** ne pas définir `PP_STORAGE_MIGRATION_ENV` vers la configuration production lors d'une exécution secondaire. Le contrôle d'hôte arrêtera le script avant tout transfert si la mauvaise configuration est utilisée. Le mode production conserve son chemin historique `objects/<bucket>/` et ses manifestes existants.


## Vérification finale sans téléchargement

Après la fin des processus de copie, exécuter :

```bash
node "$HOME/pp-private-storage/tools/migrate-storage.mjs" --verify-local
```

Ce mode relit l'inventaire Supabase, puis vérifie pour chaque objet le manifeste de copie, la date source `updated_at`, la taille locale et le SHA-256 du fichier privé. Il ne télécharge rien, ne modifie aucun fichier ni aucune donnée Supabase. Le code de sortie est 0 uniquement si tous les objets inventoriés ont un fichier local correspondant ; sinon il retourne 2 et compte les absents/non à jour et les fichiers incohérents.


## Finalisation automatique de la copie production

Après la fin du processus de copie déjà lancé, le script `finish-production-transfer.sh` met à jour l'utilitaire sur le serveur, vérifie d'abord tous les objets puis relance automatiquement des lots de 200 jusqu'à obtenir une vérification complète (26 lots maximum). Il refuse de démarrer si un autre processus de migration est encore actif et conserve un journal horodaté dans `~/pp-private-storage/logs/`.

Depuis le Terminal cPanel :

```bash
curl --fail --location --silent --show-error \
  https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage-latest-main/scripts/storage-migration/finish-production-transfer.sh \
  -o "$HOME/pp-storage-finalize.sh" && bash "$HOME/pp-storage-finalize.sh"
```

Le script ne modifie ni les objets Supabase, ni les références SQL, et ne déploie pas l'application. Si un objet ne peut pas être copié ou vérifié, il s'arrête avec un code non nul et laisse les sources intactes.
