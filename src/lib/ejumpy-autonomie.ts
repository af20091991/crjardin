// E-Jumpy — autonomie : calcul par segment.
// Règles du cahier : calcul avec la capacité utile CONFIRMÉE (jamais la nominale),
// réserve de sécurité configurable (15 % proposé), hypothèses explicites.
// Aucune constante de consommation ou de capacité n'est codée ici : elles sont fournies par l'appelant,
// avec leur provenance.

export const DEFAULT_SAFETY_RESERVE_PCT = 15;

export interface SegmentInput {
  distanceKm: number;
  /** Consommation de référence, kWh/100 km. Doit venir d'une mesure ou d'une estimation étiquetée. */
  consumptionKwhPer100Km: number;
  /** Batterie au départ du segment, kWh. */
  batteryStartKwh: number;
  /** Capacité utile CONFIRMÉE, kWh. null si non confirmée. */
  usableCapacityKwh: number | null;
  /** Réserve de sécurité en % de la capacité utile. */
  safetyReservePct: number;
}

export type SegmentStatus =
  | "suffisant"
  | "energie_insuffisante"
  | "donnees_insuffisantes"
  | "entree_invalide";

export interface SegmentResult {
  status: SegmentStatus;
  /** Présent uniquement si status = suffisant ou energie_insuffisante. */
  energyKwh: number | null;
  batteryEndKwh: number | null;
  batteryEndPct: number | null;
  reserveKwh: number | null;
  /** Marge au-delà de la réserve, kWh (négative si la réserve n'est pas respectée). */
  marginKwh: number | null;
  /** Énergie à ajouter pour atteindre la réserve, kWh (0 si déjà suffisant). */
  rechargeNeededKwh: number | null;
  /** Champs manquants ou invalides, pour affichage explicite. */
  issues: string[];
}

const EMPTY: Omit<SegmentResult, "status" | "issues"> = {
  energyKwh: null,
  batteryEndKwh: null,
  batteryEndPct: null,
  reserveKwh: null,
  marginKwh: null,
  rechargeNeededKwh: null,
};

function isFiniteNumber(x: unknown): x is number {
  return typeof x === "number" && Number.isFinite(x);
}

/** Calcule un segment. Retourne un statut explicite plutôt que de lever une erreur. */
export function computeSegment(input: SegmentInput): SegmentResult {
  const issues: string[] = [];

  if (!isFiniteNumber(input.distanceKm) || input.distanceKm < 0) issues.push("distance");
  if (!isFiniteNumber(input.consumptionKwhPer100Km) || input.consumptionKwhPer100Km <= 0)
    issues.push("consommation");
  if (!isFiniteNumber(input.batteryStartKwh) || input.batteryStartKwh < 0)
    issues.push("batterie_depart");
  if (
    !isFiniteNumber(input.safetyReservePct) ||
    input.safetyReservePct < 0 ||
    input.safetyReservePct > 100
  )
    issues.push("reserve");
  if (issues.length > 0) return { ...EMPTY, status: "entree_invalide", issues };

  if (
    input.usableCapacityKwh === null ||
    !isFiniteNumber(input.usableCapacityKwh) ||
    input.usableCapacityKwh <= 0
  ) {
    return { ...EMPTY, status: "donnees_insuffisantes", issues: ["capacite_utile_non_confirmee"] };
  }

  const capacity = input.usableCapacityKwh;
  if (input.batteryStartKwh > capacity) {
    return { ...EMPTY, status: "entree_invalide", issues: ["batterie_depart_superieure_capacite"] };
  }

  const energyKwh = (input.distanceKm * input.consumptionKwhPer100Km) / 100;
  const rawEnd = input.batteryStartKwh - energyKwh;
  const batteryEndKwh = Math.max(0, rawEnd);
  const reserveKwh = (capacity * input.safetyReservePct) / 100;
  const marginKwh = batteryEndKwh - reserveKwh;
  const rechargeNeededKwh = Math.max(0, reserveKwh - batteryEndKwh);
  const batteryEndPct = (batteryEndKwh / capacity) * 100;

  return {
    status: rawEnd >= reserveKwh ? "suffisant" : "energie_insuffisante",
    energyKwh,
    batteryEndKwh,
    batteryEndPct,
    reserveKwh,
    marginKwh,
    rechargeNeededKwh,
    issues: [],
  };
}
