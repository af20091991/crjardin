// Rappels des ventes planifiées : la date d'intervention (jour seul) est convertie
// en instant de début à 08h00 heure de Paris. Heure par défaut — à ajuster si besoin.

import { dueReminders, type DueReminder } from "@/lib/rappel-schedule";
export const SALE_REMINDER_HOURS = [48, 24, 12] as const;
export const SALE_START_HOUR_PARIS = 8;

const parisHour = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Paris",
  hour: "numeric",
  hour12: false,
});

/** Instant de début (08h00 Paris) pour une date « AAAA-MM-JJ ». Null si la date est invalide. */
export function saleStartInstant(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const probe = new Date(`${isoDate}T12:00:00Z`);
  if (Number.isNaN(probe.getTime())) return null;
  // Décalage de Paris à midi UTC ce jour-là (1 en hiver, 2 en été).
  const offset = Number(parisHour.format(probe)) - 12;
  const startUtc = Date.UTC(
    Number(isoDate.slice(0, 4)),
    Number(isoDate.slice(5, 7)) - 1,
    Number(isoDate.slice(8, 10)),
    SALE_START_HOUR_PARIS - offset,
  );
  return new Date(startUtc);
}

/** Rappels dus pour une liste de ventes (id + date d'intervention « AAAA-MM-JJ »). */
export function dueSaleReminders(
  sales: { id: string; intervention_date: string }[],
  alreadyNotified: Set<string>,
  now: Date,
): DueReminder[] {
  const items = sales.map((s) => {
    const start = saleStartInstant(s.intervention_date);
    return {
      id: s.id,
      scheduled_at: start ? start.toISOString() : null,
      reminder_hours: [...SALE_REMINDER_HOURS],
    };
  });
  return dueReminders(items, alreadyNotified, now);
}
