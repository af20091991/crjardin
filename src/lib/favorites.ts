import { supabase } from "@/integrations/supabase/client";
import { currentUserIdOrOffline } from "@/lib/offline-identity";
import { NetworkError, classifySupabaseError, enqueueOp } from "@/lib/offline-outbox";

export interface FavoriteTask {
  id: string;
  user_id: string;
  label: string;
  created_at: string;
}

export async function listFavoriteTasks(): Promise<FavoriteTask[]> {
  const { data, error } = await supabase
    .from("favorite_tasks")
    .select("*")
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data as FavoriteTask[];
}

export async function addFavoriteTask(label: string): Promise<void> {
  // Hors ligne : l'écriture est conservée localement et envoyée au retour du réseau.
  const userId = await currentUserIdOrOffline();
  if (!userId) throw new Error("Non authentifié");
  const payload = { id: crypto.randomUUID(), user_id: userId, label: label.trim() };
  try {
    const { error } = await supabase.from("favorite_tasks").insert(payload);
    classifySupabaseError(error);
  } catch (error) {
    if (!(error instanceof NetworkError)) throw error;
    await enqueueOp({
      id: payload.id,
      userId,
      table: "favorite_tasks",
      action: "insert",
      payload,
      createdAt: Date.now(),
    });
  }
}

export async function removeFavoriteTask(id: string): Promise<void> {
  const { error } = await supabase.from("favorite_tasks").delete().eq("id", id);
  if (error) throw error;
}
