-- Sécurité : le jeton de désabonnement n'est appelé que par le serveur (rôle service_role).
-- Déjà appliquée en production le 02/01/2027 (autorisation explicite). Idempotente.
REVOKE EXECUTE ON FUNCTION public.get_or_create_unsubscribe_token(text) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.get_or_create_unsubscribe_token(text) TO service_role;
