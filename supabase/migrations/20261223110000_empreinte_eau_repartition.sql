-- Empreinte eau : répartition de la surface d'un chantier par catégorie de végétaux, et fourchettes
-- de besoin en eau (climat méditerranéen, référence de l'utilisateur). Idempotent.

-- 1) Fourchettes : une valeur basse (value) et une valeur haute (value_max).
ALTER TABLE public.pilot_carbon_factors ADD COLUMN IF NOT EXISTS value_max numeric;
ALTER TABLE public.pilot_carbon_factors DROP CONSTRAINT IF EXISTS pilot_carbon_factors_value_max_check;
ALTER TABLE public.pilot_carbon_factors ADD CONSTRAINT pilot_carbon_factors_value_max_check
  CHECK (value_max IS NULL OR (value IS NOT NULL AND value_max >= value));
GRANT UPDATE (value_max) ON public.pilot_carbon_factors TO authenticated;

-- 2) Répartition de la surface par chantier, en % (la somme doit valoir 100 si renseignée).
ALTER TABLE public.pilot_worksite_impact_inputs
  ADD COLUMN IF NOT EXISTS pct_couvre_sol numeric,
  ADD COLUMN IF NOT EXISTS pct_vivaces numeric,
  ADD COLUMN IF NOT EXISTS pct_arbustes numeric,
  ADD COLUMN IF NOT EXISTS pct_arbres numeric;
ALTER TABLE public.pilot_worksite_impact_inputs DROP CONSTRAINT IF EXISTS pilot_worksite_impact_inputs_pct_check;
ALTER TABLE public.pilot_worksite_impact_inputs ADD CONSTRAINT pilot_worksite_impact_inputs_pct_check CHECK (
  (pct_couvre_sol IS NULL OR (pct_couvre_sol >= 0 AND pct_couvre_sol <= 100)) AND
  (pct_vivaces IS NULL OR (pct_vivaces >= 0 AND pct_vivaces <= 100)) AND
  (pct_arbustes IS NULL OR (pct_arbustes >= 0 AND pct_arbustes <= 100)) AND
  (pct_arbres IS NULL OR (pct_arbres >= 0 AND pct_arbres <= 100))
);

-- 3) Fourchettes d'eau par catégorie (L/m², régime établi, avant majoration de plantation).
INSERT INTO public.pilot_carbon_factors (code, label, unit, value, value_max, source, millesime, status) VALUES
  ('eau_arrosage_couvre_sol_vivaces', 'Arrosage : couvre-sol et vivaces', 'L / m²', 5, 10,
   'Référence de l''utilisateur, climat méditerranéen (5 à 10 L/m²). Majoration de 50 % les deux premières années appliquée dans le calcul.', NULL, 'valide'),
  ('eau_arrosage_arbustes', 'Arrosage : petits arbustes', 'L / m²', 15, 25,
   'Référence de l''utilisateur, climat méditerranéen (15 à 25 L/m²). Majoration de 50 % les deux premières années appliquée dans le calcul.', NULL, 'valide'),
  ('eau_arrosage_arbres', 'Arrosage : grands arbustes et arbres', 'L / m²', 30, 50,
   'Référence de l''utilisateur, climat méditerranéen (30 à 50 L/m²). Majoration de 50 % les deux premières années appliquée dans le calcul.', NULL, 'valide')
ON CONFLICT (code) DO NOTHING;
