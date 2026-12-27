-- Sécurité (advisor Supabase « SECURITY DEFINER executable ») : fonctions de déclenchement.
-- Ces fonctions ne sont jamais appelées directement par l'application (ni .rpc(), ni code, ni politique).
-- PostgreSQL vérifie EXECUTE à la création du trigger, pas à son déclenchement : les triggers continuent de fonctionner.
-- Retour arrière : GRANT EXECUTE ON FUNCTION <nom>() TO anon, authenticated;
DO $$
DECLARE
  r record;
  names text[] := ARRAY[
    'contact_sites_same_client', 'handle_email_opened', 'handle_new_user', 'log_client_changes',
    'notify_client_calendar', 'notify_client_cr', 'notify_client_document', 'notify_client_garden',
    'notify_client_message', 'notify_client_photos', 'notify_client_reco', 'notify_push_dispatch',
    'pilot_stock_apply_movement', 'pp_guard_bulk_delete', 'pp_notify_sst_mission_assignment',
    'pp_notify_sst_mission_deleted', 'pp_notify_sst_mission_photo', 'pp_notify_sst_worksite_assignees',
    'pp_profiles_link_subcontractor', 'pp_profiles_link_subcontractor_auth',
    'pp_subcontractor_email_link_auth', 'sst_availability_log_change', 'sst_notify_assigned_subcontractors',
    'sync_dev_time_total', 'trg_sync_recommendations_text', 'worksite_sheet_log_change'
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
