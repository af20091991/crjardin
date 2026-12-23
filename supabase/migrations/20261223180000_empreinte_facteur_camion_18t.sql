-- Camion 18 t (livraisons). Estimatif dérivé : consommation 25 L/100 km pour un grand porteur
-- de plus de 12 t (fiche transport routier, source CNR) × gazole routier 3,04 kgCO2e/L (validé).
-- Soit 0,76 kgCO2e/km, hors fabrication du véhicule. Non sourcé directement dans la Base Empreinte.
-- Idempotent : ON CONFLICT DO NOTHING.
INSERT INTO public.pilot_carbon_factors (code, label, unit, value, source, status)
VALUES (
  'transport_camion_18t',
  'Camion 18 t (livraison, par km)',
  'kg CO2e / km',
  0.76,
  'Estimatif dérivé, NON SOURCÉ directement : 25 L/100 km (grand porteur > 12 t, fiche transport routier, source CNR) × 3,04 kgCO2e/L (gazole routier). Hors fabrication du véhicule.',
  'estimation'
)
ON CONFLICT (code) DO NOTHING;
