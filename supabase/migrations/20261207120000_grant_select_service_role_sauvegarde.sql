-- Accorde la lecture à service_role sur les tables qui ne l'avaient pas.
-- Sans ce droit, l'API REST refuse la lecture (HTTP 403, code 42501) et la sauvegarde
-- nocturne O2switch produit des fichiers vides pour ces tables.
-- GRANT est idempotent : la migration peut être rejouée sans effet de bord.
-- Ne modifie aucune donnée ni aucun droit existant.

GRANT SELECT ON public.client_change_log TO service_role;
GRANT SELECT ON public.client_message_attachments TO service_role;
GRANT SELECT ON public.email_send_log TO service_role;
GRANT SELECT ON public.email_send_state TO service_role;
GRANT SELECT ON public.email_unsubscribe_tokens TO service_role;
GRANT SELECT ON public.equipment TO service_role;
GRANT SELECT ON public.equipment_maintenance TO service_role;
GRANT SELECT ON public.equipment_maintenance_schedules TO service_role;
GRANT SELECT ON public.equipment_type_maintenance_types TO service_role;
GRANT SELECT ON public.equipment_types TO service_role;
GRANT SELECT ON public.local_pages TO service_role;
GRANT SELECT ON public.maintenance_types TO service_role;
GRANT SELECT ON public.pilot_stock_import_snapshots TO service_role;
GRANT SELECT ON public.pilot_stock_items TO service_role;
GRANT SELECT ON public.pilot_stock_movements TO service_role;
GRANT SELECT ON public.pp_deleted_rows TO service_role;
GRANT SELECT ON public.pp_full_backup_runs TO service_role;
GRANT SELECT ON public.radar_alerts TO service_role;
GRANT SELECT ON public.radar_reports TO service_role;
GRANT SELECT ON public.radar_snapshots TO service_role;
GRANT SELECT ON public.site_web_watchlist TO service_role;
GRANT SELECT ON public.sst_calendar_changes TO service_role;
GRANT SELECT ON public.subcontractor_extra_links TO service_role;
GRANT SELECT ON public.suppressed_emails TO service_role;
