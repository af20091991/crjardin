-- Sécurité : retirer l'accès anonyme aux fonctions de rôle et au jeton de désabonnement.
--
-- 1) Politiques de rôle « public » qui appellent has_role / is_approved / is_approved_member /
--    is_editor : restreintes à « authenticated ». Pour un visiteur anonyme, auth.uid() vaut null,
--    donc ces politiques ne renvoient déjà aucune ligne : le comportement ne change pas.
-- 2) Retrait de l'exécution pour PUBLIC et anon sur ces fonctions, puis ouverture explicite
--    à authenticated et service_role (les fonctions SECURITY DEFINER appelées depuis les
--    politiques ou le serveur restent disponibles).
-- Idempotente : peut être rejouée sans effet supplémentaire.

ALTER POLICY "Admins ajoutent au registre des pages locales" ON public.local_pages TO authenticated;
ALTER POLICY "Admins lisent le registre des pages locales" ON public.local_pages TO authenticated;
ALTER POLICY "Admin can read stock import snapshots" ON public.pilot_stock_import_snapshots TO authenticated;
ALTER POLICY "Admin can read stock items" ON public.pilot_stock_items TO authenticated;
ALTER POLICY "Admin can write stock items" ON public.pilot_stock_items TO authenticated;
ALTER POLICY "Admin can insert stock movements" ON public.pilot_stock_movements TO authenticated;
ALTER POLICY "Admin can read stock movements" ON public.pilot_stock_movements TO authenticated;
ALTER POLICY "Admins lisent les alertes du radar" ON public.radar_alerts TO authenticated;
ALTER POLICY "Admins lisent les rapports du radar" ON public.radar_reports TO authenticated;
ALTER POLICY "Admins lisent les instantanés du radar" ON public.radar_snapshots TO authenticated;

REVOKE EXECUTE ON FUNCTION public.has_role(uuid, app_role) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_approved(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_approved_member(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.is_editor(uuid) FROM PUBLIC, anon;
REVOKE EXECUTE ON FUNCTION public.get_or_create_unsubscribe_token(text) FROM PUBLIC, anon;

GRANT EXECUTE ON FUNCTION public.has_role(uuid, app_role) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_approved(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_approved_member(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.is_editor(uuid) TO authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.get_or_create_unsubscribe_token(text) TO service_role;
