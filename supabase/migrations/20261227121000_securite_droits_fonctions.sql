-- Sécurité (advisor Supabase « SECURITY DEFINER executable ») :
-- retire l'exécution par les rôles anonyme et connecté sur les fonctions que l'application
-- n'appelle pas (ni .rpc(), ni politique RLS, ni formulaire). Les triggers et les tâches
-- planifiées continuent de fonctionner : PostgreSQL ne vérifie pas EXECUTE au déclenchement.
-- service_role conserve l'exécution (Edge functions, scripts serveur).
-- Retour arrière : GRANT EXECUTE ON FUNCTION <nom>(...) TO anon, authenticated;
DO $$
DECLARE
  r record;
  names text[] := ARRAY[
    'add_client_message_with_attachments',
    'auth_subcontractor_ids',
    'enqueue_client_notification',
    'get_shared_premium_document_url',
    'log_admin_action',
    'notify_viewer_access_summary',
    'pilot_classify_charges',
    'pp_ca_backup_trigger',
    'pp_full_backup_trigger',
    'pp_link_subcontractor_auth_user',
    'pp_link_subcontractor_email',
    'radar_quotidien_trigger',
    'rebuild_recommendations_text',
    'sst_calendar_actor_label',
    'sst_calendar_record_change'
  ];
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = ANY (names)
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
  END LOOP;
END $$;
