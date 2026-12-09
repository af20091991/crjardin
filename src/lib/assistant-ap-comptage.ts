// Assistant AP — comptage des fournitures d'un devis en texte libre (hors tableau PP).
// Logique pure, sans accès réseau. Règles validées par l'utilisateur :
//   - même terme et même unité → quantités additionnées (le détail des lignes d'origine est gardé) ;
//   - termes différents ou unités différentes → fournitures distinctes, sans conversion d'unités ;
//   - végétaux : une ligne par espèce, chacune avec sa quantité (prix d'achat et de revente propres).
import { normKey, normText, type QuoteLine } from "@/lib/assistant-ap-catalogue";

const QTY_RE = /^\s*(\d+(?:[.,]\d+)?)\s*(.*)$/;

export interface ParsedQuantity {
  /** Nombre en tête de quantité (« 9,5 m³ » → 9.5), ou null si absent. */
  value: number | null;
  /** Unité telle qu'écrite (« m³ », « godets »), sans espaces superflus. */
  unit: string;
}

/** Unité de comparaison : sans accents, minuscules, pluriel retiré (« sacs » = « sac »). */
function unitKey(rawUnit: string): string {
  const base = normText(rawUnit).replace(/\s+/g, " ").trim();
  return base.length > 2 && base.endsWith("s") ? base.slice(0, -1) : base;
}

export function parseQuantity(quantity: string | null): ParsedQuantity & { key: string } {
  if (!quantity || !quantity.trim()) return { value: null, unit: "", key: "" };
  const m = quantity.match(QTY_RE);
  if (!m) return { value: null, unit: quantity.trim(), key: unitKey(quantity) };
  const rawUnit = m[2].trim();
  return {
    value: Number(m[1].replace(",", ".")),
    unit: rawUnit,
    key: unitKey(rawUnit),
  };
}

function formatNumber(value: number): string {
  const rounded = Number(value.toFixed(3));
  return Number.isInteger(rounded) ? String(rounded) : String(rounded).replace(".", ",");
}

interface Occurrence {
  quantity: string | null;
  value: number | null;
}

interface Group {
  first: QuoteLine;
  unit: string;
  occurrences: Occurrence[];
}

/**
 * Regroupe les lignes d'un devis texte : une fourniture par couple (terme, unité).
 * Une fourniture citée une seule fois est renvoyée telle quelle.
 */
export function countSupplies(lines: QuoteLine[]): QuoteLine[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const parsed = parseQuantity(line.quantity);
    const term = normKey(line.item) || normText(line.item);
    const key = `${term}|${parsed.key}`;
    const group = groups.get(key);
    const occurrence = { quantity: line.quantity, value: parsed.value };
    if (group) group.occurrences.push(occurrence);
    else groups.set(key, { first: line, unit: parsed.unit, occurrences: [occurrence] });
  }

  const out: QuoteLine[] = [];
  for (const group of groups.values()) {
    const { first, occurrences, unit } = group;
    if (occurrences.length === 1) {
      out.push(first);
      continue;
    }
    const numeric = occurrences.every((o) => o.value !== null);
    const total = numeric
      ? occurrences.reduce((sum, o) => sum + (o.value ?? 0), 0)
      : null;
    const quantity =
      total !== null ? [formatNumber(total), unit].filter(Boolean).join(" ") : first.quantity;
    const detail = occurrences.map((o) => o.quantity ?? "sans quantité").join(" + ");
    out.push({
      ...first,
      quantity,
      comment: `Comptage : ${detail} (${occurrences.length} mentions du devis)`,
    });
  }
  return out;
}
