-- Pilot Pro : rôle « super_lecteur » — lecture de toutes les tables publiques,
-- écriture bloquée (INSERT / UPDATE / DELETE) par des politiques RESTRICTIVE.
-- Les politiques d'écriture existantes (admin, prestataire, éditeurs) ne sont pas modifiées :
-- elles ne concernent pas le rôle super_lecteur, et les restrictives le bloquent en plus.
-- Idempotent : chaque politique est supprimée puis recréée.

DO $$
DECLARE
  t text;
BEGIN
  FOR t IN
    SELECT tablename FROM pg_tables
    WHERE schemaname = 'public' AND rowsecurity
  LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Super lecteur read all ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR SELECT TO authenticated
       USING (public.has_role(auth.uid(), ''super_lecteur''::app_role))',
      'Super lecteur read all ' || t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Super lecteur cannot insert ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR INSERT TO authenticated
       WITH CHECK (NOT public.has_role(auth.uid(), ''super_lecteur''::app_role))',
      'Super lecteur cannot insert ' || t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Super lecteur cannot update ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR UPDATE TO authenticated
       USING (NOT public.has_role(auth.uid(), ''super_lecteur''::app_role))
       WITH CHECK (NOT public.has_role(auth.uid(), ''super_lecteur''::app_role))',
      'Super lecteur cannot update ' || t, t
    );

    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', 'Super lecteur cannot delete ' || t, t);
    EXECUTE format(
      'CREATE POLICY %I ON public.%I AS RESTRICTIVE FOR DELETE TO authenticated
       USING (NOT public.has_role(auth.uid(), ''super_lecteur''::app_role))',
      'Super lecteur cannot delete ' || t, t
    );
  END LOOP;
END $$;
