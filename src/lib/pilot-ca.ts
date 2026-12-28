import { SOCIAL_CONTRIBUTION_RATE } from "@/lib/pilot-fixed-charges";
import { supabase } from "@/integrations/supabase/client";
import { effectiveCategory } from "@/lib/pilot-ca-designation";
import { fetchAllCaRows } from "@/lib/pilot-ca-fetch";
import type { InterventionKind } from "@/lib/pilot-sale-time";
import { hoursCounted, revenueCounted } from "@/lib/pilot-sale-accounting";
import { keepRealizedYearMonth, type AsOfOptions } from "@/lib/pilot-realized";

export {
  INTERVENTION_KINDS,
  INTERVENTION_KIND_META,
  interventionKind,
} from "@/lib/pilot-sale-time";
export type { InterventionKind } from "@/lib/pilot-sale-time";

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Non authentifié");
  return data.user.id;
}

export type CaKind = "vente" | "charge" | "remuneration";

export type CaCategory = "AP" | "SAP" | "CEEV" | "Conseil" | "Autre";
export const CA_CATEGORIES: CaCategory[] = ["AP", "SAP", "CEEV", "Conseil", "Autre"];
export const CATEGORY_LABELS: Record<CaCategory, string> = {
  AP: "AP",
  SAP: "SAP",
  CEEV: "CEEV",
  Conseil: "Conseil",
  Autre: "Autre",
};

export type MatchStatusValue =
  | "en_attente"
  | "validation"
  | "rattachee"
  | "creee"
  | "non_identifie"
  | "non_applicable"
  | "sans_fiche";

export type SaleStatusValue = "planifie" | "realise" | "regle" | "particulier";

export interface CaEntry {
  id: string;
  user_id: string;
  year: number;
  month: number; // 1-12
  kind: CaKind;
  designation: string | null;
  category: CaCategory | null;
  amount_ht: number;
  hours: number | null;
  is_fixed: boolean;
  position: number;
  note: string | null;
  client_id: string | null;
  /** Charge qualifiée d'investissement : suivie à part, hors charges d'exploitation. */
  is_investment?: boolean | null;
  /** Type d'intervention saisi sur la ligne de vente (interne / sst). */
  intervention_type?: InterventionKind | null;
  intervention_date?: string | null;
  /**
   * Montant net saisi, conservé à part quand la ligne stocke un montant majoré
   * (rémunération : amount_ht = net + cotisations). Permet une ressaisie sans
   * dérive d'arrondi.
   */
  net_amount_ht?: number | null;
  match_status?: MatchStatusValue | null;
  /** Mission SST rattachée à la ligne de charge (rapprochement SST). */
  subcontractor_mission_id?: string | null;
  /** Qualification SST : autonome (prestataire seul) ou chantier. null = à qualifier. */
  sst_mode?: "autonome" | "accompagnee" | null;
  sale_status?: SaleStatusValue;
  /** Classification de charge utilisée par la page Chiffre d'affaires. */
  charge_category?: string | null;
  charge_class?: "fixe" | "variable" | "a_classer" | null;
  /** Date comptable de la ligne, quand elle est connue (borne au jour près). */
  entry_date?: string | null;
  created_at: string;
  updated_at: string;
}

export type CaEntryInput = {
  year: number;
  month: number;
  kind: CaKind;
  designation?: string | null;
  category?: CaCategory | null;
  amount_ht?: number;
  net_amount_ht?: number | null;
  hours?: number | null;
  is_fixed?: boolean;
  note?: string | null;
  position?: number;
  client_id?: string | null;
  intervention_type?: InterventionKind | null;
  charge_category?: string | null;
  charge_class?: "fixe" | "variable" | "a_classer" | null;
  is_investment?: boolean | null;
  match_status?: MatchStatusValue | null;
  subcontractor_mission_id?: string | null;
  sst_mode?: "autonome" | "accompagnee" | null;
};

/**
 * Première période concernée par la majoration de la rémunération
 * (net + cotisations stocké sur la ligne) : août 2026. Les mois antérieurs
 * restent strictement inchangés.
 */
export const REMUNERATION_GROSS_FROM = { year: 2026, month: 8 } as const;

/**
 * Première année où la rémunération est saisie en net et ses cotisations
 * sont suivies à part, sous forme de ligne « Charges sociales » (comptée dans
 * les charges de l'entreprise). Aucune majoration à partir de cette date.
 */
export const REMUNERATION_SOCIAL_SPLIT_FROM_YEAR = 2027;
export const SOCIAL_CHARGES_CATEGORY = "Charges sociales";

/** true à partir de 2027 : rémunération nette + ligne « Charges sociales » séparée. */
export function isRemunerationSocialSplit(year: number): boolean {
  return year >= REMUNERATION_SOCIAL_SPLIT_FROM_YEAR;
}

/** true si la ligne de rémunération de ce mois stocke le total majoré (août 2026 à 2026). */
export function isRemunerationGrossed(year: number, month: number): boolean {
  if (isRemunerationSocialSplit(year)) return false;
  if (year !== REMUNERATION_GROSS_FROM.year) return year > REMUNERATION_GROSS_FROM.year;
  return month >= REMUNERATION_GROSS_FROM.month;
}

/** Montant des charges sociales d'un net de rémunération (cotisations à 45 %). */
export function socialChargesFor(net: number): number {
  const n = Number.isFinite(net) && net > 0 ? net : 0;
  return Math.round(n * SOCIAL_CONTRIBUTION_RATE * 100) / 100;
}

export async function listCaEntries(year: number): Promise<CaEntry[]> {
  return fetchAllCaRows<CaEntry>("*", { year }, [
    { column: "month", ascending: true },
    { column: "position", ascending: true },
    { column: "created_at", ascending: true },
  ]);
}

export async function createCaEntry(input: CaEntryInput): Promise<CaEntry> {
  const user_id = await uid();
  const { data, error } = await supabase
    .from("pilot_ca_entries")
    .insert({ amount_ht: 0, ...input, user_id } as never)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as CaEntry;
}

export async function updateCaEntry(id: string, input: Partial<CaEntryInput>): Promise<void> {
  const { error } = await supabase
    .from("pilot_ca_entries")
    .update(input as never)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteCaEntry(id: string): Promise<void> {
  const { error } = await supabase.from("pilot_ca_entries").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Constantes fidèles au tableur ----------
export const TVA_RATE = 0.2; // Coef TVA 1.2
export const COEF_ASAP = 1.07; // Coef ASAP

export const MONTH_NAMES = [
  "Janvier",
  "Février",
  "Mars",
  "Avril",
  "Mai",
  "Juin",
  "Juillet",
  "Août",
  "Septembre",
  "Octobre",
  "Novembre",
  "Décembre",
];

export const QUARTER_OF = (m: number) => Math.ceil(m / 3); // m 1-12

// ---------- Calculs mensuels ----------
export type MonthTotals = {
  month: number;
  ventesHt: number;
  ventesTtc: number;
  chargesHt: number;
  remuneration: number;
  benefice: number; // CA HT − charges HT (tableau Charges seul, hors investissements)
  hours: number;
  tauxHoraire: number;
};

/**
 * Totaux d'un mois. Périmètre temporel central : « à date » par défaut
 * (aucune ligne postérieure au jour de consultation), « exercice complet »
 * uniquement sur choix explicite de l'utilisateur.
 */
/** Première année où la rémunération nette du dirigeant est déduite du bénéfice. */
export const REMUNERATION_DEDUCTIBLE_FROM_YEAR = 2027;

/** Montant net d'une ligne de rémunération (net_amount_ht si renseigné, sinon amount_ht). */
export function remunerationNetHt(e: Pick<CaEntry, "amount_ht" | "net_amount_ht">): number {
  const net = e.net_amount_ht;
  return Number(net ?? e.amount_ht) || 0;
}

export function monthTotals(entries: CaEntry[], month: number, options?: AsOfOptions): MonthTotals {
  const monthRows = entries.filter((e) => e.month === month);
  // Ventes : bornées par le périmètre (à date = mois écoulés seulement, et seules
  // les ventes « Réglé » / « Cas particulier » comptent dans le CA).
  const ventes = monthRows.filter(
    (e) =>
      e.kind === "vente" &&
      keepRealizedYearMonth(
        { year: Number(e.year), month: Number(e.month), entry_date: e.entry_date },
        options,
      ),
  );
  // Charges et rémunération : toutes les saisies du mois comptent, y compris à date
  // sur des mois à venir (charges de l'exercice déjà saisies).
  // Périmètre identique au moteur analytique : charges d'exploitation seules
  // (les investissements qualifiés sont suivis à part, jamais dans le bénéfice).
  const charges = monthRows.filter((e) => e.kind === "charge" && !e.is_investment);
  const remu = monthRows.filter((e) => e.kind === "remuneration");
  // Comptabilisation : CA à partir de 🟢 Réglé, Temps dès 🟠 Facturé.
  const ventesHt = ventes.reduce(
    (s, e) => s + (revenueCounted(e.sale_status, options) ? e.amount_ht || 0 : 0),
    0,
  );
  // Dès 2027 : la rémunération nette du dirigeant est une charge déductible
  // (les charges sociales liées sont saisies à part, en charges). Avant 2027 :
  // affichée à part, jamais déduite (règle des exercices précédents).
  const remuneration = remu.reduce((s, e) => s + (e.amount_ht || 0), 0);
  const remuDeductible = remu
    .filter((e) => Number(e.year) >= REMUNERATION_DEDUCTIBLE_FROM_YEAR)
    .reduce((s, e) => s + (remunerationNetHt(e) || 0), 0);
  const chargesHt = charges.reduce((s, e) => s + (e.amount_ht || 0), 0) + remuDeductible;
  const hours = ventes.reduce((s, e) => s + (hoursCounted(e.sale_status) ? e.hours || 0 : 0), 0);
  return {
    month,
    ventesHt,
    ventesTtc: ventesHt * (1 + TVA_RATE),
    chargesHt,
    remuneration,
    benefice: ventesHt - chargesHt,
    hours,
    tauxHoraire: hours > 0 ? ventesHt / hours : 0,
  };
}

export type YearTotals = {
  ventesHt: number;
  ventesTtc: number;
  chargesHt: number;
  benefice: number;
  hours: number;
  months: MonthTotals[];
};

export function yearTotals(entries: CaEntry[], options?: AsOfOptions): YearTotals {
  const months = Array.from({ length: 12 }, (_, i) => monthTotals(entries, i + 1, options));
  return {
    ventesHt: months.reduce((s, m) => s + m.ventesHt, 0),
    ventesTtc: months.reduce((s, m) => s + m.ventesTtc, 0),
    chargesHt: months.reduce((s, m) => s + m.chargesHt, 0),
    benefice: months.reduce((s, m) => s + m.benefice, 0),
    hours: months.reduce((s, m) => s + m.hours, 0),
    months,
  };
}

// ---------- Répartition des ventes par type de chantier ----------
export type CategoryTotal = { category: CaCategory; ht: number; hours: number };

export function categoryTotals(
  entries: CaEntry[],
  month?: number,
  options?: AsOfOptions,
): CategoryTotal[] {
  const ventes = entries.filter((e) => e.kind === "vente" && (month == null || e.month === month));
  return CA_CATEGORIES.map((category) => {
    const rows = ventes.filter((e) => effectiveCategory(e.designation, e.category) === category);
    return {
      category,
      ht: rows.reduce(
        (s, e) => s + (revenueCounted(e.sale_status, options) ? e.amount_ht || 0 : 0),
        0,
      ),
      hours: rows.reduce((s, e) => s + (hoursCounted(e.sale_status) ? e.hours || 0 : 0), 0),
    };
  }).filter((c) => c.ht > 0 || c.hours > 0);
}

// ---------- Calculateurs (convertisseurs du tableur) ----------
export function calcHtToTtc(ht: number) {
  return { ttc: ht * (1 + TVA_RATE), tva: ht * TVA_RATE };
}

export function calcTtcToHt(ttc: number) {
  return { ht: ttc / (1 + TVA_RATE), tva: ttc - ttc / (1 + TVA_RATE) };
}

export function calcDechetterie(kg: number, prixTonne: number) {
  return { cout: (kg / 1000) * prixTonne };
}

export function calcSap(ttcFacture: number) {
  const tva = ttcFacture - ttcFacture / (1 + TVA_RATE);
  const montantReverse = ttcFacture / COEF_ASAP;
  const htDeduit = (ttcFacture - tva) / COEF_ASAP;
  const htReverse = ttcFacture / COEF_ASAP / (1 + TVA_RATE);
  return { tva, montantReverse, htDeduit, htReverse };
}

export function calcRemise(initial: number, pct: number) {
  const remise = (initial * pct) / 100;
  return { remise, net: initial - remise };
}

/** Taux de TVA proposés pour le montant remisé. */
export const REMISE_VAT_RATES = [0.1, 0.2] as const;

/**
 * Montant remisé : la somme de départ et la remise sont TTC ; on sort le prix HT remisé
 * au taux de TVA choisi (10 % ou 20 %).
 */
export function calcRemiseHt(initialTtc: number, pct: number, vatRate: number) {
  const remise = (initialTtc * pct) / 100;
  const netTtc = initialTtc - remise;
  const ht = netTtc / (1 + vatRate);
  return { remise, netTtc, ht, tva: netTtc - ht };
}
