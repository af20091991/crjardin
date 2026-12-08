-- Pilot Pro : journal des consultations du rôle super_lecteur + résumé in-app (4 fois par jour).
-- Les écritures passent uniquement par la fonction log_viewer_access (SECURITY DEFINER, contrôle du rôle).

CREATE TABLE IF NOT EXISTS public.viewer_access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  viewer_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  surface text NOT NULL,
  entity_type text,
  entity_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT ON public.viewer_access_log TO authenticated;
GRANT ALL ON public.viewer_access_log TO service_role;
ALTER TABLE public.viewer_access_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Admins read viewer access log" ON public.viewer_access_log;
CREATE POLICY "Admins read viewer access log" ON public.viewer_access_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role));

CREATE OR REPLACE FUNCTION public.log_viewer_access(
  p_surface text,
  p_entity_type text DEFAULT NULL,
  p_entity_id uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  IF auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'super_lecteur'::app_role) THEN
    RAISE EXCEPTION 'Réservé au rôle super_lecteur' USING ERRCODE = '42501';
  END IF;
  IF p_surface IS NULL OR length(p_surface) = 0 THEN
    RAISE EXCEPTION 'surface invalide';
  END IF;
  INSERT INTO public.viewer_access_log (viewer_id, surface, entity_type, entity_id)
  VALUES (auth.uid(), left(p_surface, 200), left(p_entity_type, 50), p_entity_id);
END $$;

REVOKE ALL ON FUNCTION public.log_viewer_access(text, text, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.log_viewer_access(text, text, uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.notify_viewer_access_summary()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  adm record;
  v_count int;
  v_body text;
BEGIN
  SELECT count(*) INTO v_count
  FROM public.viewer_access_log
  WHERE created_at >= now() - interval '4 hours';
  IF v_count = 0 THEN
    RETURN;
  END IF;

  SELECT string_agg(line, E'\n') INTO v_body FROM (
    SELECT surface || ' : ' || count(*) || ' consultation(s)' AS line
    FROM public.viewer_access_log
    WHERE created_at >= now() - interval '4 hours'
    GROUP BY surface
    ORDER BY count(*) DESC
    LIMIT 20
  ) s;

  FOR adm IN SELECT user_id FROM public.user_roles WHERE role = 'admin'::app_role LOOP
    INSERT INTO public.notifications (user_id, type, title, body)
    VALUES (adm.user_id, 'viewer_access', 'Consultations en lecture seule (4 dernières heures)', v_body);
  END LOOP;
END $$;

REVOKE ALL ON FUNCTION public.notify_viewer_access_summary() FROM PUBLIC, anon, authenticated;

-- Quatre résumés par jour. Heures UTC : 07, 11, 15, 19 h = 08, 12, 16, 20 h à Paris en hiver
-- (en été, décalage d'une heure : 09, 13, 17, 21 h).
SELECT cron.unschedule('viewer-access-summary')
WHERE EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'viewer-access-summary');
SELECT cron.schedule('viewer-access-summary', '0 7,11,15,19 * * *', $$SELECT public.notify_viewer_access_summary()$$);
