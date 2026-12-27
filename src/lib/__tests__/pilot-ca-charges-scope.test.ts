import { describe, expect, test } from "bun:test";
import { caChargesTotal } from "@/lib/pilot";

const NOW = new Date("2026-12-27T10:00:00Z");

describe("caChargesTotal (source : page Chiffre d'affaires)", () => {
  const rows = [
    { year: 2026, month: 3, amount_ht: 1000, kind: "charge" },
    { year: 2026, month: 3, amount_ht: 2000, kind: "remuneration" },
    { year: 2026, month: 4, amount_ht: 3000, kind: "charge", is_investment: true },
    { year: 2025, month: 3, amount_ht: 500, kind: "charge" },
  ];

  test("charges du tableau Charges de l'exercice, rémunération et investissements exclus", () => {
    expect(caChargesTotal(rows, 2026, false, NOW)).toBe(1000);
  });

  test("autre exercice non agrégé", () => {
    expect(caChargesTotal(rows, 2025, false, NOW)).toBe(500);
  });
});
