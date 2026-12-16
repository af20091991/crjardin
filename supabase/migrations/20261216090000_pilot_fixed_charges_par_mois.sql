-- Charges fixes : unicité par ligne de mois (et non plus par année).
-- Idempotente : appliquée en production le 2026-12-16 (index vérifié).
DROP INDEX IF EXISTS public.pilot_fixed_charges_unique;
CREATE UNIQUE INDEX IF NOT EXISTS pilot_fixed_charges_entry_label_unique
  ON public.pilot_fixed_charges (ca_entry_id, label)
  WHERE ca_entry_id IS NOT NULL;
