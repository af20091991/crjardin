// Exécution d'un backup PP CA (serveur uniquement, service_role).
import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { CaEntry } from "@/lib/pilot-ca";
import { fetchAllCaRows } from "@/lib/pilot-ca-fetch";
import type { AsOfOptions } from "@/lib/pilot-realized";
import { backupFileName, filesToDelete, newestBackupFiles } from "@/lib/pp-ca-backup";
import { buildCaBackupWorkbook } from "@/lib/pp-ca-backup-excel.server";

export const BUCKET = "pp-backups";
export const FOLDER = "ca";

// pp_backup_runs et notify_admins_backup_failure sont absents des types générés
// tant qu'ils ne sont pas régénérés : client volontairement non typé ici.
const db = supabaseAdmin as unknown as SupabaseClient;

export interface BackupRun {
  id: string;
  created_at: string;
  trigger: "auto" | "manual";
  status: "success" | "error";
  file_path: string | null;
  size_bytes: number | null;
  error_message: string | null;
}

const ORDER = [
  { column: "month", ascending: true },
  { column: "position", ascending: true },
  { column: "created_at", ascending: true },
];

/** Année et mois courants à Paris (le backup tourne le dimanche à 03h, heure de Paris). */
function parisYearMonth(now: Date): { year: number; month: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(now);
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
  return { year: get("year"), month: get("month") };
}

/** Compte admin propriétaire des lignes de CA (celui qui en détient le plus). */
export async function resolveDataOwner(): Promise<string> {
  const { data: admins, error } = await db.from("user_roles").select("user_id").eq("role", "admin");
  if (error) throw error;
  let best: { id: string; n: number } | null = null;
  for (const a of (admins ?? []) as { user_id: string }[]) {
    const { count } = await db
      .from("pilot_ca_entries")
      .select("id", { count: "exact", head: true })
      .eq("user_id", a.user_id);
    if ((count ?? 0) > (best?.n ?? 0)) best = { id: a.user_id, n: count ?? 0 };
  }
  if (!best) throw new Error("Aucun compte administrateur ne détient de lignes de CA");
  return best.id;
}

/** Années présentes dans pilot_ca_entries pour ce compte. */
async function listCaYears(owner: string): Promise<number[]> {
  const found = new Set<number>();
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("pilot_ca_entries")
      .select("year")
      .eq("user_id", owner)
      .order("year", { ascending: true })
      .range(from, from + 999);
    if (error) throw error;
    for (const r of (data ?? []) as { year: number }[]) found.add(Number(r.year));
    if (!data || data.length < 1000) break;
  }
  return [...found];
}

export async function listBackupFiles() {
  const { listPrivateObjects } = await import("@/lib/private-storage.server");
  const privateFiles = await listPrivateObjects(BUCKET, FOLDER).catch(() => []);
  const { data, error } = await db.storage.from(BUCKET).list(FOLDER, { limit: 100 });
  // Once private copies exist, a Supabase Storage listing outage must not block
  // backup status, download or retention on the new provider.
  if (error && privateFiles.length === 0) throw error;
  if (error) console.warn("[pp-ca-backup] Supabase listing unavailable; using private files", error.message);
  const byName = new Map<string, { name: string; createdAt: string | null; size: number }>();
  for (const file of data ?? []) {
    if (!/^Backup_CA_\d{4}-S\d{2}\.xlsx$/.test(file.name)) continue;
    byName.set(file.name, {
      name: file.name,
      createdAt: file.updated_at ?? file.created_at ?? null,
      size: Number((file.metadata as { size?: number } | null)?.size ?? 0),
    });
  }
  for (const file of privateFiles) {
    const name = file.path.split("/").pop() ?? "";
    if (!/^Backup_CA_\d{4}-S\d{2}\.xlsx$/.test(name)) continue;
    const current = byName.get(name);
    if (!current || Date.parse(file.modifiedAt) >= (current.createdAt ? Date.parse(current.createdAt) : 0)) {
      byName.set(name, { name, createdAt: file.modifiedAt, size: file.size });
    }
  }
  return [...byName.values()];
}

export async function listBackupRuns(limit = 10): Promise<BackupRun[]> {
  const { data, error } = await db
    .from("pp_backup_runs")
    .select("id, created_at, trigger, status, file_path, size_bytes, error_message")
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as BackupRun[];
}

export async function runCaBackup(trigger: "auto" | "manual", triggeredBy: string | null) {
  const now = new Date();
  try {
    const { year, month } = parisYearMonth(now);
    const owner = await resolveDataOwner();
    const read = (y: number) =>
      fetchAllCaRows<CaEntry>("*", { year: y, userId: owner }, ORDER, db as never);
    // Même périmètre que la page /pilot/ca : « à date ».
    const options: AsOfOptions = { period: "a_date", now };
    // Toutes les années qui existent (un onglet par année), exercice courant inclus.
    const existing = await listCaYears(owner);
    const yearsToSave = Array.from(new Set([...existing, year])).sort((a, b) => a - b);
    const years = await Promise.all(
      yearsToSave.map(async (y) => ({ year: y, entries: await read(y) })),
    );

    const buffer = await buildCaBackupWorkbook({
      years: years.filter((y) => y.entries.length > 0 || y.year === year),
      options,
      today: { year, month },
    });
    const backupBytes = new Uint8Array(buffer);
    const name = backupFileName(now, year);
    const path = `${FOLDER}/${name}`;
    let storedPrivately = false;
    const { error: tokenTableError } = await db.from("private_file_access_tokens").select("id").limit(1);
    if (!tokenTableError) {
      try {
        const { replacePrivateObject } = await import("@/lib/private-storage.server");
        await replacePrivateObject(
          BUCKET,
          path,
          backupBytes,
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        );
        storedPrivately = true;
      } catch (error) {
        if (!(error instanceof Error) || !(error.message.includes("PP_PRIVATE_STORAGE_ROOT") || error.message.includes("PP_PRIVATE_STORAGE_WRITES_DISABLED"))) throw error;
      }
    }
    if (!storedPrivately) {
      const { error: upErr } = await db.storage.from(BUCKET).upload(path, buffer, {
        upsert: true,
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      if (upErr) throw upErr;
    }

    // Rotation uniquement après un upload réussi : on garde les 2 plus récents.
    const files = await listBackupFiles();
    const stale = filesToDelete(files).map((f) => `${FOLDER}/${f.name}`);
    if (stale.length) {
      const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
      const { removePrivateObject } = await import("@/lib/private-storage.server");
      for (const stalePath of stale) {
        await revokePrivateFileTokensForObject(BUCKET, stalePath).catch(() => undefined);
        await removePrivateObject(BUCKET, stalePath).catch(() => undefined);
      }
      const { error: rmErr } = await db.storage.from(BUCKET).remove(stale);
      if (rmErr) throw rmErr;
    }

    const size = buffer.byteLength;
    const { error: logErr } = await db.from("pp_backup_runs").insert({
      trigger,
      status: "success",
      file_path: path,
      size_bytes: size,
      triggered_by: triggeredBy,
    });
    if (logErr) throw logErr;
    return { ok: true as const, path, size };
  } catch (e) {
    const message =
      e instanceof Error
        ? e.message
        : typeof e === "object" && e && "message" in e
          ? String((e as { message: unknown }).message)
          : String(e);
    console.error("[pp-ca-backup]", message);
    await db.from("pp_backup_runs").insert({
      trigger,
      status: "error",
      error_message: message.slice(0, 1000),
      triggered_by: triggeredBy,
    });
    await db.rpc("notify_admins_backup_failure", { p_message: message });
    return { ok: false as const, error: message };
  }
}

export { newestBackupFiles };
