# Procédure de secours de Pilot Pro (PP)

Statut : brouillon, à valider avant toute exécution. Aucune étape n'a été testée en situation réelle.

## 1. État actuel (vérifié le 31/12/2026)

- **Copie de la base** : chaque nuit à 03:00 (heure de Paris), le workflow « Copie nocturne vers la base de secours PP » copie la base de production vers le projet `pp-secours`. Il copie aussi les comptes d'authentification et les fichiers du Storage (sauf le bucket `pp-backups`). Les exécutions du 26 au 30/12 ont réussi.
- **Sauvegardes sur O2switch** : fichiers JSON dans `pp-backup`. Les tâches cron ne sont plus actives depuis le 27/12. Ces fichiers servent d'archive, pas de source de restauration automatique.
- **Application de secours** : existence confirmée sur cPanel, mais sa configuration et son build ne sont pas documentés. À vérifier avant toute bascule.

## 2. Procédure de bascule (à valider)

**Déclencheur** : PP est inaccessible et la cause n'est pas résolue en quelques minutes (confirmé par l'utilisateur).

1. **Confirmer la panne** : ouvrir pp.delagraineaujardin.com et la page de santé `/api/public/health`.
2. **Suspendre la copie nocturne** : dans GitHub, Settings > Secrets and variables > Actions > Variables, passer `BASCULE_ACTIVE` à `true`. Sans cette étape, la copie écraserait les saisies faites sur le secours.
3. **Basculer l'application** : faire pointer pp.delagraineaujardin.com vers l'application de secours sur cPanel (à confirmer, voir section 4).
4. **Vérifier** : connexion, lecture d'un client, saisie test sur le secours, puis suppression de cette saisie.
5. **Informer** les utilisateurs que les saisies se font sur le secours.

## 3. Retour à la normale

1. Rétablir la production et vérifier qu'elle répond.
2. Réconcilier les saisies faites sur le secours : validation manuelle des conflits.
3. Repasser `BASCULE_ACTIVE` à `false`. La copie nocturne reprend.

## 4. Points bloquants

- Configuration et build de l'application de secours (les variables `VITE_*` sont figées au build).
- Workflow de déploiement de l'application de secours : n'existe pas encore.
- Test complet de bascule jamais réalisé.
- Régénération des clés exposées : décision de l'utilisateur, non appliquée.

## 5. Contrôles effectués le 31/12/2026 (lecture seule)

- Dernière copie nocturne réussie : 30/12/2026 à 09h52 (heure de Paris).
- Volumes après copie (production / secours) : clients 275/275, interventions 39/39, pilot_ca_entries 2276/2276, dev_time_log 415/413, client_premium 14/14, client_messages 27/27, comptes 6/6.
- Storage : 0 fichier à copier, 0 échec.
- Sauvegarde hebdomadaire du 27/12 sur O2switch : 156 fichiers, JSON valides, aucun écart de volume avec la production sur les tables contrôlées.
