-- Journal des rappels envoyés pour les ventes planifiées (anti-doublon).
-- Idempotent. Accès réservé au service serveur (aucune policy pour les utilisateurs).
CREATE TABLE IF NOT EXISTS public.pilot_sale_reminder_log (
  sale_id uuid NOT NULL REFERENCES public.pilot_ca_entries(id) ON DELETE CASCADE,
  reminder_hours integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (sale_id, reminder_hours)
);
ALTER TABLE public.pilot_sale_reminder_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.pilot_sale_reminder_log FROM anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_sale_reminder_log TO service_role;
