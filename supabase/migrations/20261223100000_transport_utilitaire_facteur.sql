-- Transport utilitaire : facteur calculé à partir de la consommation réelle du véhicule.
-- 7 L/100 km × 3,04 kgCO2e/L (gazole routier, ADEME Base Carbone V23.6 ID 34421) = 0,2128 kgCO2e/km.
-- Idempotent : ne modifie que la ligne encore sans valeur.
UPDATE public.pilot_carbon_factors
SET value = 0.2128,
    source = 'Calcul : consommation du véhicule 7 L/100 km × 3,04 kgCO2e/L (gazole routier, ADEME Base Carbone V23.6 ID 34421) = 0,2128 kgCO2e/km',
    millesime = 'V23.6',
    status = 'valide'
WHERE code = 'transport_utilitaire' AND value IS NULL;
