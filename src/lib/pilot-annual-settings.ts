// Paramètres de pilotage par année (Objectifs & rémunération, carte TJM).
// Tables : pilot_settings_annuels et pilot_tjm_settings_annuels (clé user_id + year).
// Une année sans ligne reprend la dernière année connue (copie) : rien n'est inventé.
import { supabase } from "@/integrations/supabase/client";
import type { PilotSettings } from "@/lib/pilot";
import type { TjmSettings } from "@/lib/pilot-hours";

export const PILOT_YEARS = [2026, 2027] as const;
export type PilotYear = (typeof PILOT_YEARS)[number];

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Non authentifié");
  return data.user.id;
}

type SettingsCore = Omit<PilotSettings, "user_id">;
type TjmCore = Omit<TjmSettings, "id" | "user_id">;

const SETTINGS_KEYS: (keyof SettingsCore)[] = [
  "target_tjm",
  "target_hourly_rate",
  "monthly_salary",
  "weekly_hours",
  "monthly_fixed_charges",
];

const TJM_KEYS: (keyof TjmCore)[] = [
  "heures_gestion",
  "objectif_remuneration",
  "revenus_bruts",
  "charges_fixes",
  "charges_variables",
  "conges",
  "jours_off",
  "weekend",
  "feries",
  "meteo",
  "bureau",
  "heures_jour",
];

function pick<T extends object, K extends keyof T>(row: T, keys: K[]): Pick<T, K> {
  const out = {} as Pick<T, K>;
  for (const k of keys) out[k] = row[k];
  return out;
}

// ---------- Objectifs & rémunération ----------

export async function getSettingsForYear(year: number): Promise<SettingsCore | null> {
  const { data, error } = await supabase
    .from("pilot_settings_annuels" as never)
    .select("*")
    .eq("year", year)
    .maybeSingle();
  if (error) throw error;
  return data ? pick(data as unknown as SettingsCore, SETTINGS_KEYS) : null;
}

export async function saveSettingsForYear(year: number, input: SettingsCore): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase
    .from("pilot_settings_annuels" as never)
    .upsert({ user_id, year, ...input, updated_at: new Date().toISOString() } as never, {
      onConflict: "user_id,year",
    });
  if (error) throw error;
}

/** Ligne de l'année ; à défaut, copie de la dernière année antérieure connue. */
export async function ensureSettingsForYear(year: number): Promise<SettingsCore> {
  const current = await getSettingsForYear(year);
  if (current) return current;
  const { data, error } = await supabase
    .from("pilot_settings_annuels" as never)
    .select("*")
    .lt("year", year)
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const base = data ? pick(data as unknown as SettingsCore, SETTINGS_KEYS) : null;
  if (!base) throw new Error(`Aucun paramètre antérieur à ${year} à reprendre`);
  await saveSettingsForYear(year, base);
  return base;
}

// ---------- Taux journalier moyen (TJM) ----------

export async function getTjmForYear(year: number): Promise<TjmCore | null> {
  const { data, error } = await supabase
    .from("pilot_tjm_settings_annuels" as never)
    .select("*")
    .eq("year", year)
    .maybeSingle();
  if (error) throw error;
  return data ? pick(data as unknown as TjmCore, TJM_KEYS) : null;
}

export async function saveTjmForYear(year: number, input: TjmCore): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase
    .from("pilot_tjm_settings_annuels" as never)
    .upsert({ user_id, year, ...input, updated_at: new Date().toISOString() } as never, {
      onConflict: "user_id,year",
    });
  if (error) throw error;
}

export async function ensureTjmForYear(year: number): Promise<TjmCore> {
  const current = await getTjmForYear(year);
  if (current) return current;
  const { data, error } = await supabase
    .from("pilot_tjm_settings_annuels" as never)
    .select("*")
    .lt("year", year)
    .order("year", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  const base = data ? pick(data as unknown as TjmCore, TJM_KEYS) : null;
  if (!base) throw new Error(`Aucun paramètre TJM antérieur à ${year} à reprendre`);
  await saveTjmForYear(year, base);
  return base;
}
