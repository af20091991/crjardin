/** Normalisation commune de la lecture des calendriers de travaux (comparaison sans accents ni casse). */
export interface ExtractedCalendarItem {
  period_label: string;
  year: number | null;
  month: number | null;
  sequence: number;
  title: string;
  details: string;
}

export function normalizeForMatch(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’'`´]/g, "'")
    .replace(/[^a-z0-9']+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
