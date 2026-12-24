-- Empreinte : terre végétale enrichie, estimatif cohérent en fourchette haute (30–45 kgCO2e/m³). Idempotent.
-- Aucune donnée sourcée disponible : la fourchette haute retient la prudence. Reste « estimation ».
UPDATE public.pilot_carbon_factors
SET value = 30,
    value_max = 45,
    status = 'estimation',
    source = 'Estimatif, NON SOURCÉ, fourchette haute : terre végétale enrichie criblée, 30 à 45 kgCO2e/m³ (hors transport longue distance). À remplacer par une FDES ou une donnée fournisseur.'
WHERE code = 'materiau_terre_vegetale';
