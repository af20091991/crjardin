// Garde-fou de régression : le bénéfice = CA HT − charges du tableau Charges uniquement.
// La rémunération (tableau Rémunération) est affichée à part et n'entre jamais dans le
// bénéfice, sinon elle serait comptée en double avec les lignes « Rémunération » du tableau Charges.
import { describe, expect, it } from "bun:test";
import { monthTotals, type CaEntry } from "@/lib/pilot-ca";
import { readRouteSource } from "./route-source";

const page = readRouteSource("src/routes/_authenticated/pilot.ca.tsx");

const base = {
  year: 2026,
  month: 4,
  entry_date: null,
  sale_status: "regle",
  is_investment: false,
  hours: 0,
} as unknown as Partial<CaEntry>;

const entry = (kind: string, amount_ht: number, extra: Partial<CaEntry> = {}) =>
  ({ ...base, kind, amount_ht, ...extra }) as unknown as CaEntry;

describe("bénéfice mensuel — seules les charges du tableau Charges", () => {
  const entries = [entry("vente", 10000), entry("charge", 4000), entry("remuneration", 4000)];

  it("le bénéfice du mois = CA − charges (la rémunération n'est pas soustraite)", () => {
    const t = monthTotals(entries, 4);
    expect(t.ventesHt).toBe(10000);
    expect(t.chargesHt).toBe(4000);
    expect(t.remuneration).toBe(4000);
    expect(t.benefice).toBe(6000);
  });

  it("une rémunération seule ne fait pas baisser le bénéfice", () => {
    const t = monthTotals([entry("vente", 1000), entry("remuneration", 4000)], 4);
    expect(t.benefice).toBe(1000);
  });

  it("une ligne « Rémunération » du tableau Charges est comptée une seule fois", () => {
    const t = monthTotals(
      [entry("vente", 10000), entry("charge", 2900, { charge_category: "Rémunération" } as never)],
      4,
    );
    expect(t.benefice).toBe(7100);
  });

  it("les investissements restent hors bénéfice", () => {
    const t = monthTotals(
      [entry("vente", 10000), entry("charge", 3000, { is_investment: true } as never)],
      4,
    );
    expect(t.benefice).toBe(10000);
  });
});

describe("page CA — bénéfice branché sur la bonne source", () => {
  it("l'encart Bénéfice du mois soustrait le coût mensuel (rémunération incluse)", () => {
    expect(page).toContain("mt.ventesHt - coutMoisPeriode");
    expect(page).not.toContain("mt.benefice");
  });
});
