-- Droits de table manquants pour les alertes du calendrier SST après migration hors Lovable.
-- sst_calendar_changes n'avait aucun privilège pour le rôle authenticated : le calendrier SST
-- et le panneau des modifications échouaient avec « permission denied ».
-- Les politiques RLS existantes restent la barrière d'accès (administrateur, membres, super lecteur en lecture).
-- Idempotent : GRANT peut être rejoué sans effet de bord.

GRANT SELECT, UPDATE ON public.sst_calendar_changes TO authenticated;
GRANT ALL ON public.sst_calendar_changes TO service_role;
