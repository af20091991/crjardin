-- Empreinte eau + carbone : sources des facteurs déjà vérifiés en production. Idempotent.
-- Ne modifie jamais un facteur déjà renseigné : chaque UPDATE ne touche que les lignes encore sans valeur.
-- Les facteurs toujours sans valeur (terre végétale, amendement, transport, végétal en conteneur,
-- besoin en eau d'arrosage) restent « a_sourcer » tant qu'une source publiée n'a pas été retenue.

-- 1) Ligne « eau de réseau » absente de la migration initiale (carbone de l'eau d'arrosage).
INSERT INTO public.pilot_carbon_factors (code, label, unit, value, source, millesime, status) VALUES
  ('eau_reseau_carbone', 'Eau de réseau (carbone de l''eau)', 'kg CO2e / m³', 0.132,
   'ADEME Base Carbone V23.6 — ID 24283 « Eau de reseau », France continentale, kgCO2e/m³',
   'V23.6', 'valide')
ON CONFLICT (code) DO NOTHING;

-- 2) Valeurs sourcées, appliquées seulement si la ligne est encore vide.
UPDATE public.pilot_carbon_factors
SET value = 3.04,
    source = 'ADEME Base Carbone V23.6 — ID 34421 « Gazole routier », France continentale, valide depuis le 01/12/2024. Total = combustion 2,41 + amont 0,629 kgCO2e/L.',
    millesime = 'V23.6',
    status = 'valide'
WHERE code = 'carburant_gazole' AND value IS NULL;

UPDATE public.pilot_carbon_factors
SET value = 0.0311,
    source = 'PROXY — ADEME Base Carbone V23.6, ID 34944 « Plaquettes forestières », kgCO2e/kg, France continentale (valide 24/03/2025). Aucun paillage organique dans la base : approximation à confirmer.',
    millesime = 'V23.6',
    status = 'valide'
WHERE code = 'materiau_paillage' AND value IS NULL;
