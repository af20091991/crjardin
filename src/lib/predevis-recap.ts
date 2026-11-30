// Pré-devis — récapitulatif d'un poste avant enregistrement (pur).
// Même règles que l'enregistrement : la saisie manuelle prime sur l'achat détecté,
// et ce qui est affiché est ce qui sera enregistré.
import { lineFinance, uniqueSupplierPurchase, type StoredLine } from "./predevis-lines";
import { posteFinance, type PosteFinance } from "./predevis-finance";
import { clientBlock } from "./predevis-client-block";
import type { PosteRemiseInfo } from "./predevis-remise";

/** Valeurs saisies à la main, par ligne (clé = quoteRowKey). Absentes = non saisies. */
export type ManualFields = {
  quantity?: number;
  pau?: number;
  multiplier?: number;
  cost?: number;
  pu?: number;
  ht?: number;
  ttc?: number;
};
export type ManualValues = Record<string, ManualFields>;

/** Montants d'origine d'une ligne (lus dans le PDF ou enregistrés). */
export type AmountBase = {
  quantity: number | null;
  pu: number | null;
  ht: number | null;
  ttc: number | null;
};
export type AmountField = "quantity" | "pu" | "ht" | "ttc";

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Saisie d'un montant : les colonnes liées se recalculent.
 * - quantité ou PU modifiés : HT = quantité × PU ;
 * - HT modifié : PU = HT ÷ quantité ;
 * - TTC modifié : HT = TTC ÷ taux de TVA de la ligne ;
 * - HT ou TTC recalculés : TTC = HT × taux de TVA de la ligne (taux du PDF, sinon celui des montants saisis).
 * Une valeur non calculable n'est pas inventée : elle reste comme elle était.
 */
export function cascadeAmounts(
  base: AmountBase,
  cur: ManualFields,
  field: AmountField,
  value: number | undefined,
): ManualFields {
  const set: AmountBase = {
    quantity: cur.quantity ?? base.quantity,
    pu: cur.pu ?? base.pu,
    ht: cur.ht ?? base.ht,
    ttc: cur.ttc ?? base.ttc,
  };
  set[field] = value ?? null;

  const ratio =
    base.ht && base.ttc && base.ht > 0
      ? base.ttc / base.ht
      : set.ht && set.ttc && set.ht > 0
        ? set.ttc / set.ht
        : null;
  const q = set.quantity;

  if (field === "quantity" || field === "pu") {
    if (q != null && set.pu != null) set.ht = round2(q * set.pu);
  } else if (field === "ht") {
    if (q && set.ht != null) set.pu = round2(set.ht / q);
  } else if (field === "ttc") {
    if (ratio && set.ttc != null) set.ht = round2(set.ttc / ratio);
    if (q && set.ht != null) set.pu = round2(set.ht / q);
  }
  if (field !== "ttc" && ratio && set.ht != null) set.ttc = round2(set.ht * ratio);

  const out: ManualFields = { ...cur };
  for (const f of ["quantity", "pu", "ht", "ttc"] as const) {
    const v = set[f];
    if (v == null) delete out[f];
    else out[f] = v;
  }
  return out;
}

/** En-tête et sous-totaux saisis à la main à l'import (absents = valeurs du PDF). */
export type ManualHeader = {
  title?: string;
  /** null = effacé. */
  totalHtDeclared?: number | null;
  /** Par numéro de poste ; null = effacé. */
  subtotals?: Record<number, number | null>;
  /** Coût de sous-traitance par poste (HT) ; null = non saisi. */
  sst?: Record<number, number | null>;
};

export type RecapRow = {
  key: string;
  kind: "fourniture" | "mo";
  designation: string;
  quantity: number | null;
  ht: number | null;
  ttc: number | null;
  /** Unité du catalogue si la ligne est rattachée, sinon null. */
  unit: string | null;
  /** Achat détecté automatiquement (null = aucun achat appliqué). */
  purchase: ReturnType<typeof uniqueSupplierPurchase>;
};

export type MissingField = {
  key: string;
  field: keyof ManualFields;
  label: string;
};

/** Champs d'achat à écrire pour une ligne : la saisie manuelle prime sur l'achat détecté. */
export function manualLineFields(
  kind: "fourniture" | "mo",
  m: ManualFields | undefined,
): Record<string, number | string> {
  const out: Record<string, number | string> = {};
  if (!m) return out;
  if (m.quantity != null) out.quantity = m.quantity;
  if (m.pu != null) out.pu_ht = m.pu;
  if (m.ht != null) out.ht = m.ht;
  if (m.ttc != null) out.ttc = m.ttc;
  if (kind === "mo") {
    if (m.cost != null) out.manual_cost_ht = m.cost;
    return out;
  }
  if (m.pau != null) {
    out.pau_ht_applied = m.pau;
    out.cost_status = "connu";
    // Un PAU saisi à la main vaut pour la quantité du devis : multiplicateur 1 (sauf unité saisie ensuite).
    out.unit_multiplier = 1;
    out.unit_status = "ok";
  }
  if (m.multiplier != null) {
    out.unit_multiplier = m.multiplier;
    out.unit_status = "ok";
  }
  return out;
}

/** Ligne telle qu'elle sera enregistrée, pour calculer les indicateurs avant écriture. */
export function previewStoredLine(row: RecapRow, m: ManualFields | undefined): StoredLine {
  const f: Record<string, unknown> = {
    ...(row.purchase ?? {}),
    ...manualLineFields(row.kind, m),
  };
  const pau = (f.pau_ht_applied as number | undefined) ?? null;
  // Un PAU connu vaut multiplicateur 1 tant qu'aucune autre unité n'est saisie.
  const unitMultiplier = (f.unit_multiplier as number | undefined) ?? (pau != null ? 1 : null);
  return {
    kind: row.kind,
    quantity: (f.quantity as number | undefined) ?? row.quantity,
    ht: (f.ht as number | undefined) ?? row.ht,
    ttc: (f.ttc as number | undefined) ?? row.ttc,
    pau_ht_applied: (f.pau_ht_applied as number | undefined) ?? null,
    cost_status: (f.cost_status as StoredLine["cost_status"] | undefined) ?? "manquant",
    unit_status:
      (f.unit_status as StoredLine["unit_status"] | undefined) ??
      (pau != null ? "ok" : "non_verifiee"),
    unit_multiplier: unitMultiplier,
    // Main-d'œuvre sans coût saisi : 0 € sur cet écran (règle validée), jamais une donnée manquante.
    manual_cost_ht: (f.manual_cost_ht as number | undefined) ?? (row.kind === "mo" ? 0 : null),
    zero_cost_reason: null,
  };
}

/** Indicateurs du poste, calculés comme à l'enregistrement. */
export function posteRecap(
  rows: RecapRow[],
  manual: ManualValues,
  sstCostHt?: number | null,
): PosteFinance {
  return posteFinance(
    rows.map((r) => lineFinance(previewStoredLine(r, manual[r.key]))),
    { acceptZeroMo: true, sstCostHt },
  );
}

/** Indicateurs d'un poste enregistré : mêmes règles que l'écran (main-d'œuvre sans coût = 0 €). */
export function storedPosteRecap(lines: StoredLine[], sstCostHt?: number | null): PosteFinance {
  return posteFinance(
    lines.map((l) => {
      // Lignes enregistrées sans multiplicateur : un PAU connu vaut 1 (règle non bloquante).
      const withUnit =
        l.pau_ht_applied != null && l.unit_multiplier == null
          ? { ...l, unit_multiplier: 1, unit_status: "ok" as const }
          : l;
      return lineFinance(
        withUnit.kind === "mo" && withUnit.manual_cost_ht == null
          ? { ...withUnit, manual_cost_ht: 0 }
          : withUnit,
      );
    }),
    { acceptZeroMo: true, sstCostHt },
  );
}

/** Informations manquantes, avec le champ à saisir. Une valeur absente n'est jamais remplacée par 0. */
export function missingFields(_rows: RecapRow[], _manual: ManualValues): MissingField[] {
  // Aucun champ ne bloque le calcul : le PAU se saisit dans la ligne, et le multiplicateur vaut 1 par défaut.
  return [];
}

/** Complément d'unité quand un PAU est saisi sur une ligne enregistrée : multiplicateur 1 si aucun. */
export function pauCompletionFields(currentMultiplier: number | null | undefined): {
  unit_multiplier: number;
  unit_status: "ok";
} {
  return { unit_multiplier: currentMultiplier ?? 1, unit_status: "ok" };
}

/** Texte client d'un poste : une ligne par article, sans prix ni marge ; la remise s'y ajoute. */
export function posteClientText(rows: RecapRow[], remise: PosteRemiseInfo | null = null): string {
  return clientBlock(
    rows.map((r) => ({
      kind: r.kind,
      designation: r.designation,
      clientDescription: null,
      quantity: r.quantity,
      unit: r.unit,
    })),
    remise?.total ? { labels: remise.labels, amountHt: remise.total.amountHt } : null,
  );
}

/** Valeurs proposées à l'import, modifiables : main-d'œuvre à 0 €, article « Mise en Bigbag » à 10 € HT. */
const BIGBAG_RE = /mise en big\s*-?\s*bag/i;
export const BIGBAG_UNIT_PRICE_HT = 10;

export function defaultManualValues(
  rows: Array<{
    key: string;
    kind: "fourniture" | "mo";
    designation: string;
    quantity: number | null;
    pu: number | null;
    ht: number | null;
    ttc: number | null;
  }>,
): ManualValues {
  const out: ManualValues = {};
  for (const r of rows) {
    if (r.kind === "mo") out[r.key] = { cost: 0 };
    if (BIGBAG_RE.test(r.designation)) {
      out[r.key] = {
        ...(out[r.key] ?? {}),
        ...cascadeAmounts(
          { quantity: r.quantity, pu: r.pu, ht: r.ht, ttc: r.ttc },
          {},
          "pu",
          BIGBAG_UNIT_PRICE_HT,
        ),
      };
    }
  }
  return out;
}
