-- Correctif : la fonction de sauvegarde complète (service_role) ne pouvait pas écrire
-- dans le journal public.pp_full_backup_runs (erreur "permission denied for table").
-- Les fichiers étaient bien écrits dans le bucket ; seule la trace en base échouait.
-- Migration idempotente : n'accorde que l'INSERT nécessaire au service_role.
GRANT INSERT ON TABLE public.pp_full_backup_runs TO service_role;
