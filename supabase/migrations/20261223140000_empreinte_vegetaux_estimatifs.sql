-- Végétaux : estimatifs par calibre (aucune source officielle retenue). Idempotent.
-- Principe : production locale proportionnelle au volume du pot (0,5 kgCO2e/L) ; import d'Espagne =
-- production proportionnelle + transport (1 kg/L, 800 km, 0,1 kgCO2e/t.km) = 0,58 kgCO2e/L.
-- Godet 8 cm : 0,3 kgCO2e/plant. Valeurs non sourcées, à remplacer par des données vérifiées.
INSERT INTO public.pilot_carbon_factors (code, label, unit, value, source, millesime, status) VALUES
  ('vegetal_godet_8cm', 'Végétal produit sur place : godet 8 cm', 'kg CO2e / plant', 0.3,
   'Estimatif, NON SOURCÉ : godet 8 cm produit sur place, 0,3 kgCO2e/plant. À remplacer par une donnée vérifiée.', NULL, 'estimation'),
  ('vegetal_local_par_litre', 'Végétal produit sur place (2 à 5 L)', 'kg CO2e / L de pot', 0.5,
   'Estimatif, NON SOURCÉ : production locale proportionnelle au volume du pot, 0,5 kgCO2e/L. À remplacer par une donnée vérifiée.', NULL, 'estimation'),
  ('vegetal_import_par_litre', 'Végétal importé d''Espagne (plus de 5 L)', 'kg CO2e / L de pot', 0.58,
   'Estimatif, NON SOURCÉ : production 0,5 kgCO2e/L + transport (1 kg/L, 800 km, 0,1 kgCO2e/t.km) = 0,58 kgCO2e/L. À remplacer par une donnée vérifiée.', NULL, 'estimation')
ON CONFLICT (code) DO NOTHING;
