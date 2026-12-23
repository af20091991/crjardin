-- Empreinte : statut « estimation » (valeur de travail non sourcée, affichée comme telle) et
-- valeurs d'estimation pour la terre végétale et le végétal en conteneur. Idempotent.
-- Les valeurs ne remplacent jamais une valeur déjà renseignée (WHERE value IS NULL).

-- 1) Statut « estimation ».
ALTER TABLE public.pilot_carbon_factors DROP CONSTRAINT IF EXISTS pilot_carbon_factors_status_check;
ALTER TABLE public.pilot_carbon_factors ADD CONSTRAINT pilot_carbon_factors_status_check
  CHECK (status IN ('a_sourcer', 'valide', 'estimation'));
ALTER TABLE public.pilot_carbon_factors DROP CONSTRAINT IF EXISTS pilot_carbon_factors_estimation_check;
ALTER TABLE public.pilot_carbon_factors ADD CONSTRAINT pilot_carbon_factors_estimation_check
  CHECK (status <> 'estimation' OR value IS NOT NULL);

-- 2) Terre végétale criblée / amendée : estimation de travail, 10 à 35 kgCO2e/m³ (ρ ≈ 1,2 t/m³).
UPDATE public.pilot_carbon_factors
SET value = 10, value_max = 35, status = 'estimation',
    source = 'Estimation de travail, NON SOURCÉE : terre végétale criblée/amendée, 10 à 35 kgCO2e/m³ (masse volumique ≈ 1,2 t/m³). À remplacer par une FDES ou une source vérifiée.',
    unit = 'kg CO2e / m³'
WHERE code = 'materiau_terre_vegetale' AND value IS NULL;

-- 3) Végétal en conteneur : estimation de travail, fourchette large (calibre non connu dans le module).
UPDATE public.pilot_carbon_factors
SET value = 0.5, value_max = 20, status = 'estimation',
    source = 'Estimation de travail, NON SOURCÉE : 0,5 à 20 kgCO2e par plant, selon le calibre (fourchette large, le calibre n''est pas encore rattaché au module). À remplacer par une donnée par calibre (ACV pépinière ou fournisseur).'
WHERE code = 'vegetal_conteneur' AND value IS NULL;
