// Pré-devis — lignes de fournitures dérivées de l'extraction Assistant AP (logique pure).
// Lot 1 : conversion seule, sans effet sur l'import ni sur l'enregistrement.
import { normText, type QuoteLine } from "@/lib/assistant-ap-catalogue";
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

export interface PosteForGrouping {
  index: number;
  title: string | null;
  rows: { designation: string }[];
}

export interface FournitureGroup {
  /** Index du poste, ou null pour la fourniture sans poste identifié. */
  posteIndex: number | null;
  label: string;
  lines: QuoteLine[];
}

/** Rattache chaque fourniture au poste dont une ligne la désigne ; sinon, groupe « sans poste identifié ». */
export function groupFournituresByPoste(
  lines: QuoteLine[],
  postes: PosteForGrouping[],
): FournitureGroup[] {
  const groups = new Map<number | null, FournitureGroup>();
  const ensure = (posteIndex: number | null, label: string) => {
    if (!groups.has(posteIndex)) groups.set(posteIndex, { posteIndex, label, lines: [] });
    return groups.get(posteIndex)!;
  };
  for (const line of lines) {
    const needle = normText(line.item);
    const poste =
      needle.length >= 4
        ? postes.find((p) =>
            p.rows.some((r) => {
              const hay = normText(r.designation);
              return hay.length >= 4 && (hay.includes(needle) || needle.includes(hay));
            }),
          )
        : undefined;
    if (poste) {
      ensure(poste.index, `${poste.index}. ${poste.title ?? "sans titre"}`).lines.push(line);
    } else {
      ensure(null, "Fournitures sans poste identifié").lines.push(line);
    }
  }
  return [...groups.values()].sort(
    (a, b) =>
      (a.posteIndex ?? Number.POSITIVE_INFINITY) - (b.posteIndex ?? Number.POSITIVE_INFINITY),
  );
}
