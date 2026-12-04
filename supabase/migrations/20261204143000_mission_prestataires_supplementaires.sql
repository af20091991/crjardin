-- Prestataires supplémentaires d'une mission (en complément du prestataire principal).
CREATE TABLE IF NOT EXISTS public.mission_prestataires_supplementaires (
  mission_id uuid NOT NULL REFERENCES public.subcontractor_missions(id) ON DELETE CASCADE,
  subcontractor_id uuid NOT NULL REFERENCES public.subcontractors(id) ON DELETE CASCADE,
  user_id uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (mission_id, subcontractor_id)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.mission_prestataires_supplementaires TO authenticated, service_role;
ALTER TABLE public.mission_prestataires_supplementaires ENABLE ROW LEVEL SECURITY;
CREATE POLICY "mission_prestataires_supplementaires_owner" ON public.mission_prestataires_supplementaires
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Angélique en second prestataire de la mission Parizet-Robert (11/01/2027).
INSERT INTO public.mission_prestataires_supplementaires (mission_id, subcontractor_id, user_id)
VALUES ('9392e53e-0c64-4602-b055-b4f8772d42a1', 'feb946b1-63d3-4532-9933-a6b6ab46140b', '23103e99-a1bf-4e00-8e12-9aec682c0b2b')
ON CONFLICT DO NOTHING;
