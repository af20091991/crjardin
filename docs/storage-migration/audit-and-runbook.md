# Pilot Pro — préparation de migration du stockage

> État préparatoire uniquement. Ce document ne constitue pas une autorisation de bascule ni de suppression dans Supabase.

## Objectif

Déplacer les fichiers lourds de Pilot Pro vers un stockage privé sur o2switch, tout en conservant Supabase pour les données métier, les relations, les chemins logiques et les métadonnées.

## Principes non négociables

1. Aucun objet Supabase n'est supprimé avant copie vérifiée, mise à jour des références et test de lecture par l'application.
2. Aucun fichier client ne doit être publié sous le webroot.
3. Les contrôles d'accès actuels (rôles, affectations, partages, expiration) doivent être conservés.
4. La migration est incrémentale, idempotente, journalisée et reprenable.
5. Le déploiement est séparé de la migration des données. Pas de push/merge sur `main` ni de déploiement automatique dans le cadre de la préparation.
6. Chaque fichier est contrôlé par taille et SHA-256. Les erreurs sont isolées et rejouables.
7. Le retour arrière doit rester possible tant que la bascule n'a pas été validée.

## Inventaire production observé

Inventaire SQL en lecture seule du projet de production `wdygsbmivqxvgkgpbrqc` :

| Bucket | Objets | Octets |
|---|---:|---:|
| chantier-photos | 1 468 | 731 667 044 |
| pp-backups | 5 482 | 325 934 174 |
| intervention-reports | 40 | 324 554 428 |
| client-premium | 42 | 51 530 695 |
| ap-orders | 8 | 29 225 048 |
| client-plannings | 16 | 5 857 610 |
| **Total** | **7 056** | **1 468 768 999** |

Les objets non rapprochés aux références DB actuellement inspectées ne sont pas déclarés orphelins et ne doivent pas être supprimés. Les chemins contenus dans les messages, pièces jointes, historiques, JSON, sauvegardes et partages nécessitent un inventaire exhaustif.

## Références identifiées à examiner/adapter

- `intervention_photos.storage_path`
- `client_premium_documents.storage_path`
- `interventions.pdf_storage_path` et `sent_pdf_storage_path`
- `intervention_report_history.pdf_storage_path`
- `ap_order_sends.pdf_path`
- `clients.ceev_planning_path`
- `worksite_sheets.photos`
- `subcontractor_mission_photos.storage_path`
- `client_messages.attachment_path`
- `client_message_attachments.storage_path`
- `pp_backup_runs.file_path`
- `pp_full_backup_runs.folder`

Cette liste est une première cartographie, pas une preuve d'exhaustivité.

## Architecture cible proposée

- Répertoire privé dédié, en dehors de `public_html` et de tout document root.
- Service d'accès via le serveur Pilot Pro : authentification de la session, vérification des droits métier, streaming du fichier ou URL temporaire à durée courte.
- Identifiant/chemin logique stable conservé en base ; métadonnées de stockage séparées (backend, clé, taille, MIME, SHA-256, état).
- Journal de migration contenant bucket/source/key, cible, taille, empreinte, état, dates et erreurs.
- Compatibilité transitoire : lecture depuis l'ancien Storage tant que l'objet n'est pas migré et validé.
- Écriture double temporaire uniquement si nécessaire et après tests, avec une seule source de vérité clairement définie.

## Procédure de migration prévue

1. Diagnostic hôte : compte effectif, quotas disque/inodes, Node/PHP, Passenger, chemin réel de l'application, webroot, permissions, sauvegardes existantes.
2. Préparation du stockage privé et d'un endpoint minimal avec tests d'accès négatifs/positifs.
3. Inventaire exhaustif des objets et références, y compris les références indirectes et les politiques RLS.
4. Génération d'un manifeste immuable par objet.
5. Copie par lots avec reprise ; ne jamais écraser une cible différente sans comparaison.
6. Vérification taille + SHA-256 source/cible ; marquer un objet migré uniquement après vérification.
7. Tests des usages réels : galerie chantier, rapports, documents Premium, pièces jointes, planning, commandes, sous-traitants, partages et téléchargements.
8. Bascule progressive des lectures puis des écritures, avec métriques et rollback.
9. Période de rétention et contrôle des accès ; suppression de l'ancien Storage uniquement après décision distincte et validation exhaustive.

## Sauvegardes

Le dépôt contient `scripts/o2switch/backup.php`, `scripts/backup/pp-backup.sh` et une crontab d'exemple. Ils doivent être audités et testés avant réutilisation. La sauvegarde quotidienne des données et la conservation d'au moins sept jours restent requises. Le bucket `pp-backups` contient des objets structurés : ses 5 482 objets ne sont pas considérés comme des fichiers isolés sans référence.

Le workflow `.github/workflows/backup-secours-nuit.yml` exclut explicitement `pp-backups` lors de la copie du Storage vers le projet de secours ; il faut donc vérifier la stratégie de restauration séparément.

## Blocages et prérequis encore nécessaires

- Le Terminal cPanel et SSH sont confirmés activés par le propriétaire, mais aucun canal d'exécution SSH/SFTP n'est exposé à l'assistant dans la session actuelle.
- Le diagnostic en lecture seule de l'hôte doit être exécuté dans le Terminal cPanel et son résultat transmis pour connaître les quotas, chemins, versions et permissions réels.
- Aucun secret d'accès ne doit être transmis dans le chat. Les secrets doivent être saisis directement dans l'environnement d'exécution sécurisé.
- Le transfert réel des 1,47 Go ne peut pas commencer avant validation de l'espace disque disponible et du mécanisme de transfert sécurisé.

## État

- Audit initial GitHub/Supabase : réalisé partiellement en lecture seule.
- Modifications de production : aucune.
- Objets supprimés : aucun.
- Installation sur o2switch : non réalisée.
- Migration des objets : non commencée.
- Bascule : non réalisée.
