-- Suppression de l'ancien facteur « eau d'arrosage » (sans valeur), remplacé par les facteurs
-- par catégorie de végétaux (20261223110000). Idempotent.
DELETE FROM public.pilot_carbon_factors WHERE code = 'eau_arrosage';
