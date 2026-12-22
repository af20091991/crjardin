-- Empreinte eau + carbone des chantiers (Pilot Pro). Idempotent.
-- Principe : aucun facteur d'émission n'est inventé. Chaque facteur est stocké avec sa source
-- et reste « a_sourcer » (valeur NULL) tant qu'il n'a pas été vérifié dans une base publiée.
-- Tant qu'un facteur est manquant, le calcul affiche « données insuffisantes ».

-- 1) Facteurs d'émission et coefficients, avec source et millésime.
CREATE TABLE IF NOT EXISTS public.pilot_carbon_factors (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  label text NOT NULL,
  unit text NOT NULL,
  value numeric,
  source text NOT NULL DEFAULT '',
  millesime text,
  status text NOT NULL DEFAULT 'a_sourcer' CHECK (status IN ('a_sourcer', 'valide')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'valide' OR value IS NOT NULL)
);

-- 2) Saisies automatiques complétées par chantier (une ligne par chantier Assistant AP).
CREATE TABLE IF NOT EXISTS public.pilot_worksite_impact_inputs (
  worksite_id uuid PRIMARY KEY REFERENCES public.ap_worksites(id) ON DELETE CASCADE,
  surface_m2 numeric CHECK (surface_m2 IS NULL OR surface_m2 >= 0),
  distance_km numeric CHECK (distance_km IS NULL OR distance_km >= 0),
  engine_fuel_litres numeric CHECK (engine_fuel_litres IS NULL OR engine_fuel_litres >= 0),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Droits de table (le module Stock a montré que sans GRANT l'application reçoit « permission denied »).
GRANT SELECT ON public.pilot_carbon_factors TO authenticated;
GRANT UPDATE (value, source, millesime, status) ON public.pilot_carbon_factors TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_worksite_impact_inputs TO authenticated;
GRANT ALL ON public.pilot_carbon_factors TO service_role;
GRANT ALL ON public.pilot_worksite_impact_inputs TO service_role;

ALTER TABLE public.pilot_carbon_factors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pilot_worksite_impact_inputs ENABLE ROW LEVEL SECURITY;

-- Lecture : membres approuvés. Écriture : administrateur uniquement.
DROP POLICY IF EXISTS "Approved members read carbon factors" ON public.pilot_carbon_factors;
CREATE POLICY "Approved members read carbon factors" ON public.pilot_carbon_factors
  FOR SELECT TO authenticated USING (public.is_approved_member(auth.uid()));
DROP POLICY IF EXISTS "Admins update carbon factors" ON public.pilot_carbon_factors;
CREATE POLICY "Admins update carbon factors" ON public.pilot_carbon_factors
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "Approved members read worksite impact inputs" ON public.pilot_worksite_impact_inputs;
CREATE POLICY "Approved members read worksite impact inputs" ON public.pilot_worksite_impact_inputs
  FOR SELECT TO authenticated USING (public.is_approved_member(auth.uid()));
DROP POLICY IF EXISTS "Admins insert worksite impact inputs" ON public.pilot_worksite_impact_inputs;
CREATE POLICY "Admins insert worksite impact inputs" ON public.pilot_worksite_impact_inputs
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins update worksite impact inputs" ON public.pilot_worksite_impact_inputs;
CREATE POLICY "Admins update worksite impact inputs" ON public.pilot_worksite_impact_inputs
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins delete worksite impact inputs" ON public.pilot_worksite_impact_inputs;
CREATE POLICY "Admins delete worksite impact inputs" ON public.pilot_worksite_impact_inputs
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS pilot_carbon_factors_set_updated_at ON public.pilot_carbon_factors;
CREATE TRIGGER pilot_carbon_factors_set_updated_at
  BEFORE UPDATE ON public.pilot_carbon_factors
  FOR EACH ROW EXECUTE FUNCTION public.ap_set_updated_at();
DROP TRIGGER IF EXISTS pilot_worksite_impact_inputs_set_updated_at ON public.pilot_worksite_impact_inputs;
CREATE TRIGGER pilot_worksite_impact_inputs_set_updated_at
  BEFORE UPDATE ON public.pilot_worksite_impact_inputs
  FOR EACH ROW EXECUTE FUNCTION public.ap_set_updated_at();

-- 3) Facteurs à sourcer : valeurs NULL, jamais inventées.
INSERT INTO public.pilot_carbon_factors (code, label, unit, source) VALUES
  ('carburant_gazole', 'Gazole (combustion)', 'kg CO2e / L', 'À sourcer : Base Empreinte ADEME (data.gouv.fr/datasets/base-carbone-r-2)'),
  ('transport_utilitaire', 'Transport par utilitaire', 'kg CO2e / km', 'À sourcer : Base Empreinte ADEME (data.gouv.fr/datasets/base-carbone-r-2)'),
  ('materiau_terre_vegetale', 'Terre végétale', 'kg CO2e / m³', 'À sourcer : Base Empreinte ADEME (data.gouv.fr/datasets/base-carbone-r-2)'),
  ('materiau_amendement', 'Amendement / terreau', 'kg CO2e / kg', 'À sourcer : Base Empreinte ADEME (data.gouv.fr/datasets/base-carbone-r-2)'),
  ('materiau_paillage', 'Paillage organique', 'kg CO2e / kg', 'À sourcer : Base Empreinte ADEME (data.gouv.fr/datasets/base-carbone-r-2)'),
  ('vegetal_conteneur', 'Végétal en conteneur', 'kg CO2e / unité', 'À sourcer : source à identifier (aucune base publiée retenue à ce jour)'),
  ('eau_arrosage', 'Besoin en eau d''arrosage', 'L / m² (première année)', 'À sourcer : référence agronomique à retenir et à citer')
ON CONFLICT (code) DO NOTHING;
