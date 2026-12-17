import { supabase } from "@/integrations/supabase/client";

/** Champ de suspension de l'espace client (lien partagé, classique et Premium). */
export type ClientEspaceFlags = { espace_client_suspendu?: boolean };

/**
 * Suspend ou rétablit l'espace client. Réversible : aucune donnée supprimée.
 */
export async function setEspaceClientSuspendu(clientId: string, suspended: boolean): Promise<void> {
  const { error } = await supabase
    .from("clients")
    .update({ espace_client_suspendu: suspended })
    .eq("id", clientId);
  if (error) throw new Error(`Impossible de modifier l'espace client : ${error.message}`);
}
