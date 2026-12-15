-- Tables présentes en production mais absentes des migrations du dépôt.
-- Migration idempotente : les tables, politiques et droits déjà existants sont conservés.
-- Structure, RLS et politiques relevées sur la production le 15/12/2026 (lecture seule).

-- ============================================================
-- 1. Tables
-- ============================================================

CREATE TABLE IF NOT EXISTS public.email_send_log (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  message_id text,
  template_name text NOT NULL,
  recipient_email text NOT NULL,
  status text NOT NULL,
  error_message text,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK (status = ANY (ARRAY['pending'::text, 'sent'::text, 'suppressed'::text, 'failed'::text, 'bounced'::text, 'complained'::text, 'dlq'::text]))
);

CREATE TABLE IF NOT EXISTS public.email_send_state (
  id integer NOT NULL DEFAULT 1,
  retry_after_until timestamptz,
  batch_size integer NOT NULL DEFAULT 10,
  send_delay_ms integer NOT NULL DEFAULT 200,
  auth_email_ttl_minutes integer NOT NULL DEFAULT 15,
  transactional_email_ttl_minutes integer NOT NULL DEFAULT 60,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS public.email_unsubscribe_tokens (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  token text NOT NULL,
  email text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  used_at timestamptz,
  PRIMARY KEY (id),
  UNIQUE (token),
  UNIQUE (email)
);

CREATE TABLE IF NOT EXISTS public.suppressed_emails (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  email text NOT NULL,
  reason text NOT NULL,
  metadata jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (email),
  CHECK (reason = ANY (ARRAY['unsubscribe'::text, 'bounce'::text, 'complaint'::text]))
);

CREATE TABLE IF NOT EXISTS public.equipment (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  name text NOT NULL,
  category text NOT NULL DEFAULT 'autre'::text,
  custom_category text,
  purchase_date date,
  purchase_cost numeric,
  amortization_years numeric,
  status text NOT NULL DEFAULT 'en_service'::text,
  notes text,
  equipment_type_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  CHECK (status = ANY (ARRAY['en_service'::text, 'en_panne'::text, 'en_reparation'::text, 'hors_service'::text, 'vendu'::text])),
  FOREIGN KEY (equipment_type_id) REFERENCES public.equipment_types(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.equipment_maintenance (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  maintenance_date date NOT NULL DEFAULT CURRENT_DATE,
  description text NOT NULL,
  cost numeric,
  next_due_date date,
  reminder_sent_at timestamptz,
  maintenance_type_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  FOREIGN KEY (equipment_id) REFERENCES public.equipment(id) ON DELETE CASCADE,
  FOREIGN KEY (maintenance_type_id) REFERENCES public.maintenance_types(id) ON DELETE SET NULL,
  FOREIGN KEY (user_id) REFERENCES auth.users(id)
);

CREATE TABLE IF NOT EXISTS public.equipment_maintenance_schedules (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  equipment_id uuid NOT NULL,
  maintenance_type_id uuid NOT NULL,
  last_completed_date date,
  next_due_date date NOT NULL,
  last_maintenance_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (equipment_id, maintenance_type_id),
  FOREIGN KEY (equipment_id) REFERENCES public.equipment(id) ON DELETE CASCADE,
  FOREIGN KEY (last_maintenance_id) REFERENCES public.equipment_maintenance(id) ON DELETE SET NULL,
  FOREIGN KEY (maintenance_type_id) REFERENCES public.maintenance_types(id) ON DELETE CASCADE,
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS public.site_web_watchlist (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  entity_type text NOT NULL,
  entity_key text NOT NULL,
  status text NOT NULL DEFAULT 'a_traiter'::text,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id),
  UNIQUE (user_id, entity_type, entity_key),
  CHECK (entity_type = ANY (ARRAY['query'::text, 'page'::text])),
  CHECK (status = ANY (ARRAY['a_traiter'::text, 'en_cours'::text, 'traite'::text, 'ignore'::text])),
  FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE
);

-- ============================================================
-- 2. Row Level Security (activée comme en production)
-- ============================================================

ALTER TABLE public.email_send_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_send_state ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_unsubscribe_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppressed_emails ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_maintenance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.equipment_maintenance_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_web_watchlist ENABLE ROW LEVEL SECURITY;

-- ============================================================
-- 3. Politiques (créées seulement si absentes)
-- ============================================================

CREATE OR REPLACE FUNCTION public.tmp_ensure_policy(
  p_table text, p_name text, p_permissive text, p_cmd text, p_roles text,
  p_using text, p_check text
) RETURNS void LANGUAGE plpgsql AS $fn$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = p_table AND policyname = p_name
  ) THEN
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS %s FOR %s TO %s %s %s',
      p_name, p_table, p_permissive, p_cmd, p_roles,
      CASE WHEN p_using IS NULL THEN '' ELSE 'USING (' || p_using || ')' END,
      CASE WHEN p_check IS NULL THEN '' ELSE 'WITH CHECK (' || p_check || ')' END
    );
  END IF;
END
$fn$;

DO $policies$
DECLARE
  sl text := 'NOT has_role(auth.uid(), ''super_lecteur''::app_role)';
  ob text := 'NOT has_role(auth.uid(), ''observateur''::app_role)';
  svc text := '(auth.role() = ''service_role''::text)';
BEGIN
  -- email_send_log
  PERFORM public.tmp_ensure_policy('email_send_log', 'Service role can insert send log', 'PERMISSIVE', 'INSERT', 'public', NULL, svc);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Service role can read send log', 'PERMISSIVE', 'SELECT', 'public', svc, NULL);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Service role can update send log', 'PERMISSIVE', 'UPDATE', 'public', svc, svc);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Super lecteur cannot delete email_send_log', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Super lecteur cannot insert email_send_log', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Super lecteur cannot update email_send_log', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('email_send_log', 'Super lecteur read all email_send_log', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);

  -- email_send_state
  PERFORM public.tmp_ensure_policy('email_send_state', 'Service role manage email_send_state', 'PERMISSIVE', 'ALL', 'public', svc, svc);
  PERFORM public.tmp_ensure_policy('email_send_state', 'Super lecteur cannot delete email_send_state', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('email_send_state', 'Super lecteur cannot insert email_send_state', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('email_send_state', 'Super lecteur cannot update email_send_state', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('email_send_state', 'Super lecteur read all email_send_state', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);

  -- email_unsubscribe_tokens
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Service role can insert tokens', 'PERMISSIVE', 'INSERT', 'public', NULL, svc);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Service role can mark tokens as used', 'PERMISSIVE', 'UPDATE', 'public', svc, svc);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Service role can read tokens', 'PERMISSIVE', 'SELECT', 'public', svc, NULL);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Super lecteur cannot delete email_unsubscribe_tokens', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Super lecteur cannot insert email_unsubscribe_tokens', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Super lecteur cannot update email_unsubscribe_tokens', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('email_unsubscribe_tokens', 'Super lecteur read all email_unsubscribe_tokens', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);

  -- suppressed_emails
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Service role can insert suppressed emails', 'PERMISSIVE', 'INSERT', 'public', NULL, svc);
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Service role can read suppressed emails', 'PERMISSIVE', 'SELECT', 'public', svc, NULL);
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Super lecteur cannot delete suppressed_emails', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Super lecteur cannot insert suppressed_emails', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Super lecteur cannot update suppressed_emails', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('suppressed_emails', 'Super lecteur read all suppressed_emails', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);

  -- equipment
  PERFORM public.tmp_ensure_policy('equipment', 'Observers cannot delete equipment', 'RESTRICTIVE', 'DELETE', 'authenticated', ob, NULL);
  PERFORM public.tmp_ensure_policy('equipment', 'Observers cannot insert equipment', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, ob);
  PERFORM public.tmp_ensure_policy('equipment', 'Observers cannot update equipment', 'RESTRICTIVE', 'UPDATE', 'authenticated', ob, ob);
  PERFORM public.tmp_ensure_policy('equipment', 'Observers read all equipment', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''observateur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment', 'Super lecteur cannot delete equipment', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('equipment', 'Super lecteur cannot insert equipment', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('equipment', 'Super lecteur cannot update equipment', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('equipment', 'Super lecteur read all equipment', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment', 'equipment_owner_all', 'PERMISSIVE', 'ALL', 'public', 'auth.uid() = user_id', 'auth.uid() = user_id');

  -- equipment_maintenance
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Observers cannot delete equipment_maintenance', 'RESTRICTIVE', 'DELETE', 'authenticated', ob, NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Observers cannot insert equipment_maintenance', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, ob);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Observers cannot update equipment_maintenance', 'RESTRICTIVE', 'UPDATE', 'authenticated', ob, ob);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Observers read all equipment_maintenance', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''observateur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Super lecteur cannot delete equipment_maintenance', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Super lecteur cannot insert equipment_maintenance', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Super lecteur cannot update equipment_maintenance', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'Super lecteur read all equipment_maintenance', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance', 'equipment_maintenance_owner_all', 'PERMISSIVE', 'ALL', 'public', 'auth.uid() = user_id', 'auth.uid() = user_id');

  -- equipment_maintenance_schedules
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Observers cannot delete equipment_maintenance_schedules', 'RESTRICTIVE', 'DELETE', 'authenticated', ob, NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Observers cannot insert equipment_maintenance_schedules', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, ob);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Observers cannot update equipment_maintenance_schedules', 'RESTRICTIVE', 'UPDATE', 'authenticated', ob, ob);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Observers read all equipment_maintenance_schedules', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''observateur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Super lecteur cannot delete equipment_maintenance_schedules', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Super lecteur cannot insert equipment_maintenance_schedules', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Super lecteur cannot update equipment_maintenance_schedules', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'Super lecteur read all equipment_maintenance_schedules', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('equipment_maintenance_schedules', 'equipment_maintenance_schedules_owner_all', 'PERMISSIVE', 'ALL', 'public', 'auth.uid() = user_id', 'auth.uid() = user_id');

  -- site_web_watchlist
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'Super lecteur cannot delete site_web_watchlist', 'RESTRICTIVE', 'DELETE', 'authenticated', sl, NULL);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'Super lecteur cannot insert site_web_watchlist', 'RESTRICTIVE', 'INSERT', 'authenticated', NULL, sl);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'Super lecteur cannot update site_web_watchlist', 'RESTRICTIVE', 'UPDATE', 'authenticated', sl, sl);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'Super lecteur read all site_web_watchlist', 'PERMISSIVE', 'SELECT', 'authenticated', 'has_role(auth.uid(), ''super_lecteur''::app_role)', NULL);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'site_web_watchlist_delete_own', 'PERMISSIVE', 'DELETE', 'authenticated', 'auth.uid() = user_id', NULL);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'site_web_watchlist_insert_own', 'PERMISSIVE', 'INSERT', 'authenticated', NULL, 'auth.uid() = user_id');
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'site_web_watchlist_select_own', 'PERMISSIVE', 'SELECT', 'authenticated', 'auth.uid() = user_id', NULL);
  PERFORM public.tmp_ensure_policy('site_web_watchlist', 'site_web_watchlist_update_own', 'PERMISSIVE', 'UPDATE', 'authenticated', 'auth.uid() = user_id', 'auth.uid() = user_id');
END
$policies$;

DROP FUNCTION IF EXISTS public.tmp_ensure_policy(text, text, text, text, text, text, text);

-- ============================================================
-- 4. Droits (identiques à la production)
-- ============================================================

REVOKE ALL ON public.email_send_log, public.email_send_state, public.email_unsubscribe_tokens,
  public.suppressed_emails, public.equipment, public.equipment_maintenance,
  public.equipment_maintenance_schedules, public.site_web_watchlist FROM anon;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment, public.equipment_maintenance,
  public.equipment_maintenance_schedules TO authenticated;
