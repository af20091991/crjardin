import { describe, expect, test } from "bun:test";
import { apLinesToPredevisRows, quantityNumber } from "../predevis-from-ap";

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
