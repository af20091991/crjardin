-- Pilot Pro : nouveau rôle « super_lecteur » (lecture seule totale).
-- Étape 1 sur 2 : la valeur d'enum doit être validée (commit) avant d'être utilisée
-- dans les politiques, d'où la migration séparée 20261208100100.
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'super_lecteur';
