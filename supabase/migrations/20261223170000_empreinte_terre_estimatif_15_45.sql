-- Terre végétale enrichie : estimatif non sourcé, 15 à 45 kgCO2e/m³ (hors transport longue distance).
-- Remplace l'estimatif précédent 10–35. Idempotent : ne s'applique qu'à la ligne estimative.
UPDATE public.pilot_carbon_factors
SET value = 15, value_max = 45, status = 'estimation',
    source = 'Estimatif, NON SOURCÉ : terre végétale enrichie, 15 à 45 kgCO2e/m³ (hors transport longue distance). Dépend du taux d''amendement et de la masse volumique. À remplacer par une FDES ou une donnée fournisseur.'
WHERE code = 'materiau_terre_vegetale' AND status = 'estimation';
