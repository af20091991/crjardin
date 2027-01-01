// E-Jumpy — provenance, horodatage et fraîcheur des données.
// Règle du cahier : une estimation ne doit jamais être présentée comme une mesure.

export const PROVENANCES = [
  "mesuree",
  "recuperee",
  "calculee",
  "estimee",
  "indisponible",
  "perimee",
] as const;

export type Provenance = (typeof PROVENANCES)[number];

export const PROVENANCE_LABELS: Record<Provenance, string> = {
  mesuree: "Mesurée",
  recuperee: "Récupérée",
  calculee: "Calculée",
  estimee: "Estimée",
  indisponible: "Indisponible",
  perimee: "Périmée",
};

/** Une valeur toujours accompagnée de sa provenance. `value` est null si indisponible. */
export interface Sourced<T> {
  value: T | null;
  provenance: Provenance;
  source: string;
  observedAt: string | null; // ISO 8601
}

export type Freshness = "fraiche" | "perimee" | "inconnue";

/** Fraîcheur d'une observation, selon un âge maximal en heures. */
export function freshnessOf(
  observedAt: string | null,
  nowIso: string,
  maxAgeHours: number,
): Freshness {
  if (observedAt === null) return "inconnue";
  const observed = Date.parse(observedAt);
  const now = Date.parse(nowIso);
  if (Number.isNaN(observed) || Number.isNaN(now)) return "inconnue";
  if (observed > now) return "inconnue"; // horodatage dans le futur : incohérent
  const ageHours = (now - observed) / 3_600_000;
  return ageHours <= maxAgeHours ? "fraiche" : "perimee";
}

/**
 * Libellé d'affichage d'une valeur sourcée. La provenance est toujours visible.
 * Une valeur absente ou indisponible ne reçoit jamais de substitut silencieux.
 */
export function describeSourced<T>(item: Sourced<T>, format: (value: T) => string): string {
  if (item.value === null || item.provenance === "indisponible") {
    return `Indisponible (${item.source})`;
  }
  const when = item.observedAt ? ` — ${item.observedAt}` : "";
  return `${format(item.value)} — ${PROVENANCE_LABELS[item.provenance]} (${item.source})${when}`;
}

/** Vrai si la valeur peut être présentée comme une mesure réelle. */
export function isMeasurement(item: Sourced<unknown>): boolean {
  return item.provenance === "mesuree" || item.provenance === "recuperee";
}
