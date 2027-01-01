import type { SupabaseClient } from "@supabase/supabase-js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PremiumPlanningDb = SupabaseClient<any>;

export type PremiumPlanningImportStatus =
  | "imported"
  | "already_imported"
  | "no_pdf"
  | "pdf_unavailable";

export interface PremiumPlanningImportResult {
  status: PremiumPlanningImportStatus;
}

type ClientRow = {
  id: string;
  user_id: string;
  ceev_planning_path: string | null;
  ceev_planning_filename: string | null;
};

const DOCUMENT_TITLE = "Calendrier travaux";

/**
 * Dépose le PDF CEEV du client dans la page Documents, une seule fois.
 * Ne remplit JAMAIS l'onglet « Calendrier de travaux » : seul le document désigné
 * comme référence par l'admin alimente cet onglet.
 */
export async function importPremiumPlanning(
  db: PremiumPlanningDb,
  client: ClientRow,
): Promise<PremiumPlanningImportResult> {
  if (!client.ceev_planning_path) return { status: "no_pdf" };

  const filename = client.ceev_planning_filename || "calendrier-travaux.pdf";
  const { data: existing, error: lookupError } = await db
    .from("client_premium_documents")
    .select("id")
    .eq("client_id", client.id)
    .eq("filename", filename)
    .limit(1);
  if (lookupError) throw lookupError;
  if ((existing ?? []).length > 0) return { status: "already_imported" };

  let fileBytes: Uint8Array | null = null;
  try {
    const { openPrivateObject } = await import("@/lib/private-storage.server");
    const local = await openPrivateObject("client-plannings", client.ceev_planning_path);
    const chunks: Buffer[] = [];
    for await (const chunk of local.stream) chunks.push(Buffer.from(chunk));
    fileBytes = Buffer.concat(chunks);
  } catch {
    const { data: file, error: downloadError } = await db.storage
      .from("client-plannings")
      .download(client.ceev_planning_path);
    if (downloadError || !file) return { status: "pdf_unavailable" };
    fileBytes = new Uint8Array(await file.arrayBuffer());
  }
  if (!fileBytes?.byteLength) return { status: "pdf_unavailable" };

  const storagePath = `${client.id}/calendrier-travaux-${Date.now()}.pdf`;
  let storedPrivately = false;
  const { error: tokenTableError } = await db
    .from("private_file_access_tokens")
    .select("id")
    .limit(1);
  if (!tokenTableError) {
    try {
      const { putPrivateObject } = await import("@/lib/private-storage.server");
      await putPrivateObject("client-premium", storagePath, fileBytes, "application/pdf");
      storedPrivately = true;
    } catch (error) {
      if (!(error instanceof Error) || !(error.message.includes("PP_PRIVATE_STORAGE_ROOT") || error.message.includes("PP_PRIVATE_STORAGE_WRITES_DISABLED"))) {
        throw error;
      }
    }
  }

  if (!storedPrivately) {
    const blobBytes = new Uint8Array(fileBytes.byteLength);
    blobBytes.set(fileBytes);
    const file = new Blob([blobBytes.buffer as ArrayBuffer], { type: "application/pdf" });
    const { error: uploadError } = await db.storage
      .from("client-premium")
      .upload(storagePath, file, { contentType: "application/pdf", upsert: false });
    if (uploadError) throw uploadError;
  }

  const { error: docError } = await db.from("client_premium_documents").insert({
    client_id: client.id,
    user_id: client.user_id,
    title: DOCUMENT_TITLE,
    filename,
    storage_path: storagePath,
    size_bytes: fileBytes.byteLength,
    uploaded_by: "gardener",
    visible_to_client: true,
  });
  if (docError) {
    if (storedPrivately) {
      const { removePrivateObject } = await import("@/lib/private-storage.server");
      await removePrivateObject("client-premium", storagePath).catch(() => undefined);
    } else {
      await db.storage.from("client-premium").remove([storagePath]);
    }
    throw docError;
  }

  return { status: "imported" };
}
