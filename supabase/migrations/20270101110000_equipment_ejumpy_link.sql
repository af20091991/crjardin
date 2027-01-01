-- E-Jumpy ↔ Parc matériel : lien entre un équipement et un véhicule E-Jumpy. Idempotent.
-- Appliqué en production (projet wdygsbmivqxvgkgpbrqc) avec l'accord explicite du propriétaire.
ALTER TABLE public.equipment
  ADD COLUMN IF NOT EXISTS ejumpy_vehicle_id uuid REFERENCES public.ejumpy_vehicles(id) ON DELETE SET NULL;

CREATE UNIQUE INDEX IF NOT EXISTS equipment_ejumpy_vehicle_id_key
  ON public.equipment (ejumpy_vehicle_id)
  WHERE ejumpy_vehicle_id IS NOT NULL;
