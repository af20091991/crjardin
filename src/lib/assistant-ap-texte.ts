// Assistant AP — lecture directe des lignes de fournitures écrites en texte dans un devis
// (ex. Henrri : « - Désignation / Quantité : 1 pièce », répartition des godets par espèce,
// « terre végétale enrichie … (soit 9,6m3) »). Logique pure, sans appel IA.
// Les cas non reconnus ne sont pas inventés : ils restent au repli IA ou à la saisie manuelle.
import { type QuoteLine, type SupplyCategory, normText } from "@/lib/assistant-ap-catalogue";
import { isServiceLine } from "@/lib/assistant-ap-quote";

const QTY_LINE = /^quantit[ée]\s*:\s*(\d+(?:[.,]\d+)?)\s*(.*)$/i;
const BULLET = /^[-•]\s*(.+)$/;

function categoryOf(item: string): SupplyCategory {
  const t = normText(item);
  if (/terre/.test(t)) return "terre";
  if (/amendement|paillage|terreau/.test(t)) return "amendement_paillage";
  if (/godet|plant|arbust|vivace|gazon/.test(t)) return "vegetal";
  if (/gravier|sable|bordure|dallage|traverse|canisse/.test(t)) return "materiaux";
  return "autre";
}

function line(item: string, quantity: string, comment?: string | null): QuoteLine {
  return {
    item,
    quantity,
    category: categoryOf(item),
    plant_type: null,
    plant_liters: null,
    comment: comment ?? null,
  };
}

/** Désignation « - Amendement … -\nAm2 (sac 25 kg) » → « Amendement … - Am2 (sac 25 kg) ». */
function cleanDesignation(parts: string[]): string {
  return parts
    .map((p) => p.trim().replace(/\s*-$/, ""))
    .filter(Boolean)
    .join(" - ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Lignes « - désignation » suivies de « Quantité : n unité ». */
function extractBulletQuantities(rows: string[]): QuoteLine[] {
  const out: QuoteLine[] = [];
  for (let i = 0; i < rows.length; i += 1) {
    const bullet = rows[i].match(BULLET);
    if (!bullet) continue;
    const parts = [bullet[1]];
    for (let j = i + 1; j < rows.length && j <= i + 3; j += 1) {
      const qty = rows[j].match(QTY_LINE);
      if (qty) {
        const unit = qty[2].trim();
        const item = cleanDesignation(parts);
        if (item && !isServiceLine(item)) out.push(line(item, unit ? `${qty[1]} ${unit}` : qty[1]));
        i = j;
        break;
      }
      if (BULLET.test(rows[j])) break;
      parts.push(rows[j]);
    }
  }
  return out;
}

/** « Terre végétale enrichie … (soit 9,6m3) » → une fourniture en m³. */
function extractSoitVolumes(joined: string): QuoteLine[] {
  const out: QuoteLine[] = [];
  const re = /(terre v[ée]g[ée]tale enrichie)[^()]{0,80}\(soit\s*(\d+(?:[.,]\d+)?)\s*m3?\)/gi;
  for (const m of joined.matchAll(re)) {
    out.push(
      line("Terre végétale enrichie", `${m[2]} m³`, "Volume lu dans la description du poste"),
    );
  }
  return out;
}

/** Bloc « Répartition des godets » : une ligne par espèce, moitié/moitié si « 50-50 ». */
function extractGodets(joined: string): QuoteLine[] {
  const block = joined.match(/R[ée]partition des godets[\s\S]*?(?=TOTAL|Densit[ée]|$)/i);
  if (!block) return [];
  const out: QuoteLine[] = [];
  const re = /(\d+)\s*godets\s*\(\s*(100\s*%|50\s*-\s*50)\s*([^)]*)\)/gi;
  for (const m of block[0].matchAll(re)) {
    const total = Number(m[1]);
    const split = m[2].replace(/\s/g, "") === "50-50";
    const names = m[3]
      .split(/\s+et\s+|\s*\/\s*/i)
      .map((n) => n.trim())
      .filter(Boolean);
    if (names.length === 0) continue;
    const share = split ? total / names.length : total;
    const quantity = `${Number.isInteger(share) ? share : String(share).replace(".", ",")} godets`;
    const note = Number.isInteger(share)
      ? `Répartition ${m[2]} de ${total} godets`
      : `Répartition ${m[2]} de ${total} godets : ${share} par espèce, non entier, à confirmer`;
    for (const name of names) out.push(line(name, quantity, note));
  }
  return out;
}

export interface TextQuoteExtraction {
  lines: QuoteLine[];
}

/** Extrait les fournitures écrites en texte. Liste vide si rien n'est reconnu. */
export function extractTextQuoteLines(text: string): TextQuoteExtraction {
  const rows = text
    .split(/\n/)
    .map((r) => r.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const joined = rows.join(" ");
  const lines = [
    ...extractBulletQuantities(rows),
    ...extractSoitVolumes(joined),
    ...extractGodets(joined),
  ];
  return { lines };
}
