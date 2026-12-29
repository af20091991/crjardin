-- Objectifs stratégiques : rattachement à un exercice (année).
-- Les objectifs existants sont tous rattachés à 2026. Idempotent.
ALTER TABLE public.pilot_goals
  ADD COLUMN IF NOT EXISTS annee integer NOT NULL DEFAULT 2026;

CREATE INDEX IF NOT EXISTS pilot_goals_user_annee_idx
  ON public.pilot_goals (user_id, annee);
