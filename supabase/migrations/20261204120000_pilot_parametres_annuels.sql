-- Paramètres de pilotage par année (Objectifs & rémunération, carte TJM).
-- Une ligne par (utilisateur, année). La ligne 2026 est une copie figée des
-- valeurs existantes ; les valeurs 2027 seront saisies ensuite.

CREATE TABLE IF NOT EXISTS public.pilot_settings_annuels (
  user_id uuid NOT NULL,
  year integer NOT NULL,
  target_tjm numeric NOT NULL DEFAULT 0,
  target_hourly_rate numeric NOT NULL DEFAULT 0,
  monthly_salary numeric NOT NULL DEFAULT 0,
  weekly_hours numeric NOT NULL DEFAULT 0,
  monthly_fixed_charges numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, year)
);

CREATE TABLE IF NOT EXISTS public.pilot_tjm_settings_annuels (
  user_id uuid NOT NULL,
  year integer NOT NULL,
  heures_gestion numeric NOT NULL DEFAULT 0,
  objectif_remuneration numeric NOT NULL DEFAULT 0,
  revenus_bruts numeric NOT NULL DEFAULT 0,
  charges_fixes numeric NOT NULL DEFAULT 0,
  charges_variables numeric NOT NULL DEFAULT 0,
  conges numeric NOT NULL DEFAULT 0,
  jours_off numeric NOT NULL DEFAULT 0,
  weekend numeric NOT NULL DEFAULT 0,
  feries numeric NOT NULL DEFAULT 0,
  meteo numeric NOT NULL DEFAULT 0,
  bureau numeric NOT NULL DEFAULT 0,
  heures_jour numeric NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, year)
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_settings_annuels TO authenticated, service_role;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_tjm_settings_annuels TO authenticated, service_role;

ALTER TABLE public.pilot_settings_annuels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pilot_tjm_settings_annuels ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pilot_settings_annuels_owner" ON public.pilot_settings_annuels
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
CREATE POLICY "pilot_tjm_settings_annuels_owner" ON public.pilot_tjm_settings_annuels
  FOR ALL TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- Copie figée des valeurs actuelles pour 2026 (idempotente).
INSERT INTO public.pilot_settings_annuels
  (user_id, year, target_tjm, target_hourly_rate, monthly_salary, weekly_hours, monthly_fixed_charges, created_at, updated_at)
SELECT user_id, 2026, target_tjm, target_hourly_rate, monthly_salary, weekly_hours, monthly_fixed_charges, created_at, updated_at
FROM public.pilot_settings
ON CONFLICT (user_id, year) DO NOTHING;

INSERT INTO public.pilot_tjm_settings_annuels
  (user_id, year, heures_gestion, objectif_remuneration, revenus_bruts, charges_fixes, charges_variables, conges, jours_off, weekend, feries, meteo, bureau, heures_jour, created_at, updated_at)
SELECT user_id, 2026, heures_gestion, objectif_remuneration, revenus_bruts, charges_fixes, charges_variables, conges, jours_off, weekend, feries, meteo, bureau, heures_jour, created_at, updated_at
FROM public.pilot_tjm_settings
ON CONFLICT (user_id, year) DO NOTHING;
