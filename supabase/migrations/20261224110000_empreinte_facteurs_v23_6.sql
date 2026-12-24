-- Empreinte : alignement sur la Base Carbone V23.6. Idempotent.
-- Les facteurs « proxy » hors Base Carbone (compost, paillage) ne sont plus présentés comme validés :
-- ils deviennent des estimations explicites (pondération faible dans la fiabilité).
-- Le camion rigide 12–20 t (ID 43716, 0,169 kgCO2e/t.km) n'est pas converti en km faute de tonnage de livraison :
-- il reste « estimation ».

UPDATE public.pilot_carbon_factors
SET status = 'estimation',
    value = 0.11211,
    value_max = NULL,
    source = 'Estimatif, NON SOURCÉ : compost / terreau. Aucun facteur produit valide dans la Base Carbone V23.6 ; repère étranger (BEIS UK, 112,11 kgCO2e/t). À remplacer par une donnée vérifiée.'
WHERE code = 'materiau_amendement' AND source LIKE 'PROXY%';

UPDATE public.pilot_carbon_factors
SET status = 'estimation',
    source = 'Estimatif, NON SOURCÉ : paillage organique. Aucun facteur produit valide dans la Base Carbone V23.6 ; repère plaquettes forestières (ADEME ID 34944). À remplacer par une donnée vérifiée.'
WHERE code = 'materiau_paillage' AND source LIKE 'PROXY%';

UPDATE public.pilot_carbon_factors
SET source = 'Estimatif dérivé, NON SOURCÉ : camion rigide 12–20 t. La Base Carbone V23.6 (ID 43716, diesel, 0,169 kgCO2e/t.km) est exprimée par tonne transportée ; la conversion en km exige le tonnage livré.'
WHERE code = 'transport_camion_18t';
