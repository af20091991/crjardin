import { describe, expect, test } from "bun:test";
import {
  hasFreeTextSupplies,
  isServiceLine,
  parseTabularQuoteDetailed,
} from "@/lib/assistant-ap-quote";

const ROBERT_EXTRAIT = `Poste 2: Plantation du gazon alternatif
Apport d'amendement racinaire organique
- Amendement organique racinaire - Am2 (sac 25 kg)
Quantité : 1 pièce
- Terre végétale amendée criblée - T3
Quantité : 11 tonne
PAS1 Service après-vente 1,00 513,3333 € 20,00 513,33 €`;

const TABLEAU_PP = `Référence Désignation Quantité PU Vente TVA Montant HT
AEF1 Lavande 12 4,50 € 20,00 54,00 €`;

describe("service après-vente", () => {
  test("reconnu comme service, pas comme fourniture", () => {
    expect(isServiceLine("Service après-vente")).toBe(true);
    expect(isServiceLine("Service apres-vente")).toBe(true);
    expect(isServiceLine("SAV")).toBe(true);
  });
  test("une fourniture reste une fourniture", () => {
    expect(isServiceLine("Terre végétale enrichie")).toBe(false);
  });
});

describe("devis mêlant tableau et texte libre", () => {
  test("détecte les lignes « Quantité : n »", () => {
    expect(hasFreeTextSupplies(ROBERT_EXTRAIT)).toBe(true);
  });
  test("un tableau PP simple n'est pas traité comme texte libre", () => {
    expect(hasFreeTextSupplies(TABLEAU_PP)).toBe(false);
  });
  test("le tableau seul ne retient plus la ligne SAV comme fourniture", () => {
    const { lines } = parseTabularQuoteDetailed(ROBERT_EXTRAIT, []);
    expect(lines.some((l) => /apres|sav/i.test(l.item))).toBe(false);
  });
});
