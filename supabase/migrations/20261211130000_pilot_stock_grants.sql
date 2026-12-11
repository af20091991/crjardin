-- Droits de table manquants pour le module Stock après migration hors Lovable.
-- Les tables pilot_stock_* n'avaient aucun privilège pour le rôle authenticated :
-- l'application recevait « permission denied » sur le Stock.
-- Les politiques RLS existantes restent la barrière d'accès (administrateur, lecture seule pour le super lecteur).
-- Idempotent : GRANT peut être rejoué sans effet de bord.

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pilot_stock_items TO authenticated;
GRANT SELECT, INSERT ON public.pilot_stock_movements TO authenticated;
GRANT SELECT ON public.pilot_stock_import_snapshots TO authenticated;

-- Le client serveur (service role) contourne RLS mais a besoin des droits de table.
GRANT ALL ON public.pilot_stock_items TO service_role;
GRANT ALL ON public.pilot_stock_movements TO service_role;
GRANT ALL ON public.pilot_stock_import_snapshots TO service_role;
