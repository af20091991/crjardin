import { describe, expect, mock, test } from "bun:test";
import type { ChargeRow } from "@/lib/pilot-charges";

// Le client Supabase n'est pas utilisé par ces calculs : on le neutralise pour le test.
mock.module("@/integrations/supabase/client", () => ({ supabase: {} }));
const { buildCostBasis, defaultTimeValueFilters } = await import("@/lib/pilot-time-value");

function charge(
  amount: number,
  charge_class: ChargeRow["charge_class"],
  kind: ChargeRow["kind"] = "charge",
): ChargeRow {
  return {
    id: `${charge_class}-${amount}-${kind}`,
    year: 2026,
    month: 3,
    designation: null,
    amount_ht: amount,
    charge_class,
    charge_category: "",
    kind,
    is_investment: false,
  } as unknown as ChargeRow;
}

const filters = defaultTimeValueFilters(2026);

describe("buildCostBasis : charges fixes non réparties", () => {
  test("seules les charges variables et non classées sont réparties à l'heure", () => {
    const rows = [charge(1000, "fixe"), charge(300, "variable"), charge(100, "a_classer")];
    const cost = buildCostBasis(rows, filters, 100);
    expect(cost.chargesFixe).toBe(1000);
    expect(cost.chargesVariables).toBe(400);
    expect(cost.costPerHour).toBe(4);
    expect(cost.fixedCostPerHour).toBe(10);
    expect(cost.chargesTotal).toBe(1400);
    expect(cost.chargesUnclassified).toBe(100);
  });

  test("la rémunération dirigeant n'entre dans aucun coût", () => {
    const rows = [charge(5000, "fixe", "remuneration"), charge(200, "variable")];
    const cost = buildCostBasis(rows, filters, 50);
    expect(cost.chargesFixe).toBe(0);
    expect(cost.costPerHour).toBe(4);
    expect(cost.fixedCostPerHour).toBeNull();
  });

  test("sans heures, aucun coût horaire n'est calculé", () => {
    const cost = buildCostBasis([charge(500, "variable")], filters, 0);
    expect(cost.costPerHour).toBeNull();
  });
});
