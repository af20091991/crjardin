-- E-Jumpy : seules les données du compte administrateur sont accessibles.
-- Migration déjà appliquée en production par Claude, sur demande du propriétaire.
DROP POLICY IF EXISTS ejumpy_vehicles_owner ON public.ejumpy_vehicles;
DROP POLICY IF EXISTS ejumpy_parameters_owner ON public.ejumpy_parameters;
DROP POLICY IF EXISTS ejumpy_observations_owner ON public.ejumpy_observations;

CREATE POLICY ejumpy_vehicles_admin ON public.ejumpy_vehicles FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY ejumpy_parameters_admin ON public.ejumpy_parameters FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
CREATE POLICY ejumpy_observations_admin ON public.ejumpy_observations FOR ALL TO authenticated
  USING (public.has_role(auth.uid(), 'admin'::app_role))
  WITH CHECK (public.has_role(auth.uid(), 'admin'::app_role));
