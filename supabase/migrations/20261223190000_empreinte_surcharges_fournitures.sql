-- Empreinte : surcharges par fourniture (livraisons et exclusions).
-- distance_km_one_way : distance routière aller (km) du fournisseur au chantier.
-- trips : nombre de livraisons ; le calcul compte l'aller-retour (× 2).
-- excluded : article exclu du calcul carbone.
-- Idempotent.
CREATE TABLE IF NOT EXISTS public.pilot_supply_impact_overrides (
  supply_id uuid PRIMARY KEY REFERENCES public.ap_supplies(id) ON DELETE CASCADE,
  distance_km_one_way numeric CHECK (distance_km_one_way IS NULL OR distance_km_one_way >= 0),
  trips numeric CHECK (trips IS NULL OR trips >= 0),
  excluded boolean NOT NULL DEFAULT false,
  notes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_supply_impact_overrides TO authenticated;
GRANT ALL ON public.pilot_supply_impact_overrides TO service_role;

ALTER TABLE public.pilot_supply_impact_overrides ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Approved members read supply overrides" ON public.pilot_supply_impact_overrides;
CREATE POLICY "Approved members read supply overrides" ON public.pilot_supply_impact_overrides
  FOR SELECT TO authenticated USING (public.is_approved_member(auth.uid()));
DROP POLICY IF EXISTS "Admins insert supply overrides" ON public.pilot_supply_impact_overrides;
CREATE POLICY "Admins insert supply overrides" ON public.pilot_supply_impact_overrides
  FOR INSERT TO authenticated WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins update supply overrides" ON public.pilot_supply_impact_overrides;
CREATE POLICY "Admins update supply overrides" ON public.pilot_supply_impact_overrides
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));
DROP POLICY IF EXISTS "Admins delete supply overrides" ON public.pilot_supply_impact_overrides;
CREATE POLICY "Admins delete supply overrides" ON public.pilot_supply_impact_overrides
  FOR DELETE TO authenticated USING (public.has_role(auth.uid(), 'admin'));

DROP TRIGGER IF EXISTS pilot_supply_impact_overrides_set_updated_at ON public.pilot_supply_impact_overrides;
CREATE TRIGGER pilot_supply_impact_overrides_set_updated_at
  BEFORE UPDATE ON public.pilot_supply_impact_overrides
  FOR EACH ROW EXECUTE FUNCTION public.ap_set_updated_at();
