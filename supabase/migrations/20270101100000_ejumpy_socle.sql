-- E-Jumpy — socle (phase C). Idempotente.
-- Aucune donnée véhicule n'est insérée : capacité utile, limites de charge et
-- consommations restent NULL tant qu'elles ne sont pas confirmées par une source.
-- Retour arrière : docs/ejumpy/ROLLBACK.sql (ne pas exécuter sans accord).

-- 1. Véhicules (un utilisateur peut en posséder plusieurs)
CREATE TABLE IF NOT EXISTS public.ejumpy_vehicles (
  id                        uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                   uuid NOT NULL DEFAULT auth.uid(),
  label                     text NOT NULL,
  model                     text NOT NULL DEFAULT 'Citroën ë-Jumpy XL 136 ch (100 kW) Pack Livraison',
  nominal_battery_kwh       numeric(6,2),          -- valeur commerciale, jamais utilisée seule
  usable_battery_kwh        numeric(6,2),          -- NULL tant que non confirmée
  usable_battery_status     text NOT NULL DEFAULT 'non_confirmee'
                            CHECK (usable_battery_status IN ('non_confirmee', 'confirmee')),
  usable_battery_source     text,                  -- source de la confirmation (obligatoire si confirmée)
  safety_reserve_pct        numeric(5,2) NOT NULL DEFAULT 15
                            CHECK (safety_reserve_pct >= 0 AND safety_reserve_pct <= 100),
  gps_tracking_enabled      boolean NOT NULL DEFAULT false,
  created_at                timestamptz NOT NULL DEFAULT now(),
  updated_at                timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ejumpy_vehicles_capacity_confirmed_source
    CHECK (usable_battery_status <> 'confirmee' OR (usable_battery_kwh IS NOT NULL AND usable_battery_source IS NOT NULL))
);

-- 2. Paramètres du véhicule, chacun avec sa provenance (limites réglementaires, consommations de référence)
CREATE TABLE IF NOT EXISTS public.ejumpy_parameters (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid(),
  vehicle_id    uuid NOT NULL REFERENCES public.ejumpy_vehicles(id) ON DELETE CASCADE,
  key           text NOT NULL,                     -- ex. 'ptac_kg', 'ptra_kg', 'max_towing_braked_kg'
  value         numeric NOT NULL,
  unit          text NOT NULL,
  provenance    text NOT NULL
                CHECK (provenance IN ('mesuree', 'recuperee', 'calculee', 'estimee', 'indisponible', 'perimee')),
  source        text NOT NULL,                     -- document ou mesure d'origine
  recorded_at   timestamptz NOT NULL DEFAULT now(),
  UNIQUE (vehicle_id, key)
);

-- 3. Observations horodatées (mesures ou estimations), toujours étiquetées
CREATE TABLE IF NOT EXISTS public.ejumpy_observations (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id       uuid NOT NULL DEFAULT auth.uid(),
  vehicle_id    uuid NOT NULL REFERENCES public.ejumpy_vehicles(id) ON DELETE CASCADE,
  metric        text NOT NULL,                     -- ex. 'battery_soc_pct', 'range_displayed_km'
  value         numeric,
  unit          text NOT NULL,
  provenance    text NOT NULL
                CHECK (provenance IN ('mesuree', 'recuperee', 'calculee', 'estimee', 'indisponible', 'perimee')),
  source        text NOT NULL,
  observed_at   timestamptz NOT NULL,
  received_at   timestamptz NOT NULL DEFAULT now(),
  created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS ejumpy_observations_vehicle_metric_time
  ON public.ejumpy_observations (vehicle_id, metric, observed_at DESC);

-- 4. Droits : accès réservé au propriétaire, aucun accès anonyme
ALTER TABLE public.ejumpy_vehicles     ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ejumpy_parameters   ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ejumpy_observations ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.ejumpy_vehicles, public.ejumpy_parameters, public.ejumpy_observations FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ejumpy_vehicles, public.ejumpy_parameters, public.ejumpy_observations TO authenticated;
GRANT ALL ON public.ejumpy_vehicles, public.ejumpy_parameters, public.ejumpy_observations TO service_role;

DROP POLICY IF EXISTS "ejumpy_vehicles_owner" ON public.ejumpy_vehicles;
CREATE POLICY "ejumpy_vehicles_owner" ON public.ejumpy_vehicles
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ejumpy_parameters_owner" ON public.ejumpy_parameters;
CREATE POLICY "ejumpy_parameters_owner" ON public.ejumpy_parameters
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "ejumpy_observations_owner" ON public.ejumpy_observations;
CREATE POLICY "ejumpy_observations_owner" ON public.ejumpy_observations
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
