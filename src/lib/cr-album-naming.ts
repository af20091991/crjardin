/**
 * Nommage et numérotation des albums « Intervention [mois] [année] [n°] » créés
 * automatiquement à partir des CR envoyés au client.
 *
 * Règles (validées) :
 * - Le mois et le périmètre se calculent sur la date d'intervention, pas sur la date d'envoi.
 * - Périmètre : interventions envoyées au client à partir du 25/11/2026.
 * - Le numéro n'apparaît que s'il y a plusieurs CR envoyés pour le même client dans le même mois.
 * - Ordre des numéros : date d'intervention puis date de création, puis identifiant (stable).
 */

export const CR_ALBUM_START_DATE = "2026-11-25";

const MOIS = [
  "janvier",
  "février",
  "mars",
  "avril",
  "mai",
  "juin",
  "juillet",
  "août",
  "septembre",
  "octobre",
  "novembre",
  "décembre",
] as const;

export interface CrAlbumInput {
  id: string;
  /** Date d'intervention au format YYYY-MM-DD. */
  intervention_date: string;
  created_at: string;
}

/** Extrait année et mois sans passer par Date (évite les décalages de fuseau horaire). */
export function parseIsoDateParts(date: string): { year: number; month: number } | null {
  const match = /^(\d{4})-(\d{2})-\d{2}/.exec(date);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (month < 1 || month > 12) return null;
  return { year, month };
}

export function crAlbumBaseName(date: string): string | null {
  const parts = parseIsoDateParts(date);
  if (!parts) return null;
  return `Intervention ${MOIS[parts.month - 1]} ${parts.year}`;
}

/**
 * Calcule le nom attendu de l'album de chaque intervention éligible.
 * Entrée : les CR envoyés d'un même client. Sortie : Map id intervention → nom d'album.
 * Les interventions hors périmètre ou à date invalide sont absentes de la Map.
 */
export function planCrAlbumNames(items: CrAlbumInput[]): Map<string, string> {
  const eligible = items.filter(
    (item) =>
      item.intervention_date >= CR_ALBUM_START_DATE && crAlbumBaseName(item.intervention_date),
  );

  const byMonth = new Map<string, CrAlbumInput[]>();
  for (const item of eligible) {
    const key = item.intervention_date.slice(0, 7);
    const group = byMonth.get(key) ?? [];
    group.push(item);
    byMonth.set(key, group);
  }

  const names = new Map<string, string>();
  for (const group of byMonth.values()) {
    group.sort((a, b) => {
      if (a.intervention_date !== b.intervention_date) {
        return a.intervention_date < b.intervention_date ? -1 : 1;
      }
      if (a.created_at !== b.created_at) return a.created_at < b.created_at ? -1 : 1;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
    const base = crAlbumBaseName(group[0].intervention_date)!;
    group.forEach((item, index) => {
      names.set(item.id, group.length === 1 ? base : `${base} n°${index + 1}`);
    });
  }
  return names;
}
