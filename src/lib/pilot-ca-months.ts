// Tableau des 12 mois de l'exercice pour la page Chiffre d'affaires.
//
// AUCUN filtrage n'est réimplémenté ici : les montants viennent de `monthTotals`
// (feuille Ventes/Charges) et l'éligibilité d'une ligne du filtre central
// `keepRealizedYearMonth` de `pilot-realized.ts` (source de vérité unique).
import {
  monthTotals,
  MONTH_NAMES,
  REMUNERATION_DEDUCTIBLE_FROM_YEAR,
  type CaEntry,
} from "@/lib/pilot-ca";
import { isRealizedMonth, keepRealizedYearMonth, type AsOfOptions } from "@/lib/pilot-realized";

/** Nature d'un mois : jamais « réalisé » pour une donnée future. */
export type MonthNature = "realise_a_date" | "saisi_futur" | "aucun";

export const MONTH_NATURE_LABELS: Record<MonthNature, string> = {
  realise_a_date: "Réalisé à date",
  saisi_futur: "Saisi — futur",
  aucun: "Aucun enregistrement",
};

export interface MonthlyCaRow {
  month: number;
  monthLabel: string;
  ventesHt: number;
  chargesHt: number;
  resultat: number;
  nature: MonthNature;
  rowCount: number;
  investissements: number;
}

export function monthResultLabel(nature: MonthNature): string {
  if (nature === "saisi_futur") return "Résultat estimé à partir des saisies existantes";
  if (nature === "aucun") return "Aucun enregistrement";
  return "Résultat réalisé à date";
}

/**
 * Construit les 12 lignes de l'exercice à partir des seules saisies existantes.
 * Aucun report, aucune extrapolation et aucune propagation de charge fixe.
 */
export function monthlyCaRows(
  entries: CaEntry[],
  year: number,
  options?: AsOfOptions,
): MonthlyCaRow[] {
  const now = options?.now ?? new Date();
  return Array.from({ length: 12 }, (_, i) => {
    const month = i + 1;
    const t = monthTotals(entries, month, options);
    const kept = entries.filter(
      (e) =>
        Number(e.month) === month &&
        ((e.kind === "vente" &&
          keepRealizedYearMonth(
            { year: Number(e.year), month: Number(e.month), entry_date: e.entry_date },
            options,
          )) ||
          (e.kind === "charge" && !e.is_investment) ||
          (e.kind === "remuneration" && Number(e.year) >= REMUNERATION_DEDUCTIBLE_FROM_YEAR)),
    );
    const investments = entries
      .filter(
        (e) =>
          e.kind === "charge" &&
          e.is_investment &&
          Number(e.month) === month &&
          keepRealizedYearMonth(
            { year: Number(e.year), month: Number(e.month), entry_date: e.entry_date },
            options,
          ),
      )
      .reduce((s, e) => s + (e.amount_ht || 0), 0);
    const chargesHt = kept.length === 0 ? 0 : t.chargesHt;
    const nature: MonthNature =
      kept.length === 0
        ? "aucun"
        : isRealizedMonth(year, month, now)
          ? "realise_a_date"
          : "saisi_futur";
    return {
      month,
      monthLabel: MONTH_NAMES[month - 1],
      ventesHt: kept.length === 0 ? 0 : t.ventesHt,
      chargesHt,
      resultat: kept.length === 0 ? 0 : t.ventesHt - chargesHt,
      nature,
      rowCount: kept.length,
      investissements: kept.length === 0 && investments === 0 ? 0 : investments,
    };
  });
}

export interface MonthlyCaTotals {
  ventesHt: number;
  chargesHt: number;
  resultat: number;
  rowCount: number;
  monthsWithData: number;
  monthsFuture: number;
  investissements: number;
}

export function monthlyCaTotals(rows: MonthlyCaRow[]): MonthlyCaTotals {
  return {
    ventesHt: rows.reduce((s, r) => s + r.ventesHt, 0),
    chargesHt: rows.reduce((s, r) => s + r.chargesHt, 0),
    resultat: rows.reduce((s, r) => s + r.resultat, 0),
    rowCount: rows.reduce((s, r) => s + r.rowCount, 0),
    monthsWithData: rows.filter((r) => r.nature !== "aucun").length,
    monthsFuture: rows.filter((r) => r.nature === "saisi_futur").length,
    investissements: rows.reduce((s, r) => s + r.investissements, 0),
  };
}
