-- Accorde la lecture à service_role sur les vues qui ne l'avaient pas.
-- Sans ce droit, la sauvegarde O2switch reçoit HTTP 403 (code 42501) pour chaque vue.
-- GRANT est idempotent. Ne modifie ni données ni droits existants.

GRANT SELECT ON public.v_billable_hours_target TO service_role;
GRANT SELECT ON public.v_ca_match_rules TO service_role;
GRANT SELECT ON public.v_ca_orphans_report TO service_role;
GRANT SELECT ON public.v_charges_monthly TO service_role;
GRANT SELECT ON public.v_client_next_best_offers TO service_role;
GRANT SELECT ON public.v_intervention_pnl TO service_role;
GRANT SELECT ON public.v_real_hourly_cost TO service_role;
GRANT SELECT ON public.v_recommendations_funnel TO service_role;
GRANT SELECT ON public.v_service_current_price TO service_role;
GRANT SELECT ON public.v_service_margin TO service_role;
GRANT SELECT ON public.v_service_seasonality_resolved TO service_role;
GRANT SELECT ON public.v_sst_mission_pnl TO service_role;
GRANT SELECT ON public.v_sst_summary TO service_role;
