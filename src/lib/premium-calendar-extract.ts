/**
 * Contrôle des interventions proposées par l'IA pour le calendrier de travaux.
 * Pur (sans réseau ni base) : chaque tâche doit être retrouvée dans le texte source,
 * sinon elle est écartée. Rien n'est ajouté qui ne figure pas dans le document.
 */

export interface RawExtractedItem {
  period_label?: unknown;
  year?: unknown;
  month?: unknown;
  sequence?: unknown;
  title?: unknown;
  tasks?: unknown;
}

export interface ExtractedCalendarItem {
  period_label: string;
  year: number | null;
  month: number | null;
  sequence: number;
  title: string;
  details: string;
}

export interface VerifiedCalendar {
  items: ExtractedCalendarItem[];
  /** Tâches proposées par l'IA mais absentes du document : écartées. */
  rejectedTasks: string[];
}

/** Normalise pour comparer : minuscules, sans accents, ponctuation et espaces neutralisés. */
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

const MAX_TASK_LENGTH = 300;

function asText(value: unknown): string {
  return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
}

function asMonth(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= 1 && n <= 12 ? n : null;
}

function asYear(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isInteger(n) && n >= 2000 && n <= 2100 ? n : null;
}

export function verifyExtractedCalendar(raw: unknown, sourceText: string): VerifiedCalendar {
  const source = normalizeForMatch(sourceText);
  const list = Array.isArray((raw as { items?: unknown })?.items)
    ? ((raw as { items: RawExtractedItem[] }).items as RawExtractedItem[])
    : [];
  const rejectedTasks: string[] = [];
  const items: ExtractedCalendarItem[] = [];

  list.forEach((item, index) => {
    const tasks: string[] = [];
    const proposed = Array.isArray(item.tasks) ? item.tasks : [];
    for (const task of proposed) {
      const text = asText(task).slice(0, MAX_TASK_LENGTH);
      if (!text) continue;
      const key = normalizeForMatch(text);
      if (key && source.includes(key)) {
        if (!tasks.includes(text)) tasks.push(text);
      } else {
        rejectedTasks.push(text);
      }
    }
    const title = asText(item.title);
    const titleOk = title !== "" && source.includes(normalizeForMatch(title));
    const period = asText(item.period_label);
    if (tasks.length === 0 && !titleOk) return;
    items.push({
      period_label: period || `Intervention ${index + 1}`,
      year: asYear(item.year),
      month: asMonth(item.month),
      sequence: Math.max(1, Math.trunc(Number(item.sequence)) || 1),
      title: titleOk ? title.slice(0, 160) : "Intervention planifiée",
      details: tasks.join(" · "),
    });
  });

  // Numérotation propre par mois, dans l'ordre du document.
  const perMonth = new Map<string, number>();
  const numbered = items.map((item) => {
    const key = `${item.year ?? ""}-${item.month ?? ""}`;
    const count = (perMonth.get(key) ?? 0) + 1;
    perMonth.set(key, count);
    return { ...item, sequence: count };
  });

  return { items: numbered, rejectedTasks };
}
