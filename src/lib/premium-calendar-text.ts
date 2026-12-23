/**
 * Lecture sans IA d'un calendrier de travaux à partir de son texte.
 * Repère les blocs (type d'intervention, mois, puces de tâches), reprend chaque tâche
 * telle qu'écrite dans le document et écarte les en-têtes, pieds de page et tarifs.
 */
import { normalizeForMatch, type ExtractedCalendarItem } from "@/lib/premium-calendar-extract";

const MONTHS: Record<string, number> = {
  janvier: 1,
  fevrier: 2,
  mars: 3,
  avril: 4,
  mai: 5,
  juin: 6,
  juillet: 7,
  aout: 8,
  septembre: 9,
  octobre: 10,
  novembre: 11,
  decembre: 12,
};

const BULLET = /^\s*[•▪◦●\-–]\s+/;
const TYPE_LINE = /^\s*types?\s+d[’']intervention\s*:\s*(.*)$/i;
const STANDALONE_PERIOD = /^\s*(à tout moment|a tout moment|sur demande)\b\s*(.*)$/i;
const NOISE = new RegExp(
  [
    "de la graine au jardin",
    "planning annuel",
    "planning d.entretien",
    "entretien annuel",
    "le jardin, au fil",
    "le calendrier$",
    "interventions? planifiee",
    "forfait",
    "€",
    "reste a charge",
    "a noter",
    "echeancier",
    "facturations?",
    "deuxieme partie",
    "pause du calendrier",
    "aucune intervention",
    "annexe$",
    "detail complementaire",
    "^jardin de",
    "^page \\d+",
    "^\\d+\\s*/\\s*\\d+$",
    "^(tailles?|remarques?)$",
    "dates? peuvent",
    "les periodes peuvent",
    "le planning tient compte",
  ].join("|"),
  "i",
);

const PRICING =
  /(€|interventions? par an|reste a charge|forfait|a noter|echeancier|facturations?)/i;

function isNoise(line: string): boolean {
  const flat = normalizeForMatch(line);
  return NOISE.test(flat) || /€/.test(line) || PRICING.test(flat);
}

function monthOf(word: string): number | null {
  return MONTHS[normalizeForMatch(word)] ?? null;
}

/** Ligne de mois : « Février 2027 », « Mars 1 », « MARS 2027 », « Février 2027 1/2 ». */
function parseMonthLine(line: string): {
  month: number;
  label: string;
  year: number | null;
  seq: number | null;
  rest: string;
} | null {
  const m = line.match(
    /^\s*([A-Za-zÀ-ÿ]+)(?:\s+(20\d{2})\b)?(?:\s+(\d{1,2})(?:\s*\/\s*\d{1,2})?(?=\s|$))?\s*(.*)$/,
  );
  if (!m) return null;
  const month = monthOf(m[1]);
  if (!month) return null;
  // « 1/2 » : partie d'une période découpée, numérotation laissée au compteur du mois.
  const partial = /^\s*[A-Za-zÀ-ÿ]+(?:\s+20\d{2})?\s+\d{1,2}\s*\/\s*\d{1,2}(?=\s|$)/.test(line);
  let seq = m[3] && !partial ? Number(m[3]) : null;
  let rest = m[4] ?? "";
  // « Mars 2 » sans année : le chiffre qui suit le mois est une séquence.
  if (!m[2] && !m[3]) {
    const s = rest.match(/^(\d{1,2})(?:\s*\/\s*\d{1,2})?(?=\s|$)\s*(.*)$/);
    if (s) {
      seq = Number(s[1]);
      rest = s[2];
    }
  }
  return {
    month,
    label: `${m[1]}${m[2] ? ` ${m[2]}` : ""}`,
    year: m[2] ? Number(m[2]) : null,
    seq,
    rest: rest.trim(),
  };
}

interface Block {
  type: string;
  month: number | null;
  monthLabel: string | null;
  year: number | null;
  seq: number | null;
  tasks: string[];
}

/** Texte à droite d'un mois qui énumère des types (« Taille · Tonte »), et non une tâche (« Nom : détail »). */
function looksLikeType(text: string): boolean {
  if (/[·•]/.test(text)) return true;
  return !/[:.;]/.test(text) && text.split(/\s+/).length <= 4;
}

function cleanType(text: string): string {
  return text
    .replace(/\s*•\s*/g, " · ")
    .replace(/\s+/g, " ")
    .trim();
}

export interface PlainCalendarResult {
  items: ExtractedCalendarItem[];
  warnings: string[];
}

/** Année principale du document (la plus citée), utilisée quand un mois n'en porte pas. */
function dominantYear(text: string): number | null {
  const counts = new Map<number, number>();
  for (const y of text.match(/\b20\d{2}\b/g) ?? []) {
    counts.set(Number(y), (counts.get(Number(y)) ?? 0) + 1);
  }
  let best: number | null = null;
  let bestCount = 0;
  counts.forEach((count, year) => {
    if (count > bestCount) {
      best = year;
      bestCount = count;
    }
  });
  return best;
}

export function calendarFromPlainText(text: string): PlainCalendarResult {
  const warnings: string[] = [];
  const docYear = dominantYear(text);
  const blocks: Block[] = [];
  let current: Block | null = null;
  let pendingType = "";
  // Vrai après un pied de page ou un tarif : la ligne suivante ne se rattache plus à la tâche précédente.
  let taskClosed = false;

  const startBlock = (type: string): Block => {
    const block: Block = { type, month: null, monthLabel: null, year: null, seq: null, tasks: [] };
    blocks.push(block);
    return block;
  };

  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.replace(/\s+$/, "");
    if (!line.trim()) continue;

    if (isNoise(line) && !BULLET.test(line)) {
      taskClosed = true;
      continue;
    }

    const typeMatch = line.match(TYPE_LINE);
    if (typeMatch) {
      // Une ligne « Types d'intervention » ouvre un nouveau bloc.
      pendingType = cleanType(typeMatch[1]);
      current = startBlock(pendingType);
      continue;
    }

    const period = line.trim().match(STANDALONE_PERIOD);
    if (period && !BULLET.test(line)) {
      current = startBlock(pendingType);
      current.monthLabel = period[1];
      pendingType = "";
      if (period[2]) current.tasks.push(period[2].trim());
      continue;
    }

    const isBullet = BULLET.test(line);
    const body = line.replace(BULLET, "").trim();

    if (!isBullet) {
      const monthLine = parseMonthLine(line);
      if (monthLine) {
        // Texte à droite du mois qui reprend une phrase (retour à la ligne) : suite de la tâche précédente.
        const wrapped = monthLine.rest && /^[a-zà-ÿ(]/.test(monthLine.rest);
        const previous = blocks.length ? blocks[blocks.length - 1] : null;
        if (wrapped && previous && previous.tasks.length) {
          const idx = previous.tasks.length - 1;
          previous.tasks[idx] = `${previous.tasks[idx]} ${monthLine.rest}`.replace(/\s+/g, " ");
        }
        // Un nouveau mois ouvre un bloc, sauf si le bloc courant n'a pas encore de mois.
        if (!current || current.month !== null || current.monthLabel !== null) {
          current = startBlock(pendingType);
        }
        pendingType = "";
        taskClosed = false;
        current.month = monthLine.month;
        current.monthLabel = monthLine.label;
        current.year = monthLine.year;
        current.seq = monthLine.seq;
        if (monthLine.rest && !wrapped && !isNoise(monthLine.rest)) {
          if (BULLET.test(monthLine.rest)) {
            current.tasks.push(monthLine.rest.replace(BULLET, "").trim());
          } else if (!current.type && looksLikeType(monthLine.rest)) {
            current.type = cleanType(monthLine.rest);
          } else {
            current.tasks.push(monthLine.rest);
          }
        }
        continue;
      }
      // Texte hors bloc (en-tête du document) : ignoré.
      if (!current) continue;
      const last = current.tasks.length ? current.tasks[current.tasks.length - 1] : null;
      // Suite d'une tâche sur plusieurs lignes, sinon nouvelle tâche (mise en page sans puces).
      if (last && !taskClosed && (/^[a-zà-ÿ(]/.test(body) || !/[.!?:;]$/.test(last))) {
        current.tasks[current.tasks.length - 1] = `${last} ${body}`.replace(/\s+/g, " ");
      } else if (body) {
        current.tasks.push(body);
      }
      taskClosed = false;
      continue;
    }

    if (!current) current = startBlock(pendingType);
    taskClosed = false;
    if (body && !isNoise(body)) current.tasks.push(body);
  }

  const items: ExtractedCalendarItem[] = [];
  const perMonth = new Map<string, number>();
  for (const block of blocks) {
    if (block.tasks.length === 0) continue;
    let year: number | null = block.year ?? docYear;
    if (block.year && docYear && block.year !== docYear) {
      warnings.push(
        `« ${block.monthLabel} » porte une année différente du document (${docYear}) : ${docYear} retenue.`,
      );
      year = docYear;
    }
    const key = `${year ?? ""}-${block.month ?? block.monthLabel ?? ""}`;
    const count = (perMonth.get(key) ?? 0) + 1;
    perMonth.set(key, count);
    items.push({
      period_label: block.monthLabel
        ? `${block.monthLabel}${year && !block.year ? ` ${year}` : ""}`
        : "Intervention",
      year: block.month ? year : null,
      month: block.month,
      sequence: block.seq ?? count,
      title: block.type || "Intervention planifiée",
      details: block.tasks.join(" · "),
    });
  }
  return { items, warnings };
}
