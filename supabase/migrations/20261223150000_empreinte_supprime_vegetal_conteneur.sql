-- Suppression du facteur générique « végétal en conteneur », remplacé par les facteurs par calibre
-- (20261223140000). Idempotent.
DELETE FROM public.pilot_carbon_factors WHERE code = 'vegetal_conteneur';
