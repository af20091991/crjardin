// Contrat « indisponible ≠ zéro » du module Site web (docs/site-web-module-roadmap.md).
// Une valeur absente, non numérique ou non finie devient `null` ; elle n'est jamais remplacée par 0.

/** Convertit une valeur brute (nombre ou chaîne numérique) en nombre fini, sinon `null`. */
export function metricValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const value = typeof raw === "number" ? raw : Number(raw);
  return Number.isFinite(value) ? value : null;
}

/** Somme des valeurs disponibles ; `null` si aucune ligne ne porte la mesure. */
export function sumMetric<T>(rows: readonly T[], pick: (row: T) => unknown): number | null {
  let total: number | null = null;
  for (const row of rows) {
    const value = metricValue(pick(row));
    if (value !== null) total = (total ?? 0) + value;
  }
  return total;
}

/** Pondération par les impressions : seules les lignes avec position ET impressions comptent. */
export function weightedPosition<T>(
  rows: readonly T[],
  pick: (row: T) => { position: unknown; impressions: unknown },
): number | null {
  let weighted = 0;
  let weight = 0;
  for (const row of rows) {
    const { position, impressions } = pick(row);
    const p = metricValue(position);
    const i = metricValue(impressions);
    if (p === null || i === null || i <= 0) continue;
    weighted += p * i;
    weight += i;
  }
  return weight > 0 ? weighted / weight : null;
}

/** Ratio clics / impressions ; `null` sans impressions. */
export function ratio(clicks: number | null, impressions: number | null): number | null {
  if (clicks === null || impressions === null || impressions <= 0) return null;
  return clicks / impressions;
}

/** Somme de valeurs optionnelles ; `null` si aucune n'est disponible. */
export function sumDefined(...values: Array<unknown>): number | null {
  let total: number | null = null;
  for (const raw of values) {
    const value = metricValue(raw);
    if (value !== null) total = (total ?? 0) + value;
  }
  return total;
}

/**
 * Ligne de graphique : les mesures absentes sont omises (Recharts laisse alors un trou),
 * jamais remplacées par 0.
 */
export function compactRow(
  values: Record<string, unknown>,
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, raw] of Object.entries(values)) {
    const value = metricValue(raw);
    if (value !== null) out[key] = value;
  }
  return out;
}

/**
 * Règle unique d'opportunité SEO (feuille de route, onglet Actions) :
 * au moins 30 impressions, position ≤ 20 et CTR < 8 %. Une mesure absente exclut la requête.
 */
export function isSearchOpportunity(row: {
  impressions?: unknown;
  position?: unknown;
  ctr?: unknown;
}): boolean {
  const impressions = metricValue(row.impressions);
  const position = metricValue(row.position);
  const ctr = metricValue(row.ctr);
  return (
    impressions !== null &&
    position !== null &&
    ctr !== null &&
    impressions >= 30 &&
    position <= 20 &&
    ctr < 0.08
  );
}
