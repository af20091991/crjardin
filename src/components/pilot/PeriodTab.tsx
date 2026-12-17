import { usePilotPeriod, usePilotYear } from "@/lib/pilot-mode";
import { PERIOD_LABELS } from "@/lib/pilot-realized";

/**
 * Date de référence de l'exercice affiché : aujourd'hui pour l'exercice en cours,
 * 31/12 pour un exercice passé, 01/01 pour un exercice à venir (évite
 * d'afficher « 17/12/2026 » à côté de « Exercice 2027 »).
 */
export function referenceDateLabel(year: number, now = new Date()): string {
  const current = now.getFullYear();
  if (year === current) return now.toLocaleDateString("fr-FR");
  return year < current ? `31/12/${year}` : `01/01/${year}`;
}

/**
 * Onglet de période (date + « à date » ou « exercice »), affiché en haut à droite
 * de toute page Pilot Pro qui se réfère à une date, un mois ou une année.
 * `date` permet de remplacer la date de référence (ex. mois affiché dans le calendrier).
 */
export function PeriodTab({ date }: { date?: string }) {
  const { period } = usePilotPeriod();
  const { year } = usePilotYear();
  const mode = period === "a_date" ? PERIOD_LABELS.a_date : `Exercice ${year}`;
  const label = date ?? referenceDateLabel(year);
  return (
    <div
      data-shell="period-tab"
      className="inline-flex items-center gap-2 rounded-md border border-border bg-card px-3 py-1.5 text-xs"
    >
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium text-foreground">{mode}</span>
    </div>
  );
}
