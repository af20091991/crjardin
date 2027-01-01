-- Sécurité : retirer l'exécution anonyme des fonctions SECURITY DEFINER qui n'en ont pas besoin.
-- Migration déjà appliquée en production par le propriétaire.
REVOKE EXECUTE ON FUNCTION public.pp_backup_table_json(text), public.pp_backup_table_names(),
  public.pp_backup_storage_index(), public.notify_admins_backup_failure(text),
  public.pp_ca_backup_key_ok(text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.pp_backup_table_json(text), public.pp_backup_table_names(),
  public.pp_backup_storage_index(), public.notify_admins_backup_failure(text),
  public.pp_ca_backup_key_ok(text) TO service_role;

REVOKE EXECUTE ON FUNCTION public.add_dev_time(integer), public.pp_replace_ca_year(integer),
  public.request_client_photo_notice(uuid, integer), public.next_intervention_reference(),
  public.sst_member_labels(uuid[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.add_dev_time(integer), public.pp_replace_ca_year(integer),
  public.request_client_photo_notice(uuid, integer), public.next_intervention_reference(),
  public.sst_member_labels(uuid[]) TO authenticated, service_role;
