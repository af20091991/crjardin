// Règle de zone client — module sans dépendance (testable isolément).
import type { ClientZone } from "@/lib/pilot-time-value";

/**
 * Zone stratégique d'un client. Règle unique : axe temps = médiane des heures,
 * axe rentabilité = taux horaire NET (CA/h − charges/h) comparé à la cible NETTE.
 * Sans taux net calculable (pas de charges ou pas de temps), non classé.
 */
export function classifyClientZone(
  r: { hours: number; caHt: number; netRate: number | null },
  medHours: number,
  targetNetRate: number,
): ClientZone {
  if (r.hours <= 0 || r.caHt <= 0 || r.netRate == null || targetNetRate <= 0) return "non_classe";
  const lowTime = r.hours <= medHours;
  const good = r.netRate >= targetNetRate;
  if (lowTime) return good ? "strategique" : "a_developper";
  return good ? "a_optimiser" : "chronophage";
}
