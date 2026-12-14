/**
 * Positionnement stratégique des clients — onglet « Positionnement » du module Pilotage.
 *
 * Les zones proviennent du calcul Temps ↔ valeur (`analyzeTimeValue`) : temps des
 * lignes de vente × taux horaire NET comparé à la cible nette. Ce module ne fait
 * que regrouper les clients par zone et agréger leur CA.
 */
import type { ClientTimeValue, ClientZone } from "@/lib/pilot-time-value";

export const POSITIONING_ZONE_ORDER: ClientZone[] = [
  "strategique",
  "a_developper",
  "a_optimiser",
  "chronophage",
  "non_classe",
];

export interface ZoneSummary {
  count: number;
  caHt: number;
}

export function summarizeByZone(rows: ClientTimeValue[]): Record<ClientZone, ZoneSummary> {
  const out = {
    strategique: { count: 0, caHt: 0 },
    a_developper: { count: 0, caHt: 0 },
    a_optimiser: { count: 0, caHt: 0 },
    chronophage: { count: 0, caHt: 0 },
    non_classe: { count: 0, caHt: 0 },
  } as Record<ClientZone, ZoneSummary>;
  for (const r of rows) {
    out[r.zone].count += 1;
    out[r.zone].caHt += r.caHt;
  }
  return out;
}

/** Raison affichée pour un client non classé. */
export function nonClassedReason(r: ClientTimeValue): string {
  if (r.hours <= 0) return "Aucun temps documenté sur ses ventes";
  if (r.resultPerHour == null) return "Taux horaire net non calculable (charges absentes)";
  return "Données insuffisantes";
}
