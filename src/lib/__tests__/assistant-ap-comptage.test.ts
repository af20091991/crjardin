import { describe, expect, test } from "bun:test";
import { countSupplies, parseQuantity } from "@/lib/assistant-ap-comptage";
import type { QuoteLine } from "@/lib/assistant-ap-catalogue";

const line = (item: string, quantity: string | null): QuoteLine => ({
  item,
  quantity,
  category: "autre",
  plant_type: null,
  plant_liters: null,
});

describe("parseQuantity", () => {
  test("lit le nombre et l'unité", () => {
    expect(parseQuantity("9,5 m³")).toMatchObject({ value: 9.5, unit: "m³" });
    expect(parseQuantity("760 godets")).toMatchObject({ value: 760, unit: "godets" });
  });
  test("sans nombre ou vide", () => {
    expect(parseQuantity(null).value).toBeNull();
    expect(parseQuantity("").value).toBeNull();
    expect(parseQuantity("quelques").value).toBeNull();
  });
});

describe("countSupplies", () => {
  test("même terme et même unité : quantités additionnées", () => {
    const out = countSupplies([
      line("Terre végétale", "5 m³"),
      line("Terre végétale", "4,5 m³"),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].quantity).toBe("9,5 m³");
    expect(out[0].comment).toContain("5 m³ + 4,5 m³");
  });

  test("même terme, unités différentes : deux fournitures, sans conversion", () => {
    const out = countSupplies([
      line("Amendement", "1 sac"),
      line("Amendement", "3 m³"),
    ]);
    expect(out).toHaveLength(2);
    expect(out.map((l) => l.quantity)).toEqual(["1 sac", "3 m³"]);
  });

  test("termes différents : fournitures distinctes même si proches", () => {
    const out = countSupplies([
      line("Terre végétale", "2 m³"),
      line("Terre végétale enrichie", "3 m³"),
    ]);
    expect(out).toHaveLength(2);
  });

  test("singulier et pluriel de l'unité sont considérés identiques", () => {
    const out = countSupplies([line("Terreau", "1 sac"), line("Terreau", "2 sacs")]);
    expect(out).toHaveLength(1);
    expect(out[0].quantity).toBe("3 sac");
  });

  test("végétaux : une ligne par espèce avec sa quantité propre", () => {
    const out = countSupplies([
      line("Lavande", "760 godets"),
      line("Thym", "760 godets"),
      line("Romarin", "760 godets"),
    ]);
    expect(out.map((l) => l.item)).toEqual(["Lavande", "Thym", "Romarin"]);
    expect(out.every((l) => l.quantity === "760 godets")).toBe(true);
  });

  test("même espèce citée deux fois : cumulée", () => {
    const out = countSupplies([line("Lavande", "12"), line("Lavande", "8")]);
    expect(out).toHaveLength(1);
    expect(out[0].quantity).toBe("20");
  });

  test("quantité absente : la première valeur est gardée, rien n'est inventé", () => {
    const out = countSupplies([line("Gravier", null), line("Gravier", "2 m³")]);
    expect(out).toHaveLength(2);
  });

  test("une fourniture citée une fois reste inchangée", () => {
    const original = line("Paillage", "3 m²");
    const out = countSupplies([original]);
    expect(out).toEqual([original]);
  });
});
