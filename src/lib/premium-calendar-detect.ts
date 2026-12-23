import { documentToText } from "@/lib/premium-document-text";
import { calendarFromPlainText, type PlainCalendarResult } from "@/lib/premium-calendar-text";
import {
  clearPdfWorkCalendar,
  replacePremiumWorkCalendar,
  setReferenceCalendarDocument,
  signedPremiumDocumentUrl,
  type PremiumDocument,
} from "@/lib/client-premium";

type CalendarDocument = Pick<PremiumDocument, "id" | "title" | "filename" | "storage_path">;

/**
 * Lit le document de référence en entier (sans IA, sans envoi externe) et propose
 * toutes les interventions et leurs tâches. Ne modifie rien : l'administrateur valide l'aperçu.
 */
export async function previewReferenceCalendar(
  doc: CalendarDocument,
): Promise<PlainCalendarResult> {
  const response = await fetch(await signedPremiumDocumentUrl(doc.storage_path));
  if (!response.ok) throw new Error("Impossible de télécharger le document.");
  const file = new File([await response.blob()], doc.filename, {
    type: response.headers.get("content-type") ?? "",
  });
  const text = await documentToText(file);
  if (!text.trim()) {
    throw new Error("Aucun texte lisible dans ce document (scan sans texte ?).");
  }
  const result = calendarFromPlainText(text);
  if (result.items.length === 0) {
    throw new Error("Aucune intervention détectée dans ce document.");
  }
  return result;
}

/**
 * Désigne le document comme référence puis remplace les interventions issues de PDF.
 * En cas d'échec de l'écriture, l'ancienne référence est rétablie.
 */
export async function commitReferenceCalendar(
  clientId: string,
  doc: CalendarDocument,
  items: PlainCalendarResult["items"],
  previousReferenceId: string | null,
): Promise<number> {
  await setReferenceCalendarDocument(clientId, doc.id);
  try {
    await replacePremiumWorkCalendar(clientId, doc.id, items);
    return items.length;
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
