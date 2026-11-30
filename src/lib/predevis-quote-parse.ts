// Pré-devis — lecture pure d'un devis détaillé Henrri à partir de mots positionnés.
// Entrée : mots extraits du PDF (page, x, y, texte, gras). Aucune dépendance navigateur ici.
//
// Règles (validées sur le devis réel) :
// - une ligne = Référence · Désignation · Quantité · PU · TVA · Montant HT
// - « Sous Total » (HT) clôt un poste ; le texte qui précède la première ligne d'un poste
//   (après le Sous Total précédent) en est la description ; son premier bloc en gras en est le titre
// - le texte qui suit une ligne, avant la suivante, est une suite de désignation (flag `continued`)
// - le texte après le dernier Sous Total, sans ligne ensuite, est « hors poste » (non affecté)
// - contrôle : somme des Montant HT du poste = Sous Total (tolérance 0,05 € d'arrondi)

import { parsePrice } from "./predevis-catalogue-normalize";

export type PdfWord = {
  page: number;
  x: number; // bord gauche
  x1: number; // bord droit
  y: number; // haut (croissant vers le bas)
  str: string;
  bold: boolean;
  /** Taille de police : sert à repérer le titre du devis (texte le plus grand de la page 1). */
  size?: number;
};

export type QuoteRow = {
  position: number;
  ref: string | null; // référence nettoyée (sans « (copie…) »)
  refRaw: string | null;
  designation: string;
  quantity: number | null;
  pu: number | null;
  tvaRate: number | null;
  ht: number | null;
  ttc: number | null; // HT × 1,2, arrondi au centime, par ligne
  kind: "fourniture" | "mo";
  continued: boolean; // une suite de désignation a été ajoutée
};

/** Remise annoncée dans le devis (ex. « Remise de 20% sur le poste … »), gardée mot pour mot. */
export type QuoteRemise = {
  percent: number | null;
  label: string;
};

export type QuotePoste = {
  index: number;
  title: string | null;
  descriptionLines: string[];
  /** Mentions complémentaires du poste (ex. « Surface: 165m² »), gardées telles quelles. */
  mentions: string[];
  /** Remises annoncées pour le poste. Le montant est calculé ailleurs, à partir des lignes. */
  remises: QuoteRemise[];
  rows: QuoteRow[];
  subtotalHt: number | null;
  sumHt: number;
  sumTtc: number;
  deltaHt: number | null;
  status: "ok" | "a_verifier";
  reasons: string[];
};

export type QuoteParse = {
  /** Titre du devis tel qu'il figure en tête du PDF (texte le plus grand de la page 1). */
  title: string | null;
  devisNumber: string | null;
  postes: QuotePoste[];
  orphanText: string[];
  totalHtDeclared: number | null;
  warnings: string[];
};

export const SUBTOTAL_TOLERANCE = 0.05;
const TVA_FACTOR = 1.2;

type Line = { page: number; y: number; words: PdfWord[] };
type Cells = { ref: string; designation: string; qty: string; pu: string; tva: string; ht: string };
type Columns = { ref: number; desig: number; qty: number; pu: number; tva: number; ht: number };

const NUMERIC_RE = /^\d[\d.,\u00a0\u202f ]*€?$|^€$|^%$/;
const NOISE_RE = [
  /^DEVIS N°/,
  /^Le (lundi|mardi|mercredi|jeudi|vendredi|samedi|dimanche) /,
  /^Page \d+ \/ \d+$/,
  /^Fait avec Henrri/,
  /^Référence Désignation/,
  /^\* Les mentions en gras/,
];
const CLAUSE_START_RE = /^CLAUSE DE RÉSERVE/;
const END_RE = /^(Bon pour Accord|Conditions de paiement)/;
const TOTAL_LINE_RE = /^(Total HT|Total TTC|TVA \()/;

function groupLines(words: PdfWord[]): Line[] {
  const sorted = [...words].sort((a, b) => a.page - b.page || a.y - b.y || a.x - b.x);
  const lines: Line[] = [];
  for (const w of sorted) {
    const last = lines[lines.length - 1];
    if (last && last.page === w.page && Math.abs(last.y - w.y) <= 2) {
      last.words.push(w);
    } else {
      lines.push({ page: w.page, y: w.y, words: [w] });
    }
  }
  for (const l of lines) l.words.sort((a, b) => a.x - b.x);
  return lines;
}

function columnsOf(l: Line): Columns | null {
  const text = l.words.map((w) => w.str);
  if (!text.includes("Référence") || !text.includes("Désignation")) return null;
  const at = (s: string) => l.words.find((w) => w.str === s)?.x;
  const ref = at("Référence");
  const desig = at("Désignation");
  const qty = at("Quantité");
  const pu = at("PU");
  const tva = at("TVA");
  const ht = at("Montant");
  if ([ref, desig, qty, pu, tva, ht].some((v) => v === undefined)) return null;
  return { ref: ref!, desig: desig!, qty: qty!, pu: pu!, tva: tva!, ht: ht! };
}

/** Premier en-tête de tableau. Les pages suivantes peuvent avoir des colonnes décalées : voir parseQuote. */
function findColumns(lines: Line[]): Columns | null {
  for (const l of lines) {
    const cols = columnsOf(l);
    if (cols) return cols;
  }
  return null;
}

/** Affecte chaque mot à une colonne : numérique par centre, texte par bord gauche. */
/** Fusionne « 1 » + « 400,0000 € » (séparateur de milliers) en un seul mot numérique. */
function mergeThousands(words: PdfWord[]): PdfWord[] {
  const out: PdfWord[] = [];
  for (const w of words) {
    const prev = out[out.length - 1];
    if (
      prev &&
      /^\d{1,3}$/.test(prev.str) &&
      /^\d{3}([.,]\d+)?€?$/.test(w.str) &&
      w.x - prev.x1 < 6
    ) {
      out[out.length - 1] = { ...prev, str: `${prev.str} ${w.str}`, x1: w.x1 };
    } else {
      out.push(w);
    }
  }
  return out;
}

function splitCells(line: Line, cols: Columns): Cells {
  const cells: Cells = { ref: "", designation: "", qty: "", pu: "", tva: "", ht: "" };
  for (const w of mergeThousands(line.words)) {
    const center = (w.x + w.x1) / 2;
    if (NUMERIC_RE.test(w.str) && center >= cols.qty) {
      const key =
        center < cols.pu ? "qty" : center < cols.tva ? "pu" : center < cols.ht ? "tva" : "ht";
      cells[key] = [cells[key], w.str].filter(Boolean).join(" ");
    } else if (w.x < cols.desig - 2) {
      cells.ref = [cells.ref, w.str].filter(Boolean).join(" ");
    } else {
      cells.designation = [cells.designation, w.str].filter(Boolean).join(" ");
    }
  }
  return cells;
}

function num(s: string): number | null {
  if (!s) return null;
  const p = parsePrice(s);
  return p.value;
}

export function cleanReference(raw: string): string | null {
  const cleaned = raw
    .replace(/\s*\(copi[^)]*\)?.*$/i, "")
    .replace(/…/g, "")
    .trim();
  return cleaned.replace(/\s*\(\d+\)$/, "").trim() || null;
}

/** Ligne de remise : « Remise … 20% » (le pourcentage est lu, le texte est conservé tel quel). */
const REMISE_RE = /\bremise\b.*?(\d+(?:[.,]\d+)?)\s*%/i;
/** Mention « libellé : valeur » lue après une ligne (ex. « Surface: 165m² »). */
const LABEL_VALUE_RE = /^[^:]{2,40}:\s*\S/;
/** Détails de poste qui ne sont jamais une partie de l'intitulé. */
const MENTION_START_RE =
  /^(épaisseur|surface|équivalent|hauteur|largeur|profondeur|volume|dimensions?|quantité|remarque|note)\b/i;

export function remiseOfText(text: string): QuoteRemise | null {
  const m = text.match(REMISE_RE);
  if (!m) return null;
  return { percent: Number(m[1].replace(",", ".")), label: text };
}

function isMo(ref: string | null, designation: string): boolean {
  return /^MO\d*$/i.test(ref ?? "") || /^main[- ]?d[' ]?oeuvre/i.test(designation.trim());
}

function roundCents(n: number): number {
  return Math.round(n * 100) / 100;
}

/** Titre : lignes de la page 1 écrites dans la police la plus grande (ex. « DEVIS D'AMÉNAGEMENT … »). */
export function quoteTitle(words: PdfWord[], aboveY?: number): string | null {
  // Avec l'en-tête du tableau connu, seul le texte situé au-dessus de lui peut être le titre.
  const sized = words.filter(
    (w) => w.page === 1 && w.size != null && (aboveY == null || w.y < aboveY - 2),
  );
  if (sized.length === 0) return null;
  const max = Math.max(...sized.map((w) => w.size as number));
  const titleWords = sized.filter((w) => (w.size as number) >= max - 0.5);
  // groupLines trie du bas vers le haut (y croissant) : le titre se lit du haut vers le bas.
  const text = groupLines(titleWords)
    .sort((a, b) => b.y - a.y)
    .map((l) => l.words.map((w) => w.str).join(" "))
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text || null;
}

/** Phrases d'information (intro, renvois, mentions) : jamais un intitulé de poste. */
const INFO_TEXT_RE =
  /^(ce devis|le pr[ée]sent|voir\b|annexe|remarque|note\b|conditions|bon pour|cordialement|merci|nous |votre )|\(voir|en annexe|plan\b/i;

/**
 * Intitulé d'un poste : parmi les blocs en gras lus avant ses lignes, le dernier qui n'est pas une
 * phrase d'information. Dans un bloc, l'intitulé s'arrête à la première ligne qui se termine par « : ».
 */
export function pickTitle(groups: string[][]): string | null {
  const candidates = groups
    .map((g) => {
      // Un détail (épaisseur, surface…) en gras après l'intitulé n'en fait pas partie.
      const start = g.findIndex((t) => MENTION_START_RE.test(t.trim()));
      const head = start >= 0 ? g.slice(0, start) : g;
      const cut = head.findIndex((t) => t.trim().endsWith(":"));
      return (cut >= 0 ? head.slice(0, cut + 1) : head).join(" ").replace(/\s+/g, " ").trim();
    })
    .filter(
      (t) =>
        t.length > 0 &&
        t.length <= 120 &&
        !INFO_TEXT_RE.test(t) &&
        !/[.!?]$/.test(t.replace(/:$/, "")),
    );
  // Un intitulé se termine par « : » ; sinon le premier bloc court en gras (le plus proche des lignes).
  const heading = candidates.filter((t) => t.endsWith(":"));
  if (heading.length > 0) return heading[heading.length - 1];
  return candidates.length > 0 ? candidates[0] : null;
}

export function parseQuote(words: PdfWord[]): QuoteParse {
  const firstLines = groupLines(words);
  let cols = findColumns(firstLines);
  const warnings: string[] = [];
  if (!cols) {
    return {
      title: quoteTitle(words),
      devisNumber: null,
      postes: [],
      orphanText: [],
      totalHtDeclared: null,
      warnings: ["En-tête du tableau introuvable."],
    };
  }
  // Tout ce qui est au-dessus du premier en-tête (page 1) : coordonnées de l'émetteur et du client. Ignoré.
  const headerY =
    firstLines.find(
      (l) =>
        l.words.some((w) => w.str === "Référence") && l.words.some((w) => w.str === "Désignation"),
    )?.y ?? 0;
  const lines = groupLines(words.filter((w) => !(w.page === 1 && w.y < headerY - 2)));
  // Le titre du devis est en tête de page 1, au-dessus du tableau.
  const title = quoteTitle(words, headerY);

  const fullText = firstLines.map((l) => l.words.map((w) => w.str).join(" ")).join("\n");
  const devisNumber = fullText.match(/DEVIS N° (\S+)/)?.[1] ?? null;
  const totalHtDeclared = num(fullText.match(/Total HT\s+([\d\s.,]+€)/)?.[1] ?? "");

  const postes: QuotePoste[] = [];
  let pending: string[] = [];
  /** Blocs de lignes en gras, dans l'ordre de lecture, depuis le dernier Sous Total. Candidats au titre. */
  let boldGroups: string[][] = [];
  let inBold = false;
  let current: QuotePoste | null = null;
  let lastRow: QuoteRow | null = null;
  /** Remises lues avant les lignes du poste en cours : rattachées à l'ouverture du poste. */
  let pendingRemises: QuoteRemise[] = [];
  /** Dernière remise lue : une ligne en gras qui suit la complète (« … sur le poste » / « végétaux … »). */
  let lastRemise: QuoteRemise | null = null;
  let inClause = false;
  let position = 0;
  let stop = false;

  const openPoste = () => {
    const title = pickTitle(boldGroups);
    // Les lignes de l'intitulé ne se répètent pas dans les détails du poste.
    const details = title ? pending.filter((t) => !title.includes(t)) : [...pending];
    current = {
      index: postes.length + 1,
      title,
      descriptionLines: details,
      mentions: [],
      remises: pendingRemises,
      rows: [],
      subtotalHt: null,
      sumHt: 0,
      sumTtc: 0,
      deltaHt: null,
      status: "ok",
      reasons: [],
    };
    postes.push(current);
    pending = [];
    pendingRemises = [];
    boldGroups = [];
    inBold = false;
  };

  for (const line of lines) {
    if (stop) break;
    const lineText = line.words.map((w) => w.str).join(" ");
    // Chaque page répète l'en-tête, mais à d'autres positions : on suit le dernier en-tête lu.
    const header = columnsOf(line);
    if (header) cols = header;
    const cells = splitCells(line, cols!);

    if (END_RE.test(lineText)) {
      stop = true;
      break;
    }
    if (CLAUSE_START_RE.test(lineText)) {
      inClause = true;
      continue;
    }
    if (inClause) {
      if (/^Fait avec Henrri/.test(lineText)) inClause = false;
      continue;
    }
    if (NOISE_RE.some((re) => re.test(lineText))) continue;
    if (TOTAL_LINE_RE.test(lineText)) continue;

    const isSubtotal = /^Sous Total/.test(cells.designation) && cells.ht !== "";
    if (isSubtotal) {
      if (!current) {
        warnings.push(`Sous Total sans ligne avant (page ${line.page}).`);
        continue;
      }
      const poste: QuotePoste = current;
      poste.subtotalHt = num(cells.ht);
      poste.sumHt = roundCents(poste.rows.reduce((s, r) => s + (r.ht ?? 0), 0));
      poste.sumTtc = roundCents(poste.rows.reduce((s, r) => s + (r.ttc ?? 0), 0));
      if (poste.subtotalHt != null) {
        poste.deltaHt = roundCents(poste.sumHt - poste.subtotalHt);
        if (Math.abs(poste.deltaHt) > SUBTOTAL_TOLERANCE) {
          poste.status = "a_verifier";
          poste.reasons.push(`Écart de ${poste.deltaHt.toFixed(2)} € avec le Sous Total.`);
        }
      } else {
        poste.status = "a_verifier";
        poste.reasons.push("Sous Total illisible.");
      }
      if (poste.rows.length === 0) {
        poste.status = "a_verifier";
        poste.reasons.push("Aucune ligne dans ce poste.");
      }
      current = null;
      lastRow = null;
      lastRemise = null;
      pending = [];
      pendingRemises = [];
      boldGroups = [];
      inBold = false;
      continue;
    }

    const isRow =
      cells.qty !== "" &&
      cells.pu !== "" &&
      cells.tva !== "" &&
      cells.ht !== "" &&
      cells.designation !== "";
    if (isRow) {
      if (!current) openPoste();
      const poste: QuotePoste = current!;
      lastRemise = null;
      const ht = num(cells.ht);
      const refRaw = cells.ref || null;
      const ref = refRaw ? cleanReference(refRaw) : null;
      const row: QuoteRow = {
        position: ++position,
        ref,
        refRaw,
        designation: cells.designation,
        quantity: num(cells.qty),
        pu: num(cells.pu),
        tvaRate: num(cells.tva),
        ht,
        ttc: ht == null ? null : roundCents(ht * TVA_FACTOR),
        kind: isMo(ref, cells.designation) ? "mo" : "fourniture",
        continued: false,
      };
      poste.rows.push(row);
      lastRow = row;
      continue;
    }

    // Texte sans montant
    const text = [cells.ref, cells.designation].filter(Boolean).join(" ").trim();
    if (!text) continue;
    // Remise : jamais une désignation de ligne, même si elle suit immédiatement une ligne.
    if (lastRemise && line.words.every((w) => w.bold)) {
      lastRemise.label = `${lastRemise.label} ${text}`;
      continue;
    }
    const remise = remiseOfText(text);
    if (remise) {
      if (current) (current as QuotePoste).remises.push(remise);
      else pendingRemises.push(remise);
      lastRemise = remise;
      continue;
    }
    if (lastRow) {
      // Après une ligne : un titre en gras ou un « libellé : valeur » est une mention du poste ;
      // le reste est la suite de la désignation.
      const isBoldText = line.words.every((w) => w.bold);
      if ((isBoldText || LABEL_VALUE_RE.test(text)) && current) {
        (current as QuotePoste).mentions.push(text);
        continue;
      }
      lastRow.designation = `${lastRow.designation} ${text}`.trim();
      lastRow.continued = true;
      continue;
    }
    pending.push(text);
    const isBold = line.words.every((w) => w.bold);
    if (isBold) {
      if (!inBold) boldGroups.push([]);
      boldGroups[boldGroups.length - 1].push(text);
      inBold = true;
    } else {
      inBold = false;
    }
  }

  // Fin : poste resté ouvert sans Sous Total
  if (current) {
    const poste: QuotePoste = current;
    poste.status = "a_verifier";
    poste.reasons.push("Pas de Sous Total pour ce poste.");
    poste.sumHt = roundCents(poste.rows.reduce((s, r) => s + (r.ht ?? 0), 0));
    poste.sumTtc = roundCents(poste.rows.reduce((s, r) => s + (r.ttc ?? 0), 0));
  }

  const orphanText = pending.filter((t) => t.length > 0);
  if (orphanText.length > 0) warnings.push("Texte hors poste : non affecté, à vérifier.");

  // Contrôle global : somme des postes contre le total HT déclaré
  if (totalHtDeclared != null) {
    const sum = roundCents(postes.reduce((s, p) => s + p.sumHt, 0));
    if (Math.abs(sum - totalHtDeclared) > SUBTOTAL_TOLERANCE) {
      warnings.push(
        `Total des postes ${sum.toFixed(2)} € ≠ Total HT déclaré ${totalHtDeclared.toFixed(2)} €.`,
      );
    }
  }

  return { title, devisNumber, postes, orphanText, totalHtDeclared, warnings };
}
