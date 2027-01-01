-- E-Jumpy — retour arrière de supabase/migrations/20270101100000_ejumpy_socle.sql
-- NE PAS EXÉCUTER sans accord explicite. Supprime les tables E-Jumpy et leurs données.
-- Procédure recommandée avant exécution : sauvegarde des trois tables (export CSV), puis :

DROP TABLE IF EXISTS public.ejumpy_observations;
DROP TABLE IF EXISTS public.ejumpy_parameters;
DROP TABLE IF EXISTS public.ejumpy_vehicles;
