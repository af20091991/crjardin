-- Empreinte eau + carbone : motobineuse (SP98), jours de chantier, année après plantation. Idempotent.
-- Ne supprime aucune donnée : engine_fuel_litres reste en place, non utilisé par le nouveau calcul.

-- 1) Facteur SP98 : total amont + combustion, kgCO2e / L (Base Carbone V23.0, section « Liquides »,
--    « Super sans plomb à la pompe (SP95, SP95-E10, SP98) » : combustion 2,21 + amont 0,50).
--    Source à re-vérifier sur la version officielle data.gouv avant publication.
INSERT INTO public.pilot_carbon_factors (code, label, unit, value, source, millesime, status) VALUES (
  'carburant_sp98',
  'Essence SP98 (motobineuse)',
  'kg CO2e / L',
  2.75,
  'ADEME Base Carbone V23.0 — section 3.1.2.2 « Liquides », super sans plomb à la pompe (SP95, SP95-E10, SP98) : combustion 2,21 + amont 0,50 = 2,75 kgCO2e/L.',
  'V23.0',
  'valide'
)
ON CONFLICT (code) DO NOTHING;

-- 2) Saisies par chantier : heures de motobineuse, jours de chantier, année après plantation.
ALTER TABLE public.pilot_worksite_impact_inputs
  ADD COLUMN IF NOT EXISTS motor_hours numeric,
  ADD COLUMN IF NOT EXISTS work_days numeric,
  ADD COLUMN IF NOT EXISTS planting_year smallint NOT NULL DEFAULT 1;

ALTER TABLE public.pilot_worksite_impact_inputs DROP CONSTRAINT IF EXISTS pilot_worksite_impact_inputs_motor_check;
ALTER TABLE public.pilot_worksite_impact_inputs ADD CONSTRAINT pilot_worksite_impact_inputs_motor_check CHECK (
  (motor_hours IS NULL OR motor_hours >= 0) AND
  (work_days IS NULL OR work_days >= 0) AND
  planting_year IN (1, 2, 3)
);
