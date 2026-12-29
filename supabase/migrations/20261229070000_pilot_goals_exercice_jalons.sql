-- Objectifs stratégiques : exercice, échéance réelle, indicateur mesurable,
-- motif d'échec/abandon et jalons. Idempotent.
-- Les objectifs existants sont rattachés à 2026.

ALTER TABLE public.pilot_goals
  ADD COLUMN IF NOT EXISTS annee integer NOT NULL DEFAULT 2026,
  ADD COLUMN IF NOT EXISTS echeance date,
  ADD COLUMN IF NOT EXISTS valeur_cible numeric,
  ADD COLUMN IF NOT EXISTS valeur_actuelle numeric,
  ADD COLUMN IF NOT EXISTS unite text,
  ADD COLUMN IF NOT EXISTS motif text;

CREATE INDEX IF NOT EXISTS pilot_goals_user_annee_idx
  ON public.pilot_goals (user_id, annee);

CREATE TABLE IF NOT EXISTS public.pilot_goal_milestones (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL DEFAULT auth.uid(),
  goal_id uuid NOT NULL REFERENCES public.pilot_goals(id) ON DELETE CASCADE,
  libelle text NOT NULL,
  fait boolean NOT NULL DEFAULT false,
  position integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pilot_goal_milestones_goal_idx
  ON public.pilot_goal_milestones (goal_id, position);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_goal_milestones TO authenticated;
GRANT ALL ON public.pilot_goal_milestones TO service_role;

ALTER TABLE public.pilot_goal_milestones ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users manage their own milestones" ON public.pilot_goal_milestones;
CREATE POLICY "Users manage their own milestones" ON public.pilot_goal_milestones
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
