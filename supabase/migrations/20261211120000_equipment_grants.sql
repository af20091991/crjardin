-- Droits de table manquants pour le Parc matériel après migration hors Lovable.
-- Les tables du parc n'avaient aucun privilège pour le rôle authenticated :
-- l'application recevait « permission denied », affiché comme une liste vide.
-- Les politiques RLS existantes restent la barrière d'accès (propriétaire, observateur, super lecteur).
-- Idempotent : GRANT peut être rejoué sans effet de bord.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_types TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.maintenance_types TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_type_maintenance_types TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_maintenance TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.equipment_maintenance_schedules TO authenticated;

-- Le client serveur (service role) contourne RLS mais a besoin des droits de table.
GRANT ALL ON public.equipment TO service_role;
GRANT ALL ON public.equipment_types TO service_role;
GRANT ALL ON public.maintenance_types TO service_role;
GRANT ALL ON public.equipment_type_maintenance_types TO service_role;
GRANT ALL ON public.equipment_maintenance TO service_role;
GRANT ALL ON public.equipment_maintenance_schedules TO service_role;
