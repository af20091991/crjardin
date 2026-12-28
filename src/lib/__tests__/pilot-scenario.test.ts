import { describe, expect, it } from "bun:test";
import { clampPct, simulateScenario } from "@/lib/pilot-scenario";

describe("Simulateur de scénarios", () => {
  it("sans changement, reproduit la situation de départ", () => {
    const r = simulateScenario({
      caHt: 100000,
      charges: 60000,
      tauxVendu: 50,
      hausseTarifPct: 0,
      baisseChargesPct: 0,
    });
    expect(r.benefice).toBe(40000);
    expect(r.margePct).toBe(40);
    expect(r.tauxVendu).toBe(50);
    expect(r.deltaBenefice).toBe(0);
  });

  it("une hausse de tarif de 10 % augmente le CA et le taux horaire vendu", () => {
    const r = simulateScenario({
      caHt: 100000,
      charges: 60000,
      tauxVendu: 50,
      hausseTarifPct: 10,
      baisseChargesPct: 0,
    });
    expect(r.caHt).toBeCloseTo(110000);
    expect(r.tauxVendu).toBeCloseTo(55);
    expect(r.deltaBenefice).toBeCloseTo(10000);
  });

  it("une baisse de charges de 5 % ne change pas le taux horaire", () => {
    const r = simulateScenario({
      caHt: 100000,
      charges: 60000,
      tauxVendu: 50,
      hausseTarifPct: 0,
      baisseChargesPct: 5,
    });
    expect(r.charges).toBeCloseTo(57000);
    expect(r.tauxVendu).toBe(50);
    expect(r.deltaBenefice).toBeCloseTo(3000);
  });

  it("sans CA, la marge et le taux horaire restent non disponibles", () => {
    const r = simulateScenario({
      caHt: 0,
      charges: 1000,
      tauxVendu: null,
      hausseTarifPct: 10,
      baisseChargesPct: 0,
    });
    expect(r.margePct).toBeNull();
    expect(r.tauxVendu).toBeNull();
  });

  it("borne les pourcentages et ignore les valeurs non finies", () => {
    expect(clampPct(500)).toBe(200);
    expect(clampPct(-500)).toBe(-100);
    expect(clampPct(Number.NaN)).toBe(0);
    const r = simulateScenario({
      caHt: Number.NaN,
      charges: 1000,
      tauxVendu: null,
      hausseTarifPct: 0,
      baisseChargesPct: 0,
    });
    expect(Number.isFinite(r.benefice)).toBe(true);
  });
});
