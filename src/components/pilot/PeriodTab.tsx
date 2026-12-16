import { usePilotPeriod, usePilotYear } from "@/lib/pilot-mode";
import { PERIOD_LABELS } from "@/lib/pilot-realized";

/**
 * Onglet de période (date + « à date » ou « exercice »), affiché en haut à droite
 * de toute page Pilot Pro qui se réfère à une date, un mois ou une année.
 * `date` permet de remplacer la date du jour (ex. mois affiché dans le calendrier).
 */
export function PeriodTab({ date }: { date?: string }) {
  const { period } = usePilotPeriod();
  const { year } = usePilotYear();
  const mode = period === "a_date" ? PERIOD_LABELS.a_date : `Exercice ${year}`;
  const label = date ?? new Date().toLocaleDateString("fr-FR");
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
