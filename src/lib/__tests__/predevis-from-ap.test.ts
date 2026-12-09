import { describe, expect, test } from "bun:test";
import {
  apLinesToPredevisRows,
  groupFournituresByPoste,
  quantityNumber,
} from "../predevis-from-ap";

describe("quantityNumber", () => {
  test("lit le premier nombre de la quantité", () => {
    expect(quantityNumber("12")).toBe(12);
    expect(quantityNumber("3 sacs")).toBe(3);
    expect(quantityNumber("25 m²")).toBe(25);
    expect(quantityNumber("1,5")).toBe(1.5);
  });
  test("renvoie null sans nombre", () => {
    expect(quantityNumber(null)).toBeNull();
    expect(quantityNumber("au besoin")).toBeNull();
  });
});

describe("apLinesToPredevisRows", () => {
  test("convertit chaque fourniture sans inventer de prix", () => {
    const rows = apLinesToPredevisRows([
      {
        item: "Lavande 2L",
        quantity: "12",
        category: "vegetal",
        plant_type: null,
        plant_liters: 2,
      },
      {
        item: "Dallage gris",
        quantity: "25 m²",
        category: "materiaux",
        plant_type: null,
        plant_liters: null,
      },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      position: 1,
      designation: "Lavande 2L",
      quantity: 12,
      kind: "fourniture",
      pu: null,
      ht: null,
      ttc: null,
    });
    expect(rows[1]).toMatchObject({ position: 2, designation: "Dallage gris", quantity: 25 });
  });
  test("liste vide -> aucune ligne", () => {
    expect(apLinesToPredevisRows([])).toEqual([]);
  });
});

describe("groupFournituresByPoste", () => {
  const line = (item: string) => ({
    item,
    quantity: "1",
    category: "autre" as const,
    plant_type: null,
    plant_liters: null,
  });
  test("rattache chaque fourniture au poste qui la désigne", () => {
    const groups = groupFournituresByPoste(
      [line("Dallage gris"), line("Lavande")],
      [
        {
          index: 1,
          title: "Terrasse",
          rows: [{ designation: "Fourniture et pose de dallage gris" }],
        },
        { index: 2, title: "Plantations", rows: [{ designation: "Lavande 2L" }] },
      ],
    );
    expect(groups.map((g) => [g.posteIndex, g.lines.map((l) => l.item)])).toEqual([
      [1, ["Dallage gris"]],
      [2, ["Lavande"]],
    ]);
  });
  test("sans correspondance -> groupe « sans poste identifié »", () => {
    const groups = groupFournituresByPoste(
      [line("Gravier blanc")],
      [{ index: 1, title: null, rows: [{ designation: "Dallage" }] }],
    );
    expect(groups).toEqual([
      {
        posteIndex: null,
        label: "Fournitures sans poste identifié",
        lines: [line("Gravier blanc")],
      },
    ]);
  });
});
