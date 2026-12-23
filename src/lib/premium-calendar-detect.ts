import { parsePlanning } from "@/lib/file-parser";
import { planningRowsToCalendarItems } from "@/lib/premium-planning-items";
import {
  clearPdfWorkCalendar,
  replacePremiumWorkCalendar,
  setReferenceCalendarDocument,
  signedPremiumDocumentUrl,
  type PremiumDocument,
} from "@/lib/client-premium";

type CalendarDocument = Pick<PremiumDocument, "id" | "title" | "filename" | "storage_path">;

async function downloadDocumentFile(doc: CalendarDocument): Promise<File> {
  const response = await fetch(await signedPremiumDocumentUrl(doc.storage_path));
  if (!response.ok) throw new Error("Impossible de télécharger le document.");
  return new File([await response.blob()], doc.filename, { type: "application/pdf" });
}

/**
 * Analyse le document de référence et remplace les interventions issues de PDF du client.
 * L'analyse se fait avant toute suppression : en cas d'échec, les données existantes restent.
 * Les lignes saisies à la main (source « manuel ») ne sont jamais modifiées.
 */
export async function applyReferenceWorkCalendar(
  clientId: string,
  doc: CalendarDocument,
): Promise<number> {
  const file = await downloadDocumentFile(doc);
  // Année par défaut : celle citée dans le nom du fichier (ex. « Planning 2027 »).
  const named = `${doc.filename} ${doc.title}`.match(/20\d{2}/g);
  const fallbackYear = named ? Number(named[named.length - 1]) : null;
  const rows = await parsePlanning(file, fallbackYear);
  if (rows.length === 0) {
    throw new Error("Aucune intervention exploitable n'a été trouvée dans ce document.");
  }
  await replacePremiumWorkCalendar(clientId, doc.id, planningRowsToCalendarItems(rows));
  return rows.length;
}

/**
 * Désigne un nouveau document de référence (décision de l'admin), puis l'analyse.
 * Si l'analyse échoue, l'ancienne référence est rétablie.
 */
export async function designateReferenceCalendar(
  clientId: string,
  doc: CalendarDocument,
  previousReferenceId: string | null,
): Promise<number> {
  await setReferenceCalendarDocument(clientId, doc.id);
  try {
    return await applyReferenceWorkCalendar(clientId, doc);
  } catch (error) {
    await setReferenceCalendarDocument(clientId, previousReferenceId);
    throw error;
  }
}

/** Retire la référence : l'onglet « Calendrier de travaux » redevient vide (hors saisies manuelles). */
export async function clearReferenceCalendar(clientId: string): Promise<void> {
  await setReferenceCalendarDocument(clientId, null);
  await clearPdfWorkCalendar(clientId);
}
