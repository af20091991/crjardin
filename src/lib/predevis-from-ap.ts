// Pré-devis — lignes de fournitures dérivées de l'extraction Assistant AP (logique pure).
// Lot 1 : conversion seule, sans effet sur l'import ni sur l'enregistrement.
import type { QuoteLine } from "@/lib/assistant-ap-catalogue";
import type { QuoteRow } from "@/lib/predevis-quote-parse";

/** Premier nombre trouvé dans la quantité du devis (ex. « 12 », « 3 sacs », « 25 m² », « 1,5 »). */
export function quantityNumber(raw: string | null): number | null {
  if (!raw) return null;
  const m = raw.match(/\d+(?:[.,]\d+)?/);
  if (!m) return null;
  const value = Number(m[0].replace(",", "."));
  return Number.isFinite(value) ? value : null;
}

/**
 * Transforme les fournitures extraites du devis en lignes de pré-devis.
 * Le prix n'est jamais estimé ici : pu, ht et ttc restent vides tant que le catalogue ne les fournit pas.
 */
export function apLinesToPredevisRows(lines: QuoteLine[]): QuoteRow[] {
  return lines.map((line, index) => ({
    position: index + 1,
    ref: null,
    refRaw: null,
    designation: line.item,
    quantity: quantityNumber(line.quantity),
    pu: null,
    tvaRate: null,
    ht: null,
    ttc: null,
    kind: "fourniture" as const,
    continued: false,
  }));
}
