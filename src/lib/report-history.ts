import { supabase } from "@/integrations/supabase/client";
import { buildInterventionPdf, type InterventionReportData } from "@/lib/intervention-pdf";

export type ReportEventType =
  | "generated"
  | "sent"
  | "downloaded"
  | "regenerated"
  | "viewed_by_client";

export interface ReportHistoryEntry {
  id: string;
  intervention_id: string;
  user_id: string;
  event_type: ReportEventType;
  pdf_storage_path: string | null;
  recipient: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

export const REPORT_EVENT_LABEL: Record<ReportEventType, string> = {
  generated: "PDF généré",
  regenerated: "PDF régénéré",
  sent: "Envoyé au client",
  downloaded: "Téléchargé",
  viewed_by_client: "Consulté par le client",
};

/**
 * Entrée d'historique enrichie d'un numéro de version PDF stable.
 * La version est attribuée uniquement aux événements d'archivage
 * (`generated`, `regenerated`) dans l'ordre chronologique croissant.
 * Les événements `sent`/`downloaded`/`viewed_by_client` héritent de
 * la version dont le `pdf_storage_path` correspond.
 */
export interface ReportHistoryEntryVersioned extends ReportHistoryEntry {
  version: number | null;
}

/**
 * Enrichit une liste d'entrées d'historique (ordre libre) avec un
 * numéro de version PDF calculé depuis la table `intervention_report_history`.
 */
export function withVersions(entries: ReportHistoryEntry[]): ReportHistoryEntryVersioned[] {
  const asc = [...entries].sort(
    (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
  );
  const versionByPath = new Map<string, number>();
  let counter = 0;
  for (const e of asc) {
    if ((e.event_type === "generated" || e.event_type === "regenerated") && e.pdf_storage_path) {
      counter += 1;
      if (!versionByPath.has(e.pdf_storage_path)) versionByPath.set(e.pdf_storage_path, counter);
    }
  }
  return entries.map((e) => ({
    ...e,
    version: e.pdf_storage_path ? versionByPath.get(e.pdf_storage_path) ?? null : null,
  }));
}

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Non authentifié");
  return data.user.id;
}

export async function listReportHistory(interventionId: string): Promise<ReportHistoryEntry[]> {
  const { data, error } = await supabase
    .from("intervention_report_history" as never)
    .select("*")
    .eq("intervention_id", interventionId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []) as unknown as ReportHistoryEntry[];
}

export async function logReportEvent(
  interventionId: string,
  event: ReportEventType,
  extra?: { pdf_storage_path?: string | null; recipient?: string | null; metadata?: Record<string, unknown> },
): Promise<void> {
  const user_id = await uid();
  const { error } = await supabase.from("intervention_report_history" as never).insert({
    intervention_id: interventionId,
    user_id,
    event_type: event,
    pdf_storage_path: extra?.pdf_storage_path ?? null,
    recipient: extra?.recipient ?? null,
    metadata: (extra?.metadata ?? null) as never,
  } as never);
  if (error) throw error;
}

/**
 * Génère le PDF du compte-rendu, l'archive dans le bucket privé
 * `intervention-reports` et met à jour l'intervention + journal d'historique.
 * Retourne le chemin de stockage et une URL signée temporaire.
 */
export async function archiveInterventionReport(
  data: InterventionReportData,
): Promise<{ storagePath: string; signedUrl: string; filename: string }> {
  const user_id = await uid();
  const { blob, filename } = await buildInterventionPdf(data);

  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const storagePath = `${user_id}/${data.intervention.id}/${stamp}.pdf`;

  const { tryUploadPrivateFile } = await import("@/lib/private-file-client");
  const storedPrivately = await tryUploadPrivateFile(
    "intervention-reports",
    storagePath,
    blob,
    filename,
  );
  if (!storedPrivately) {
    const { error: upErr } = await supabase.storage
      .from("intervention-reports")
      .upload(storagePath, blob, { contentType: "application/pdf", upsert: false });
    if (upErr) throw upErr;
  }

  const wasGeneratedBefore = !!data.intervention.report_generated_at;

  const { error: updErr } = await supabase
    .from("interventions")
    .update({
      pdf_storage_path: storagePath,
      report_generated_at: new Date().toISOString(),
    } as never)
    .eq("id", data.intervention.id);
  if (updErr) {
    if (storedPrivately) {
      const { tryRemovePrivateFile } = await import("@/lib/private-file-client");
      const removedPrivately = await tryRemovePrivateFile("intervention-reports", storagePath);
      if (!removedPrivately) await supabase.storage.from("intervention-reports").remove([storagePath]);
    } else {
      await supabase.storage.from("intervention-reports").remove([storagePath]);
    }
    throw updErr;
  }

  await logReportEvent(data.intervention.id, wasGeneratedBefore ? "regenerated" : "generated", {
    pdf_storage_path: storagePath,
    metadata: { filename },
  });

  const signedUrl = await signedReportUrl(storagePath);
  return { storagePath, signedUrl, filename };
}

export async function signedReportUrl(storagePath: string): Promise<string> {
  const { getAuthenticatedPrivateFileUrl } = await import("@/lib/private-file.functions");
  const { url } = await getAuthenticatedPrivateFileUrl({
    data: { bucket: "intervention-reports", path: storagePath },
  });
  return url;
}