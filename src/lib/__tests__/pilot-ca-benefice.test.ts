// Garde-fou de régression : le bénéfice = CA HT − total charges mensuelles, rémunération
// incluse. Le bénéfice ne doit jamais ignorer la rémunération (ni les charges sociales).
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

describe("bénéfice mensuel — rémunération exclue", () => {
  const entries = [entry("vente", 10000), entry("charge", 4000), entry("remuneration", 4000)];

  it("le bénéfice du mois soustrait la rémunération (CA − charges − rémunération)", () => {
    const t = monthTotals(entries, 4);
    expect(t.ventesHt).toBe(10000);
    expect(t.chargesHt).toBe(4000);
    expect(t.remuneration).toBe(4000);
    expect(t.ventesHt - (t.chargesHt + t.remuneration)).toBe(2000);
  });

  it("une rémunération sans CA donne un bénéfice négatif", () => {
    const t = monthTotals([entry("vente", 1000), entry("remuneration", 4000)], 4);
    expect(t.ventesHt - (t.chargesHt + t.remuneration)).toBe(-3000);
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
  it("les onglets mois soustraient charges et rémunération du CA", () => {
    expect(page).toContain("const beneficeOnglet = t.ventesHt - (t.chargesHt + t.remuneration);");
  });

  it("l'encart Bénéfice du mois soustrait le coût mensuel (rémunération incluse)", () => {
    expect(page).toContain("mt.ventesHt - coutMoisPeriode");
    expect(page).not.toContain("mt.benefice");
  });
});
