-- Sécurité (advisor Supabase « Function Search Path Mutable ») :
-- fixe le chemin de recherche des fonctions concernées sur public.
-- Réversible : ALTER FUNCTION ... RESET search_path.
DO $$
DECLARE
  r record;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname IN ('enforce_client_premium_eligibility', 'prevent_contract_downgrade_with_premium', 'set_updated_at')
  LOOP
    EXECUTE format('ALTER FUNCTION %s SET search_path = public', r.sig);
  END LOOP;
END $$;
