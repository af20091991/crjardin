# Pilot Pro — migration du stockage Supabase vers o2switch

> Branche de préparation uniquement. Aucun déploiement, aucune écriture SQL et aucune suppression Supabase n'ont été effectués.

## Objectif et règles impératives

Déplacer les fichiers lourds de Pilot Pro vers un stockage privé o2switch, en conservant Supabase pour les données métier, les relations, les chemins logiques et les métadonnées.

1. Aucun objet Supabase supprimé avant copie vérifiée, références migrées et accès réel validé.
2. Aucun document client dans le webroot.
3. Reproduire les autorisations actuelles : rôles, affectations SST, accès Premium, liens client et albums partagés, expiration et révocation.
4. Migration reprenable, idempotente, journalisée, sans écrasement silencieux.
5. Pas de push/merge sur `main` ni de déploiement pendant cette phase.
6. Chaque objet est vérifié par taille et SHA-256.
7. Retour arrière possible jusqu'à validation complète.

## État du serveur o2switch constaté

- Application : `/home/foan8002/pp`
- Passenger : `/home/foan8002/pp.delagraineaujardin.com/.htaccess`
- Node Passenger : `/home/foan8002/nodevenv/pp/24/bin/node`
- Version constatée en Terminal : Node v24.24.0
- Entrée Nitro : `server/index.mjs`, preset `node-server`
- Webroot inspecté : `/home/foan8002/public_html`
- Stockage privé créé : `/home/foan8002/pp-private-storage`
- Sous-répertoires : `objects`, `staging`, `quarantine`, `manifests`, `logs`
- Permissions des répertoires : 700, propriétaire `foan8002:foan8002`
- Vérification : stockage hors du webroot.
- Espace disque disponible au diagnostic : environ 391 Go ; utilisation globale du volume 93 %.

La préparation du répertoire est confirmée. Une première copie partielle a ensuite été exécutée ; son état détaillé figure dans la section d'exécution ci-dessous.

## Inventaire Supabase production

Projet `wdygsbmivqxvgkgpbrqc`. Les sept buckets sont privés (`public=false`). `chat-attachments` est vide.

| Bucket | Objets | Octets |
|---|---:|---:|
| chantier-photos | 1 468 | 731 667 044 |
| pp-backups | 5 482 | 325 934 174 |
| intervention-reports | 40 | 324 554 428 |
| client-premium | 42 | 51 530 695 |
| ap-orders | 8 | 29 225 048 |
| client-plannings | 16 | 5 857 610 |
| chat-attachments | 0 | 0 |
| **Total** | **7 056** | **1 468 768 999** |

Limites de buckets constatées : ap-orders 5 MiB PDF ; client-plannings 15 MiB PDF ; client-premium 25 MiB ; pp-backups 200 MiB ; les trois autres sans limite configurée.

### Politiques Storage constatées

- `pp-backups` : admins uniquement pour toutes les opérations.
- `intervention-reports` : lecture par membres approuvés ; upload authentifié avec propriétaire égal à l'utilisateur.
- `chantier-photos` : lecture et upload authentifiés ; règle distincte de lecture des photos SST liées aux missions actives et prestataires affectés.
- `client-premium` : lecture, insertion, mise à jour et suppression réservées aux éditeurs Premium.
- Aucun bucket n'est public.

La politique de lecture authentifiée sur `chantier-photos` est large dans la configuration actuelle. La migration ne doit ni l'élargir davantage ni la remplacer par des URLs publiques.

## Références métier confirmées par requêtes SQL

| Table.colonne | Lignes avec chemin | Chemins distincts |
|---|---:|---:|
| intervention_photos.storage_path | 1 022 | 1 022 |
| client_premium_documents.storage_path | 40 | 40 |
| interventions.pdf_storage_path | 27 | 27 |
| interventions.sent_pdf_storage_path | 27 | 27 |
| intervention_report_history.pdf_storage_path | 88 | 32 |
| ap_order_sends.pdf_path | 8 | 8 |
| clients.ceev_planning_path (bucket `client-plannings`) | 12 | 12 |
| subcontractor_mission_photos.storage_path | 0 | 0 |
| client_messages.attachment_path | 1 | 1 |
| client_message_attachments.storage_path | 0 | 0 |
| worksite_sheets.photos (JSON array de chaînes) | 19 lignes / 171 chemins | 171 objets distincts, tous retrouvés dans chantier-photos |

Contrôle complémentaire exécuté en lecture seule le 1er janvier 2027 : les 12 chemins `clients.ceev_planning_path` correspondent tous à des objets du bucket `client-plannings` (12/12). Les 171 chemins du tableau JSON correspondent à 171 objets `chantier-photos`. En revanche, une référence de `intervention_photos` ne retrouve aucun objet : ligne `68c98800-f0a2-41ea-bee8-7d25c840cf9f`, chemin `interventions/1794986575889-4ppa8a.jpg`. C'est une référence cassée à investiguer, pas une autorisation de supprimer quoi que ce soit. Les 1 022 chemins `intervention_photos` ont 1 021 correspondances exactes ; les rapports historiques peuvent réutiliser les mêmes PDF. Les objets non rapprochés par ces colonnes ne sont pas déclarés orphelins.

Références de sauvegarde : `pp_backup_runs.file_path` = 13 lignes / 11 chemins distincts ; 2 chemins (semaines S51 et S52) correspondent encore à un objet du bucket `pp-backups`, les 9 chemins plus anciens ne sont plus présents. `pp_full_backup_runs.folder` = 44 exécutions `success` ; 22 dossiers ont encore des objets dans `pp-backups` (du 23 novembre 2026 au 1er janvier 2027) et 22 dossiers plus anciens n'en ont plus. Cela paraît cohérent avec une rétention, mais sa règle exacte reste à confirmer. Les dossiers correspondent à des sauvegardes complètes structurées : ne pas les traiter comme des objets isolés orphelins. L'inventaire des champs JSON, emails, journaux et métadonnées reste à terminer.



## Paramètres des buckets et dépendances applicatives

### Paramètres des buckets vérifiés

Tous les buckets de production et du projet secondaire sont privés. Les limites de taille et types MIME ne sont toutefois pas identiques :

| Bucket | Production | Projet secondaire |
|---|---|---|
| `ap-orders` | PDF, 5 Mio max | aucune limite/MIME configuré |
| `client-plannings` | PDF, 15 Mio max | aucune limite/MIME configuré |
| `client-premium` | 25 Mio max | aucune limite/MIME configuré |
| `pp-backups` | 200 Mio max | absent |
| `chantier-photos` | pas de limite définie | pas de limite définie |
| `intervention-reports` | pas de limite définie | pas de limite définie |

Le projet secondaire contient aussi les buckets vides `cha`, `chan`, `clien` et `in`, probablement créés par erreur ; ils ne sont pas inclus dans le périmètre de copie. Ne pas les supprimer pendant ce chantier. Les limites de la production doivent être conservées à l'identique si les buckets sont recréés ailleurs.


### Politiques d'accès Storage

Les tables `storage.objects` et `storage.buckets` ont RLS activé sur les deux projets.

- **Production :** neuf policies sur `storage.objects`. Elles accordent des accès authentifiés spécifiques : lecture et upload des photos chantier, lecture des PDF de rapports, accès Premium réservé aux éditeurs, gestion des sauvegardes CA réservée aux administrateurs et lecture SST ciblée pour les prestataires assignés.
- **Projet secondaire :** aucune policy `storage.objects` n'est définie, bien que RLS soit activé. Les accès authentifiés via l'API Storage ne doivent pas être considérés comme équivalents à ceux de production. La clé service_role utilisée par le script de migration contourne RLS, mais cela ne valide pas le fonctionnement de l'application avec les comptes utilisateurs.

Toute solution de stockage de remplacement devra reproduire les autorisations par rôle et par objet, et non simplement rendre les fichiers privés. Les URL signées devront être émises après vérification des mêmes droits côté serveur. Les neuf policies de production sont une référence fonctionnelle à préserver lors de la future refonte.

### Consommateurs Storage repérés dans le code applicatif

Le dépôt `main` contient des accès Storage directs depuis le client et depuis les fonctions serveur. Une simple copie vers o2switch ne bascule donc pas l'application. Les principaux points d'entrée identifiés :

- Photos et pièces jointes : `src/lib/storage.ts`, `src/lib/worksite.ts`, `src/lib/interventions.ts`, `src/lib/subcontractors.ts`.
- Compte-rendus PDF et liens signés : `src/lib/report-history.ts`, `src/lib/ap-order-send.functions.ts`.
- Espace client / documents et plannings Premium : `src/lib/client-portal.functions.ts`, `src/lib/client-premium.ts`, `src/lib/share.functions.ts`, `src/components/ClientCalendarPanel.tsx`, `src/components/share/PremiumHome.tsx`, `src/components/share/ShareMessages.tsx`, `src/components/share/PremiumPhotos.tsx`.
- Albums et liens de partage : `src/lib/album-share.functions.ts`, `src/lib/share.functions.ts`.
- Sauvegardes CA et sauvegardes complètes : `src/lib/pp-ca-backup.server.ts`, `src/lib/pp-ca-backup.functions.ts`, `src/lib/pp-full-backup.server.ts`.

Ces usages comprennent upload direct, upload par URL signée, téléchargement par URL signée, suppression d'objets, listing et purge de sauvegardes. Ils doivent tous être couverts par une couche de stockage privée compatible (autorisations serveur, URLs temporaires, upload streaming, suppression, quotas, sauvegardes) avant une bascule. Les URLs signées existantes et leurs durées de validité ne sont pas transférables comme telles : elles devront être régénérées depuis le nouveau fournisseur. Les sauvegardes applicatives `pp-backups` doivent être migrées en préservant leur arborescence et leur mécanisme de rétention.

**Conclusion de sécurité :** aucune bascule de l'application ni suppression des objets Supabase ne peut être autorisée à ce stade. Le transfert physique des fichiers est une phase de sauvegarde/copie, pas encore une migration fonctionnelle de l'application.

### Contrôle complémentaire des gardes d'authentification

Le mécanisme applicatif actuel repose sur `requireSupabaseAuth` (middleware TanStack Start) : il exige un bearer token, valide ses claims avec Supabase et fournit `userId` ainsi qu'un client Supabase authentifié. Les fonctions de stockage de remplacement doivent conserver ce contexte ou une vérification par jeton public strictement limitée à une ressource.

Une vérification du fichier `src/lib/client-portal.functions.ts` sur `main` a relevé plusieurs fonctions serveur utilisant le client admin/service_role sans middleware `requireSupabaseAuth` visible : `createCeevPlanningUpload`, `finalizeCeevPlanningUpload`, `uploadCeevPlanning` et `deleteCeevPlanning`. `createOrUpdateClient` présente aussi cette absence, hors stockage direct. `getCeevPlanningUrl` est une fonction de partage par jeton et doit être auditée comme flux public à jeton ; `getCeevPlanningUrlByClientId` utilise le middleware d'authentification.

Ce constat ne prouve pas à lui seul une exploitation ni ne permet de déduire les protections UI. Il impose toutefois un contrôle serveur explicite des rôles et de la propriété du client avant d'exposer le nouveau stockage : un appel direct à une server function ne doit jamais pouvoir uploader, remplacer, lire ou supprimer un fichier en se contentant de fournir un `clientId`. Les fonctions publiques par jeton doivent vérifier la validité, la révocation, la suspension du compte client et la ressource exacte avant de délivrer un accès temporaire. Aucune correction de ces fonctions n'a été appliquée sur `main` ni sur la branche de migration.

## Projet secondaire `pp-secours` — audit distinct

Projet `twvtczjoepbufltsqzzm`, vérifié en lecture seule le 1er janvier 2027. Cinq buckets contiennent des objets, pour **1 574 objets et 1 142 834 825 octets** (environ 1,064 Gio) :

| Bucket | Objets | Octets |
|---|---:|---:|
| chantier-photos | 1 468 | 731 667 044 |
| intervention-reports | 40 | 324 554 428 |
| client-premium | 42 | 51 530 695 |
| ap-orders | 8 | 29 225 048 |
| client-plannings | 16 | 5 857 610 |
| **Total** | **1 574** | **1 142 834 825** |

Le bucket `pp-backups` n'existe pas dans ce projet. Cinq autres buckets sont présents mais vides (`cha`, `chan`, `clien`, `in`, `chat-attachments`). Tous les buckets observés sont privés. La table `storage.objects` a RLS activé mais aucune policy n'est définie dans ce projet ; son mode d'accès n'est donc pas celui de la production et il ne faut pas présumer que les accès clients/authentifiés sont équivalents.

Le schéma métier possède les principales colonnes de chemins identifiées en production. L'audit exact retrouve les mêmes références et le même incident de photo cassée : 1 021/1 022 chemins `intervention_photos` présents, 171/171 chemins JSON de `worksite_sheets.photos`, 12/12 calendriers clients dans `client-plannings`, 40/40 documents Premium, 8/8 PDF de commandes et tous les rapports référencés retrouvés. Une référence `intervention_photos` est également cassée dans ce projet. Aucun objet ne doit être supprimé sur la base de cet audit.

**Consigne de migration :** traiter ce projet comme une source indépendante. Ne jamais copier ses objets dans `objects/<bucket>/` à côté de la production sans namespace : les noms de buckets et chemins se recouvrent. Avant sa copie, l'utilitaire devra isoler les destinations et les manifestes par identifiant de projet, et sa clé service_role devra rester dans un fichier de configuration distinct, permissions 600. Ne pas réutiliser la configuration de production pour ce projet.

## Audit du code applicatif

Les accès Storage ne sont pas centralisés. Le code comporte notamment :
- uploads navigateur directs vers `chantier-photos` et `client-premium` ;
- URLs signées d'une heure, sept jours ou un an selon le cas ;
- uploads signés pour les calendriers et pièces jointes client ;
- accès serveur avec service role ;
- téléchargements déclenchés par albums et jetons de partage ;
- sauvegarde complète écrite dans `pp-backups`.

Fichiers/appels identifiés à adapter : `src/lib/storage.ts`, `admin.functions.ts`, `client-premium.ts`, `worksite.ts`, `interventions.ts`, `subcontractors.ts`, `report-history.ts`, `client-portal.functions.ts`, `share.functions.ts`, `album-share.functions.ts`, `ap-order-send.functions.ts`, `ai.functions.ts`, `messages.ts`, `premium-planning-import.server.ts`, `pp-full-backup.server.ts`, `pp-ca-backup.server.ts`, `pp-ca-backup.functions.ts`, ainsi que les composants `ClientCalendarPanel.tsx`, `PremiumHome.tsx`, `ShareMessages.tsx` et `PremiumPhotos.tsx`.

Le middleware `requireSupabaseAuth` vérifie le bearer token Supabase et fournit l'utilisateur authentifié. Les fonctions de partage public par jeton utilisent le service role et valident le jeton côté serveur. Une nouvelle API de fichiers devra intégrer explicitement ces deux modes d'accès ; elle ne doit pas faire confiance à un chemin ou un identifiant client fourni par le navigateur.

## Contrat cible du stockage privé applicatif

Cette section fixe les exigences à respecter avant toute modification des consommateurs existants. Elle ne constitue pas encore une implémentation.

### Couche serveur et emplacement

- Le stockage local est exclusivement accessible au processus Node de Pilot Pro, sous `~/pp-private-storage/objects`, hors webroot et sans route statique, symlink public ou exposition de répertoire.
- Les chemins logiques Supabase déjà enregistrés dans les tables métier restent les identifiants de fichiers. Le bucket est un segment de namespace ; aucun chemin fourni par le navigateur ne peut être concaténé sans validation stricte.
- La couche serveur doit rejeter les chemins absolus, `..`, séparateurs inattendus, caractères NUL, liens symboliques et toute résolution qui sortirait du répertoire racine.
- Écriture dans `staging`, contrôle taille/MIME, SHA-256, puis renommage atomique ; suppression contrôlée et journalisée. Les sauvegardes utilisent aussi ce mécanisme, sans purge tant qu'une restauration récente n'a pas été vérifiée.
- Téléchargement en streaming depuis le serveur, sans encodage Base64 pour les gros fichiers. Les réponses fixent un type MIME validé, un nom de téléchargement contrôlé, `X-Content-Type-Options: nosniff` et une politique de cache privée.

### Autorisation

- Pour les utilisateurs connectés : valider le bearer Supabase côté serveur avec le mécanisme existant, puis vérifier rôle, propriété du client, affectation SST et relation exacte à l'intervention/document demandé. La seule connaissance d'un UUID ou d'un chemin n'est jamais une autorisation.
- Pour les portails clients et albums partagés : vérifier le jeton, sa révocation, son expiration, le statut suspendu du compte et le périmètre client/album avant de délivrer un accès temporaire.
- Les URLs signées d'un an actuellement envoyées par email nécessitent une stratégie de compatibilité explicite : jeton aléatoire limité à un document, révocable et stocké sous forme hachée côté DB, ou pièces jointes mail. Ne pas les remplacer par une URL courte d'une heure sans traiter les anciens emails.
- Les fonctions admin/service_role doivent rester strictement côté serveur. Les fonctions qui utilisent aujourd'hui le client admin sans garde d'authentification doivent être corrigées ou leur caractère public par jeton justifié avant migration.

### Cohérence métier et compatibilité

- Conserver les chemins existants dans les tables métier pendant la phase de transition ; les appels de lecture peuvent avoir un fallback Supabase tant que la copie locale correspondante n'est pas certifiée.
- Pour un upload : créer une cible temporaire, recevoir le fichier, contrôler son contenu, déplacer atomiquement, puis enregistrer/mettre à jour la référence DB. Si l'écriture DB échoue, nettoyer le nouvel objet sans supprimer l'ancien.
- Pour un remplacement : ne pas effacer l'ancien objet avant que le nouveau soit vérifié et que la nouvelle référence soit persistée.
- Pour un delete : vérifier d'abord les références partagées (historique, album, email, export, backup) ; une suppression logique ou mise en quarantaine doit précéder la purge définitive.
- Conserver les limites métier actuelles : PDF 5 Mio pour `ap-orders`, PDF 15 Mio pour `client-plannings`, 25 Mio pour `client-premium`, 200 Mio pour `pp-backups`. Ajouter des limites explicites aux buckets actuellement sans limite après vérification des tailles réelles, sans rejeter les fichiers existants.

### Matrice d'acceptation obligatoire

| Domaine | Cas à valider avant bascule |
|---|---|
| Utilisateurs | admin, éditeur Premium, utilisateur standard, prestataire SST affecté et non affecté |
| Portail client | jeton valide, révoqué, expiré, client suspendu, tentative d'accès à un autre client |
| Photos | upload mobile, compression, affichage, album partagé, inclusion/exclusion d'une photo du compte-rendu |
| Documents | PDF de rapport, commande AP, planning CEEV, document Premium, nom de fichier et type MIME |
| Emails | lien historique d'un an, nouveau lien, expiration, révocation, pièce jointe si nécessaire |
| Sauvegardes | backup CA, backup complet quotidien, rétention, téléchargement admin, restauration testée |
| Résilience | coupure pendant upload, erreur DB après upload, disque insuffisant, fichier absent, hash incohérent, retour arrière |
| Sécurité | traversal, symlink, UUID d'un autre client, token révoqué, URL partagée après suspension, tentative de listing global |

Aucune bascule ne doit être déclarée réussie tant que tous les consommateurs identifiés ont été adaptés, que cette matrice a été exécutée avec des comptes représentatifs et que le rollback a été testé.

## Outil de copie préparé

Fichiers de l'outil de copie conservés sur la branche d'implémentation isolée `feat/o2switch-private-storage` :
- `scripts/storage-migration/migrate-storage.mjs`
- `scripts/storage-migration/README.md`
- `scripts/storage-migration/VALIDATION.md`
- `scripts/storage-migration/INTEGRITY.md`
- `scripts/storage-migration/run-on-o2switch.sh` et `BOOTSTRAP.md` (lancement en une commande, saisie masquée de la clé si nécessaire)
- `scripts/storage-migration/SAFETY.md` et `scripts/storage-migration/BOOTSTRAP-CHECK.md`
- `scripts/storage-migration/audit-references.sql` (requêtes en lecture seule)
- `.github/workflows/storage-migration-validation.yml`

Le script utilise uniquement les API Storage Supabase et les modules natifs Node. Par défaut, il inventorie. Avec `--copy`, il copie tous les buckets connus dans `~/pp-private-storage/objects/<bucket>/<chemin>`, vérifie la taille et SHA-256, journalise chaque objet dans un manifeste JSONL, et met en quarantaine une éventuelle cible locale différente. La version actuelle reprend les manifests précédents en recalculant le SHA-256 local et en vérifiant `updated_at` ; `--max-new=N` borne le nombre de nouveaux transferts par exécution. Il ne supprime ni ne modifie les sources Supabase.

Configuration attendue sur le serveur : `~/.config/pp-storage-migration.env`, mode 600, contenant `SUPABASE_URL` et `SUPABASE_SERVICE_ROLE_KEY`. La clé service role ne doit jamais être committée ou envoyée dans le chat.

Bootstrap unique prévu pour le Terminal cPanel :

```bash
curl --fail --location --silent --show-error \\
  https://raw.githubusercontent.com/af20091991/crjardin/feat/o2switch-private-storage/scripts/storage-migration/run-on-o2switch.sh \\
  -o "$HOME/pp-storage-migration-bootstrap.sh" && bash "$HOME/pp-storage-migration-bootstrap.sh"
```

Il réutilise une configuration production déjà conforme ou demande la clé service_role une seule fois en saisie masquée, puis réalise l'inventaire et un seul lot de copie plafonné à 200 nouveaux objets par défaut (`PP_STORAGE_MAX_NEW` permet de changer cette limite). Relancer le bootstrap reprend les objets vérifiés sans les télécharger à nouveau. Il n'y a pas de déploiement, de mise à jour DB ou de suppression source.

Commande d'inventaire :
```bash
node scripts/storage-migration/migrate-storage.mjs
```

Commande de copie par lot après contrôle de l'inventaire :
```bash
node scripts/storage-migration/migrate-storage.mjs --copy --max-new=200
```
Relancer pour poursuivre ; les manifestes précédents servent à vérifier localement les fichiers déjà transférés.

L'outil a été exécuté sur o2switch le 1er janvier 2027. Après l'interruption de la première session, la reprise par lots bornés a progressé sans erreur signalée. Le dernier état communiqué par le Terminal contient 1 860 objets dans le manifeste cumulatif : 1 716 `copied` au total, 144 `already-identical` et zéro erreur ; les 1 660 lignes `resumed-verified` du dernier manifeste confirment les vérifications locales des objets déjà traités, sans nouveau téléchargement. Les 1 860 fichiers locaux sont rapportés par le cumul des manifestes, mais un nouveau comptage indépendant du répertoire reste souhaitable après la fin de la copie. Il reste 5 196 objets sur les 7 056 inventoriés en production. La cause de l'interruption initiale n'est pas établie.

## Extension de l'outil : source secondaire isolée

Le script prend maintenant en charge `--project=production` (défaut) et `--project=pp-secours`. Le mode secondaire possède un fichier de configuration distinct (`~/.config/pp-storage-migration-secondary.env`), une vérification stricte du hostname Supabase attendu, une destination `objects/pp-secours/<bucket>/<chemin>` et des manifestes préfixés `storage-migration-pp-secours-`. L'index de reprise est filtré sur le préfixe du projet : aucune ligne de manifeste production ne peut valider un objet secondaire, et inversement.

Le mode production conserve exactement sa destination historique `objects/<bucket>/<chemin>`, ses manifestes `storage-migration-<date>.jsonl` et sa configuration `~/.config/pp-storage-migration.env`. Le projet secondaire couvre uniquement les six buckets configurés en production sauf `pp-backups` (absent du secondaire) ; le bucket `chat-attachments` peut être vide. Les quatre buckets vides `cha`, `chan`, `clien` et `in` ne sont pas inclus.

Configuration secondaire à saisir dans le Terminal (clé gardée localement, jamais dans Git ou le chat) :

```bash
umask 077
mkdir -p "$HOME/.config"
cat > "$HOME/.config/pp-storage-migration-secondary.env" <<'EOF'
SUPABASE_URL=https://twvtczjoepbufltsqzzm.supabase.co
SUPABASE_SERVICE_ROLE_KEY=COLLER_ICI_LA_CLE_SERVICE_ROLE_DU_PROJET_SECONDAIRE
EOF
chmod 600 "$HOME/.config/pp-storage-migration-secondary.env"
```

Contrôle sans copie : `node scripts/storage-migration/migrate-storage.mjs --project=pp-secours`.

Copie secondaire par lot : `node scripts/storage-migration/migrate-storage.mjs --project=pp-secours --copy --max-new=200`.

Le script refuse toute exécution si l'hôte contenu dans la configuration ne correspond pas au projet sélectionné. Ne pas exporter une variable `PP_STORAGE_MIGRATION_ENV` pointant sur la configuration production lors d'une exécution secondaire.

## Sauvegardes

Le script historique `scripts/o2switch/backup.php` copie mensuellement des objets Storage mais exclut explicitement `pp-backups`. Il applique aussi une rétention de sauvegardes par type. Le script `scripts/backup/pp-backup.sh` effectue des dumps Postgres, mais la documentation demande pg_dump 15+ ; la version observée sur l'hôte est 9.6.22 et ne doit pas être utilisée pour une sauvegarde Supabase moderne avant mise à niveau/validation.

Les sauvegardes quotidiennes complètes existent dans `pp-backups` et doivent être conservées au moins sept jours. Toute modification de rétention doit préserver une restauration testée. Les 5 482 objets de ce bucket ne sont pas des orphelins.

## Étapes restant à réaliser

1. Télécharger la version reprenable actuelle dans le stockage privé o2switch et confirmer `node --check` sur Node 24.
2. Poursuivre la copie production par lots bornés de 200 objets (2 460 / 7 056 objets inventoriés au dernier relevé confirmé), puis rapprocher manifestes, inventaire source, tailles et SHA-256.
3. Investiguer la référence photo cassée, sans effacer les métadonnées ni les objets.
4. Compléter l'inventaire des références indirectes restantes : fonctions RPC, messages, albums, exports, emails et structures de sauvegarde.
5. Développer un service serveur privé : upload, lecture/stream, URL temporaire ou jeton révocable, suppression contrôlée, quotas et journalisation.
6. Adapter chaque consommateur et producteur de fichiers, avec compatibilité de lecture Supabase pendant la transition.
7. Tests automatiques et fonctionnels couvrant les rôles, clients, liens de partage, SST, Premium, emails, rapports, PDF, photos et sauvegardes.
8. Déployer d'abord en mode compatibilité contrôlée, observer, puis basculer les écritures et lectures.
9. Vérifier la restauration depuis o2switch et le rollback.
10. Seulement après validation formelle, établir une politique de conservation/suppression des sources Supabase.

## État actuel vérifié

- Stockage privé o2switch préparé : **oui**.
- Audit Storage/RLS et références : **étendu** ; 171 chemins JSON de fiches chantier ont été rapprochés avec succès de 171 objets `chantier-photos`.
- Le diff de la branche isolée ajoute les outils de migration, la documentation, le provider serveur prototype et ses tests ; aucun consommateur Storage existant n'est encore basculé et aucun workflow de déploiement de production n'est modifié.
- Utilitaire de copie et bootstrap en une commande créés sur branche isolée : **oui**.
- Prise en charge du projet secondaire `pp-secours` avec configuration, namespace de destination et manifestes de reprise séparés : **oui** ; contrôle du hostname et tests CI anti-mélange des projets : **réussis** (run 53107317499, commit `85fb0fd272ad17b1130b25cfed0c8cdafeb17f20`).
- Contrôles automatisés antérieurs : **réussis** (run 53088972086). Validation complète de l'outil et des garde-fous d'isolation secondaire : **réussie** (run 53107317499, commit `85fb0fd272ad17b1130b25cfed0c8cdafeb17f20`), incluant `node --check`, `bash -n`, `--help`, rejet d'un projet inconnu, rejet de `pp-backups` en mode secondaire et refus d'une URL de projet incorrecte.
- GitHub Actions du commit contenant les modifications du script (`21a5d3451cf4d33d1b8d4a5407a0e434a36ed4c0`, run 53105343922) : **réussi** ; validation `node --check`, `bash -n` et test `--help` exécutés sous Node 24. Les commits documentaires ultérieurs ne modifient pas le code testé.
- Exécution sur l'hôte o2switch : **en cours, reprise validée** ; dernier manifeste cumulatif à 2 460 objets inventoriés, dont 2 260 déjà présents et vérifiés et 200 nouvellement copiés, sans erreur signalée. Le manifeste de reprise comporte 2 260 objets vérifiés/repris et 200 nouvelles copies dans le dernier lot confirmé.
- Copie physique complète des 7 056 objets : **non** ; 4 596 objets restaient à traiter au dernier état confirmé ; le processus en arrière-plan PID 1988289 a été lancé ensuite, mais son résultat final n'est pas accessible depuis cette session.
- Contrôle `node --check` et aide sur Node 24 de la version reprenable sur o2switch : **réussis**.
- Service privé intégré à l'application : **non**.
- Références DB migrées : **non**.
- Déploiement production : **non**.
- Suppression d'objets Supabase : **aucune**.


## Mise à jour du transfert — 1er janvier 2027, 07:45 UTC

Le dernier lot de production a terminé avec 2 460 objets inventoriés sur 7 056 (34,86 %), 2 260 objets déjà présents et vérifiés, 200 nouveaux objets copiés, zéro erreur signalée. Le total de 1 200 106 857 octets correspond à l'inventaire parcouru jusqu'à ce point, pas au volume total final.

Un processus de reprise autonome a ensuite été lancé sur o2switch (PID 1988289), avec 26 lots maximum de 200 nouveaux objets, journal dans `/home/foan8002/pp-private-storage/logs/migration-production-reprise.log`. Son lancement est confirmé, mais son achèvement doit être vérifié dans le journal. Ne pas considérer les 26 lots comme terminés sans preuve.


## Mise à jour du provider applicatif — 1er janvier 2027

Un premier module serveur privé a été ajouté sur la branche isolée : `src/lib/private-storage.server.ts`. Il contrôle les chemins, les symlinks, la racine hors webroot, les extensions/MIME déclarés et les limites de taille ; il écrit sans écrasement atomique, et expose stat, lecture en flux et suppression internes. Les tests couvrent également les liens symboliques et le refus du webroot.

Les runs GitHub Actions 53109829411 et 53109893734 ont réussi. Le run 53111087373 a échoué sur un problème de placement du test ; ce défaut a été corrigé et le run 53111105578 a réussi. Le durcissement suivant du provider (vérification de la racine réelle et des composants parents lors de la lecture) a réussi dans le run 53111969769.

Ce module ne remplace encore aucun appel Storage existant. Le passage applicatif reste bloqué tant que le contrat de jetons d'accès révocables, les contrôles d'autorisation par rôle/client, les liens d'emails longue durée et les consommateurs directs côté navigateur ne sont pas intégrés et testés. Aucun déploiement ni changement de données n'a été effectué.


## Revue de sécurité complémentaire — 1er janvier 2027

La revue du provider a détecté puis corrigé trois points : double contrôle inutile dans `statPrivateObject`, absence de contrôle des parents symlinkés dans `openPrivateObject`, et absence de contrôle de la racine réelle contre un webroot atteint via résolution de chemin. Le run CI 53111969769 a validé cette dernière correction : installation des dépendances, tests unitaires du provider, syntaxe de l'outil, aide CLI et garde-fous d'isolation sont tous réussis.


## Dernier contrôle CI — 1er janvier 2027

Le run GitHub Actions **53111969769** est terminé avec succès sur le commit `edbefb3556d45b332c1e4cfa69c0c3af0f34b78c`. Toutes les étapes sont vertes : installation, tests unitaires du provider, syntaxe Node/Bash, aide CLI et contrôles d'isolation des projets. Les mises à jour documentaires qui suivent ne changent pas le code testé.


## Revue de sécurité du chemin d'écriture — 1er janvier 2027

La revue a détecté un risque de suivi de lien symbolique pendant la création des répertoires : une création récursive pouvait toucher une cible externe avant le contrôle ultérieur. Le provider a été corrigé pour créer et vérifier chaque composant séparément et refuser les symlinks dans les ancêtres existants de la racine configurée. Les tests de non-effet extérieur et de racine symlinkée sont désormais inclus.

Le run CI **53116829107**, sur le commit `05878ccc2ab568ff6bbf27a20d3c9724331cfa32`, est réussi : tests du provider, syntaxe de l'outil, aide CLI et contrôles d'isolation sont tous verts. Ce résultat valide uniquement le prototype serveur et l'utilitaire ; il ne valide ni le transfert complet sur o2switch ni une bascule de l'application.


## Validation complète de la branche — 1er janvier 2027

Le workflow de validation inclut maintenant une compilation de types applicative avec `bunx tsc --noEmit`, en excluant les tests Bun du projet TypeScript applicatif (ils sont exécutés séparément). Le run **53117218536** sur le commit `46714389d04fe6ff104bd381443464d1be2df594` a réussi intégralement : tests provider, validation TypeScript, syntaxe Node/Bash, aide CLI et garde-fous d'isolation. Cette validation ne couvre toujours pas le déploiement o2switch ni l'intégration des consommateurs Storage.


## Runtime configuration and progressive cutover

The private filesystem provider reads the following Passenger environment variable:

```bash
PP_PRIVATE_STORAGE_ROOT=/home/foan8002/pp-private-storage/objects
PP_PRIVATE_STORAGE_WRITES_ENABLED=false
APP_BASE_URL=https://pp.delagraineaujardin.com
```

`APP_BASE_URL` is used to turn bearer-capability URLs into absolute links for supplier/client emails. If omitted, the application currently falls back to the production PP hostname. Existing server-side Supabase variables remain required for authentication, metadata and the temporary fallback path; the service-role secret must never be exposed to browser code or pasted into chat.

Before any private write can activate, the Supabase migration `20270101140000_private_file_access_tokens.sql` must be applied and `PP_PRIVATE_STORAGE_WRITES_ENABLED=true` must be set explicitly. Keep this switch `false` until the full 7,056-object transfer has passed SHA-256 verification and the live read/permission smoke tests are complete. Upload bridges deliberately return to Supabase while the switch is false or either the private root or token registry is unavailable. The root must remain mode 700, the object directory outside `public_html`, and the Passenger process must run as the owner of the private directory.

The feature branch now includes dual-read/dual-write integration for the major photo, document, planning, report, client-share, supplier-email and backup flows. Private reads verify the owning database record or live share capability; Premium links recheck Premium activation on every download. Deletes revoke outstanding private capabilities before removing private objects. Legacy Supabase paths remain available as a fallback until the complete transfer and production observation period are verified.

This configuration has **not** yet been installed in the live Passenger environment, and the token-table migration has **not** been applied to production. No deployment, merge or source-object deletion has been performed.

## Secondary Supabase project (`pp-secours`)

The organization quota is aggregated, so copying only the production project does not remove all storage pressure. The secondary project was inventoried separately at **1,574 objects / 1,142,834,825 bytes** across its five non-empty buckets; it also contains five empty legacy buckets, which must be preserved. It has no `pp-backups` bucket in the audited inventory.

Its objects must be copied into the isolated archive namespace `/home/foan8002/pp-private-storage/objects/pp-secours/<bucket>/<key>`, using a separate source configuration and manifest. The migration utility enforces the secondary project hostname and never mixes its manifest with production.

After the production batches finish and no production migration process is running, configure `$HOME/.config/pp-storage-migration-secondary.env` with that project's `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` (file mode 600), then run bounded resumable batches with:

```bash
PP_STORAGE_MIGRATION_ENV="$HOME/.config/pp-storage-migration-secondary.env" \
  "$HOME/nodevenv/pp/24/bin/node" \
  "$HOME/pp-private-storage/tools/migrate-storage.mjs" \
  --project=pp-secours --copy --max-new=200
```

Repeat until the source inventory and SHA-256 manifest show all 1,574 objects verified with zero errors. Do not delete the secondary Supabase objects or its empty buckets as part of this migration.


## Revue applicative complémentaire — 2 janvier 2027

La revue des consommateurs a identifié et corrigé plusieurs dépendances inutiles à Supabase Storage avant un upload privé : les flux calendrier client, galerie Premium, documents Premium et pièces jointes ne créent plus de jeton d'upload Supabase avant d'essayer o2switch. Le repli Supabase reste disponible uniquement si le pont privé répond qu'il n'est pas activé ou qu'un format n'est pas pris en charge.

Le format des jetons de partage a été vérifié en lecture seule sur la base de production : les 275 clients ont des jetons de 32 caractères hexadécimaux. Les routes de dépôt partagé et de galerie acceptent désormais ce format. Les droits de lecture des pièces jointes de messages sont rattachés au propriétaire du client. Les suppressions de fiche chantier et d'intervention révoquent aussi les liens privés et nettoient les fichiers PDF associés.

La branche de livraison propre est `feat/o2switch-private-storage-clean`, basée sur le `main` courant sans commits divergents. PR brouillon #1020. Les contrôles provider ont réussi ; la génération des types de routes et le typecheck complet restent en cours de validation CI.

**Aucune action de production n'a été faite** : migration SQL non appliquée, variables Passenger non modifiées, aucun déploiement, aucun merge, aucune suppression Supabase. Le transfert physique des objets reste à terminer et à vérifier sur l'hébergement avant toute activation.


## Complément d'exploitation — 2 janvier 2027

Pour archiver aussi les 1 574 objets du projet secondaire sans les mélanger aux objets de production, utiliser le lanceur `scripts/storage-migration/run-secondary-on-o2switch.sh`. Il crée/reprend le fichier de configuration secondaire en mode 0600, demande la clé service_role sans l'afficher, vérifie l'hôte `twvtczjoepbufltsqzzm.supabase.co`, puis copie par lots de 200 vers `objects/pp-secours`. Les cinq buckets legacy vides ne sont ni copiés ni supprimés. Le script est reprenable et n'efface aucune source.

Le provider refuse maintenant les répertoires privés accessibles au groupe ou aux autres (mode 0700 requis) et les objets fichiers accessibles au groupe ou aux autres (mode 0600 requis). Les contrôles s'appliquent aux lectures, écritures, listes et suppressions.

**Rétention des liens historiques :** des URL signées Supabase déjà envoyées peuvent rester valides jusqu'à un an. Elles ciblent directement Supabase et ne peuvent pas être redirigées par l'application vers o2switch. Ne supprimer aucun objet source encore susceptible d'être visé par un lien historique. La date de fin de validité maximale doit être calculée à partir de la dernière émission de liens Supabase avant basculement ; à défaut de traçabilité suffisante, conserver les objets concernés pendant toute la durée maximale. La copie privée n'autorise donc pas une suppression immédiate du stockage Supabase.
