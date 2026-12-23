import { describe, expect, it } from "bun:test";
import {
  BRF_DENSITY_KG_M3,
  bagWeightKg,
  classifySupplies,
  normalizeUnit,
} from "@/lib/empreinte-materiaux";
import { FACTOR_CODES } from "@/lib/empreinte-eau-carbone";

const s = (item: string, quantityValue: number | null, quantityUnit: string | null) => ({
  item,
  quantityValue,
  quantityUnit,
});

describe("Empreinte — unités", () => {
  it("normalise m³ et les accents", () => {
    expect(normalizeUnit("m³")).toBe("m3");
    expect(normalizeUnit(" Pièces ")).toBe("pieces");
    expect(normalizeUnit(null)).toBe("");
  });

  it("lit le poids d'un sac dans le libellé", () => {
    expect(bagWeightKg("Amendement organique racinaire - (sac 25 kg)")).toBe(25);
    expect(bagWeightKg("Terre végétale")).toBeNull();
  });
});

describe("Empreinte — rattachement des fournitures", () => {
  it("rattache la terre végétale uniquement en m³", () => {
    const r = classifySupplies([s("Terre végétale enrichie", 9.6, "m³")]);
    expect(r.materials).toEqual([
      { factorCode: FACTOR_CODES.terre, label: "Terre végétale enrichie", quantity: 9.6 },
    ]);
    expect(r.unclassified).toEqual([]);
  });

  it("convertit les tonnes de terre à 1,4 t/m³ (masse volumique fournie)", () => {
    const r = classifySupplies([s("Terre végétale amendée criblée - T3", 11, "tonne")]);
    expect(r.materials[0]?.quantity).toBeCloseTo(11 / 1.4, 6);
  });

  it("déduit le poids total d'amendement : sacs × poids du libellé", () => {
    const r = classifySupplies([s("Amendement organique racinaire - (sac 25 kg)", 3, "pièces")]);
    expect(r.materials[0]).toEqual({
      factorCode: FACTOR_CODES.amendement,
      label: "Amendement organique racinaire - (sac 25 kg)",
      quantity: 75,
    });
  });

  it("rattache le paillage exprimé en kg", () => {
    const r = classifySupplies([s("Paillage châtaignier", 100, "kg")]);
    expect(r.materials[0]?.factorCode).toBe(FACTOR_CODES.paillage);
    expect(r.materials[0]?.quantity).toBe(100);
  });

  it("rattache un végétal produit sur place au litre de pot (2 à 5 L)", () => {
    const r = classifySupplies([s("Agapanthe 2,5L", 4, null)]);
    expect(r.materials[0]).toEqual({
      factorCode: FACTOR_CODES.vegetalLocal,
      label: "Agapanthe 2,5L",
      quantity: 10,
    });
  });

  it("rattache un godet 8 cm au plant", () => {
    const r = classifySupplies([s("Gazon alternatif - Godet", 3, "pièce")]);
    expect(r.materials[0]).toEqual({
      factorCode: FACTOR_CODES.vegetalGodet,
      label: "Gazon alternatif - Godet",
      quantity: 3,
    });
  });

  it("rattache un végétal de plus de 5 L (import) au litre de pot, calibre C7 compris", () => {
    const r = classifySupplies([s("Nandina C12", 2, null), s("Yucca rostrata C30", 1, null)]);
    expect(r.materials).toEqual([
      { factorCode: FACTOR_CODES.vegetalImport, label: "Nandina C12", quantity: 24 },
      { factorCode: FACTOR_CODES.vegetalImport, label: "Yucca rostrata C30", quantity: 30 },
    ]);
  });

  it("ne devine pas le calibre : un végétal sans volume reconnu reste non classé", () => {
    const r = classifySupplies([s("Arbuste de haie G8", 2, null)]);
    expect(r.materials).toEqual([]);
    expect(r.unclassified[0]).toContain("non classée dans un facteur");
  });

  it("signale les quantités absentes et les fournitures non classées", () => {
    const r = classifySupplies([s("Vivaces", null, null), s('Nez de robinet 3/4"', 1, "pièce")]);
    expect(r.materials).toEqual([]);
    expect(r.unclassified).toEqual([
      "Vivaces : quantité non précisée",
      'Nez de robinet 3/4" : fourniture non classée dans un facteur',
    ]);
  });

  it("BRF en m³ : converti en kg à 353 kg/m³ (source Chambre d'agriculture de l'Aude)", () => {
    const r = classifySupplies([s("BRF vrac (m3)", 7, "m³")]);
    expect(BRF_DENSITY_KG_M3).toBe(353);
    expect(r.unclassified).toEqual([]);
    expect(r.materials).toEqual([
      { factorCode: FACTOR_CODES.paillage, label: "BRF vrac (m3)", quantity: 7 * 353 },
    ]);
  });

  it("terre végétale en tonnes : convertie en m³ à 1,4 t/m³", () => {
    const r = classifySupplies([s("Terre végétale amendée criblée - T3", 18, "tonnes")]);
    expect(r.unclassified).toEqual([]);
    expect(r.materials[0]?.factorCode).toBe(FACTOR_CODES.terre);
    expect(r.materials[0]?.quantity).toBeCloseTo(18 / 1.4, 6);
  });

  it("arbre 10/12 : conteneur de 45 L, rattaché au végétal importé", () => {
    const r = classifySupplies([s("Arbre 10/12 - A3", 1, "pièce")]);
    expect(r.unclassified).toEqual([]);
    expect(r.materials).toEqual([
      { factorCode: FACTOR_CODES.vegetalImport, label: "Arbre 10/12 - A3", quantity: 45 },
    ]);
  });

  it("terreau biologique professionnel : sac de 25 kg (référence validée)", () => {
    const r = classifySupplies([s("Terreau biologique professionnel - T4", 5, "pièce")]);
    expect(r.unclassified).toEqual([]);
    expect(r.materials[0]?.quantity).toBe(125);
  });

  it("collier de tuteurage et tuteur : exclus du calcul, sans signalement", () => {
    const r = classifySupplies([
      s("Collier de tuteurage", 3, "pièce"),
      s("Tuteur arbre pin classe 4", 3, "pièce"),
    ]);
    expect(r.materials).toEqual([]);
    expect(r.unclassified).toEqual([]);
  });

  it("livraison avec surcharge : aller-retour × nombre de livraisons × km", () => {
    const r = classifySupplies([
      {
        item: "Livraison BRF",
        quantityValue: 1,
        quantityUnit: "unité à préciser",
        override: { distanceKmOneWay: 14.2, trips: 1, excluded: false },
      },
    ]);
    expect(r.unclassified).toEqual([]);
    expect(r.materials).toEqual([
      { factorCode: FACTOR_CODES.camion, label: "Livraison BRF", quantity: 28.4 },
    ]);
  });

  it("surcharge d'exclusion : article retiré sans signalement", () => {
    const r = classifySupplies([
      {
        item: "Livraison",
        quantityValue: 2,
        quantityUnit: "pièces",
        override: { distanceKmOneWay: null, trips: null, excluded: true },
      },
    ]);
    expect(r.materials).toEqual([]);
    expect(r.unclassified).toEqual([]);
  });

  it("livraison sans nombre de livraisons : signalée", () => {
    const r = classifySupplies([
      {
        item: "Livraison",
        quantityValue: 2,
        quantityUnit: "pièces",
        override: { distanceKmOneWay: 10, trips: null, excluded: false },
      },
    ]);
    expect(r.unclassified[0]).toContain("nombre de livraisons non renseigné");
  });
});
