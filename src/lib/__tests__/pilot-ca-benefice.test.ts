// Garde-fou de régression : le bénéfice (CA − charges d'exploitation) ne doit JAMAIS
// soustraire la rémunération du dirigeant. La rémunération reste dans le total des
// charges mensuelles affiché, mais pas dans le bénéfice.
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

  it("le bénéfice du mois ne soustrait pas la rémunération", () => {
    const t = monthTotals(entries, 4);
    expect(t.ventesHt).toBe(10000);
    expect(t.chargesHt).toBe(4000);
    expect(t.remuneration).toBe(4000);
    expect(t.benefice).toBe(6000);
  });

  it("un mois avec seulement de la rémunération ne devient pas déficitaire par elle", () => {
    const t = monthTotals([entry("vente", 1000), entry("remuneration", 4000)], 4);
    expect(t.benefice).toBe(1000);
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
  it("les onglets mois affichent le bénéfice de monthTotals (sans rémunération)", () => {
    expect(page).toContain("const beneficeOnglet = t.benefice;");
  });

  it("l'encart Bénéfice du mois n'utilise pas le total charges (rémunération incluse)", () => {
    const line = page.match(/const beneficeMois = [\s\S]*?;\n/)?.[0] ?? "";
    expect(line).toContain("mt.benefice");
    expect(line).not.toContain("totalChargesMois");
  });
});
