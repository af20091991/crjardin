-- Préférence d'interface Design 2.0 par utilisateur, synchronisée entre appareils.
-- Une ligne par utilisateur ; chacun ne lit et n'écrit que la sienne. Idempotent.

CREATE TABLE IF NOT EXISTS public.user_ui_preferences (
  user_id uuid PRIMARY KEY DEFAULT auth.uid(),
  ui text NOT NULL DEFAULT 'legacy' CHECK (ui IN ('legacy', 'next')),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.user_ui_preferences TO authenticated;
GRANT ALL ON public.user_ui_preferences TO service_role;

ALTER TABLE public.user_ui_preferences ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users read their own ui preference" ON public.user_ui_preferences;
CREATE POLICY "Users read their own ui preference" ON public.user_ui_preferences
  FOR SELECT USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users write their own ui preference" ON public.user_ui_preferences;
CREATE POLICY "Users write their own ui preference" ON public.user_ui_preferences
  FOR ALL USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);
