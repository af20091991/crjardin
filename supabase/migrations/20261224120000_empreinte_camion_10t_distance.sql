-- Empreinte : camion de livraison 10 t, distance moyenne par défaut. Idempotent.
-- Camion diesel 7,5–12 t (Base Carbone V23.6, ID 43724) : 0,257 kgCO2e/t.km.
-- Pour une charge de 10 t : 0,257 × 10 = 2,57 kgCO2e par km (méthode par tonne-kilomètre).
-- Ne s'applique qu'à la ligne encore estimative (le facteur validé ne serait pas écrasé).
UPDATE public.pilot_carbon_factors
SET label = 'Camion 7,5–12 t diesel, 10 t transportées (livraison, par km)',
    value = 2.57,
    status = 'valide',
    millesime = 'V23.6',
    source = 'ADEME Base Carbone V23.6 — ID 43724 « Rigide 7,5 à 12 tonnes », diesel routier : 0,257 kgCO2e/t.km × 10 t = 2,57 kgCO2e/km (charge de 10 t supposée).'
WHERE code = 'transport_camion_18t' AND status = 'estimation';

-- Distance moyenne par défaut (15 km) : indicateur explicite pour fiabilité « estimation ».
ALTER TABLE public.pilot_worksite_impact_inputs
  ADD COLUMN IF NOT EXISTS distance_estimated boolean NOT NULL DEFAULT false;
