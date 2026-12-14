/**
 * Positionnement stratégique des clients — onglet « Positionnement » du module Pilotage.
 *
 * Module pur (aucun accès réseau, aucun composant) : il croise la rentabilité horaire
 * déjà calculée par `analyzeTimeValue` (source unique des règles Temps ↔ valeur) avec
 * un score de fidélité calculé à partir des ventes réellement enregistrées.
 *
 * Règles :
 * - Rien n'est inventé : un client sans temps réel ou sans rentabilité calculable est
 *   classé « non classé » avec la raison affichée.
 * - Les pondérations du score de fidélité sont des valeurs de départ, à valider.
 */
import type { ClientTimeValue } from "@/lib/pilot-time-value";

/** Valeurs de départ du score de fidélité — à valider avant mise en production. */
export const FIDELITY_WEIGHTS = {
  /** Part du score liée au nombre d'exercices distincts avec au moins une vente. */
  recurrence: 0.5,
  /** Part du score liée au nombre total de ventes enregistrées. */
  volume: 0.5,
} as const;

/** Plafonds au-delà desquels un client est considéré pleinement fidèle sur ce critère. */
export const FIDELITY_CAPS = { years: 3, sales: 5 } as const;

/** Seuil à partir duquel un client est « fidèle » (axe Y). */
export const FIDELITY_THRESHOLD = 50;

export type PositioningQuadrant =
  | "cultiver"
  | "fideliser"
  | "optimiser"
  | "requalifier"
  | "non_classe";

export const POSITIONING_META: Record<
  PositioningQuadrant,
  { label: string; action: string; badge: string }
> = {
  cultiver: {
    label: "À cultiver",
    action: "Rentable et fidèle : proposer l'entretien ou la suite des chantiers.",
    badge: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  fideliser: {
    label: "À fidéliser",
    action: "Rentable mais peu récurrent : transformer le chantier en relation durable.",
    badge: "border-sky-200 bg-sky-50 text-sky-700",
  },
  optimiser: {
    label: "À optimiser",
    action: "Fidèle mais sous la cible horaire : revoir tarification ou périmètre.",
    badge: "border-amber-200 bg-amber-50 text-amber-700",
  },
  requalifier: {
    label: "À requalifier",
    action: "Sous la cible et peu récurrent : limiter le temps commercial ou décliner.",
    badge: "border-red-200 bg-red-50 text-red-700",
  },
  non_classe: {
    label: "Non classé",
    action: "Données insuffisantes pour un positionnement fiable.",
    badge: "border-border bg-muted text-muted-foreground",
  },
};

export interface PositioningEntryLike {
  client_id: string | null;
  entry_date: string;
}

export interface ClientPositioning {
  clientId: string;
  name: string;
  caHt: number;
  hours: number;
  /** Rentabilité horaire utilisée (résultat/h si disponible, sinon CA/h). */
  rate: number | null;
  yearsActive: number;
  salesCount: number;
  /** Score de fidélité 0–100, null si aucune vente. */
  fidelity: number | null;
  quadrant: PositioningQuadrant;
  /** Raison lisible du classement (affichée à l'écran). */
  reason: string;
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

/** Score de fidélité 0–100 à partir des exercices actifs et du nombre de ventes. */
export function fidelityScore(yearsActive: number, salesCount: number): number | null {
  if (salesCount <= 0) return null;
  const recurrence = clamp01(yearsActive / FIDELITY_CAPS.years);
  const volume = clamp01(salesCount / FIDELITY_CAPS.sales);
  const score = (recurrence * FIDELITY_WEIGHTS.recurrence + volume * FIDELITY_WEIGHTS.volume) * 100;
  return Math.round(score);
}

/**
 * Classe chaque client selon sa rentabilité horaire (axe X, cible de l'entreprise)
 * et sa fidélité (axe Y).
 */
export function classifyPositioning(params: {
  rows: ClientTimeValue[];
  entries: PositioningEntryLike[];
  targetHourlyRate: number;
}): ClientPositioning[] {
  const { rows, entries, targetHourlyRate } = params;

  const yearsByClient = new Map<string, Set<number>>();
  const salesByClient = new Map<string, number>();
  for (const e of entries) {
    if (!e.client_id) continue;
    const year = new Date(e.entry_date).getFullYear();
    if (!Number.isFinite(year)) continue;
    if (!yearsByClient.has(e.client_id)) yearsByClient.set(e.client_id, new Set());
    yearsByClient.get(e.client_id)!.add(year);
    salesByClient.set(e.client_id, (salesByClient.get(e.client_id) ?? 0) + 1);
  }

  return rows.map((r) => {
    const yearsActive = yearsByClient.get(r.clientId)?.size ?? 0;
    const salesCount = salesByClient.get(r.clientId) ?? 0;
    const fidelity = fidelityScore(yearsActive, salesCount);
    const rate = r.resultPerHour ?? r.caPerHour ?? null;
    const base = {
      clientId: r.clientId,
      name: r.name,
      caHt: r.caHt,
      hours: r.hours,
      rate,
      yearsActive,
      salesCount,
      fidelity,
    };

    if (r.hoursBasis !== "reelles" || r.hours <= 0 || r.caHt <= 0 || rate == null) {
      return {
        ...base,
        quadrant: "non_classe" as const,
        reason: "Temps réel ou rentabilité horaire non calculable",
      };
    }
    if (fidelity == null) {
      return {
        ...base,
        quadrant: "non_classe" as const,
        reason: "Aucune vente enregistrée pour mesurer la fidélité",
      };
    }

    const profitable = rate >= targetHourlyRate;
    const loyal = fidelity >= FIDELITY_THRESHOLD;
    const quadrant: PositioningQuadrant = profitable
      ? loyal
        ? "cultiver"
        : "fideliser"
      : loyal
        ? "optimiser"
        : "requalifier";

    return {
      ...base,
      quadrant,
      reason: `${profitable ? "Au-dessus" : "Sous"} la cible de ${Math.round(targetHourlyRate)} €/h ; fidélité ${fidelity}/100`,
    };
  });
}

/** Synthèse par quadrant : nombre de clients et CA HT. */
export function summarizePositioning(
  rows: ClientPositioning[],
): Record<PositioningQuadrant, { count: number; caHt: number }> {
  const out = {
    cultiver: { count: 0, caHt: 0 },
    fideliser: { count: 0, caHt: 0 },
    optimiser: { count: 0, caHt: 0 },
    requalifier: { count: 0, caHt: 0 },
    non_classe: { count: 0, caHt: 0 },
  };
  for (const r of rows) {
    out[r.quadrant].count += 1;
    out[r.quadrant].caHt += r.caHt;
  }
  return out;
}
