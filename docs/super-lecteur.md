# Rôle « super_lecteur » (Pilot Pro)

Compte en lecture seule qui voit tout ce que voit l'administrateur, sans rien pouvoir modifier.

## Phase 1 (cette PR) — base de données
- Valeur `super_lecteur` ajoutée à `app_role` (migration 20261208100000).
- Lecture de toutes les tables `public` avec RLS (migration 20261208100100).
- Écriture bloquée par des politiques RESTRICTIVE sur INSERT, UPDATE et DELETE.
- Les fonctions d'administration (`set_user_role`, `admin_delete_user`, `admin_list_user_emails`…)
  restent réservées à `admin`.

## Phase 2 (à venir, après validation)
- Front : `useRole()` reconnaît `super_lecteur` (affichage admin, `canEdit = false`).
- Journal `viewer_access_log` + fonction `log_viewer_access` appelée par l'interface.
- Résumé périodique des consultations (in-app).
- Bandeau « Mode lecture seule ».

## Points à valider
- Tables exposées : toutes les tables `public` avec RLS (y compris `user_roles`, `login_events`, `profiles`).
- Storage (photos, documents) : non traité dans cette PR.
- Attribution du rôle au compte de l'utilisatrice : à faire après application de la migration, sur accord explicite.
