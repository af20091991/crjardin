import { describe, expect, test } from "bun:test";
import { countSupplies } from "@/lib/assistant-ap-comptage";
import { extractTextQuoteLines } from "@/lib/assistant-ap-texte";

// Extrait du devis Henrri I-26-12-6 (Robert), tel qu'extrait du PDF.
const ROBERT = `Apport de terre végétale enrichie sur
8 cm (soit 9,6m3)
MO (7)
Main d'oeuvre
1,00
2 174,9583 €
20,00
2 174,96 €
- Amendement organique racinaire -
Am2 (sac 25 kg)
  Quantité : 1 pièce
- Livraison
  Quantité : 1 pièce
- Terre végétale amendée criblée - T3
  Quantité : 11 tonne
- Mise en Bigbag
  Quantité : 8 pièce
Sous Total
Répartition des godets:
Zone centrale jardin: 63,18 m² = 448
godets (50-50 Zoysia et Achillées)
Terrasse: 8,77 m² =  63 godets (50-
50 Zoysia et Achillées)
Zone ombre: 10,26 m² = 77 godets
(50-50 Dichondra et Falkia)
Cabanons gauche = 98 godets (100%
trèfle rampant)
TOTAL: 96m²
Densité: 7 godets par m²
Quantité: 686 godets
PAS1
Service après-vente
1,00
513,3333 €`;

const byItem = (lines: { item: string; quantity: string | null }[], name: string) =>
  lines.filter((l) => l.item.toLowerCase().includes(name.toLowerCase())).map((l) => l.quantity);

describe("lecture directe du texte d'un devis Henrri", () => {
  const lines = extractTextQuoteLines(ROBERT).lines;

  test("fournitures citées avec « Quantité : n »", () => {
    expect(byItem(lines, "Amendement organique racinaire")).toEqual(["1 pièce"]);
    expect(byItem(lines, "Livraison")).toEqual(["1 pièce"]);
    expect(byItem(lines, "Terre végétale amendée criblée")).toEqual(["11 tonne"]);
    expect(byItem(lines, "Mise en Bigbag")).toEqual(["8 pièce"]);
  });

  test("terre végétale enrichie lue dans « (soit 9,6m3) »", () => {
    expect(byItem(lines, "Terre végétale enrichie")).toEqual(["9,6 m³"]);
  });

  test("aucune ligne de main-d'œuvre ni de service", () => {
    expect(lines.some((l) => /main|oeuvre|apr[eè]s|service/i.test(l.item))).toBe(false);
  });

  test("godets : une ligne par espèce, moitié/moitié quand « 50-50 »", () => {
    const counted = countSupplies(lines);
    expect(byItem(counted, "Zoysia")).toEqual(["255,5 godets"]);
    expect(byItem(counted, "Achill")).toEqual(["255,5 godets"]);
    expect(byItem(counted, "Dichondra")).toEqual(["38,5 godets"]);
    expect(byItem(counted, "Falkia")).toEqual(["38,5 godets"]);
    expect(byItem(counted, "trèfle rampant")).toEqual(["98 godets"]);
  });

  test("total des godets conforme au devis (686)", () => {
    const counted = countSupplies(lines).filter((l) => /godets/.test(l.quantity ?? ""));
    const total = counted.reduce(
      (s, l) => s + Number((l.quantity ?? "").split(" ")[0].replace(",", ".")),
      0,
    );
    expect(total).toBe(686);
  });
});
