// Synchronisation de la préférence Design 2.0 avec la base (table user_ui_preferences).
// La table n'est pas encore dans les types générés : l'accès passe par une interface
// minimale, pour ne pas modifier le fichier auto-généré types.ts.
import { supabase } from "@/integrations/supabase/client";

export type UiChoice = "legacy" | "next";

type UntypedClient = {
  from: (table: string) => {
    select: (cols: string) => {
      eq: (
        col: string,
        value: string,
      ) => {
        maybeSingle: () => PromiseLike<{ data: { ui: string } | null; error: unknown }>;
      };
    };
    upsert: (
      row: { user_id: string; ui: UiChoice; updated_at: string },
      options: { onConflict: string },
    ) => PromiseLike<{ error: unknown }>;
  };
};

const client = supabase as unknown as UntypedClient;

export function parseUiChoice(value: unknown): UiChoice | null {
  return value === "next" ? "next" : value === "legacy" ? "legacy" : null;
}

export async function loadUiPreferenceRemote(userId: string): Promise<UiChoice | null> {
  const { data, error } = await client
    .from("user_ui_preferences")
    .select("ui")
    .eq("user_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return parseUiChoice(data.ui);
}

export async function saveUiPreferenceRemote(userId: string, ui: UiChoice): Promise<void> {
  const { error } = await client
    .from("user_ui_preferences")
    .upsert(
      { user_id: userId, ui, updated_at: new Date().toISOString() },
      { onConflict: "user_id" },
    );
  if (error) console.error("[UiPreference] Enregistrement impossible.", error);
}
