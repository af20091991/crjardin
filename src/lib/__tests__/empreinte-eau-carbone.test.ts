import { describe, expect, it } from "bun:test";
import {
  computeWorksiteImpact,
  usableFactor,
  ROUND_TRIP_FACTOR,
  type FactorMap,
  type WorksiteImpactInputs,
} from "@/lib/empreinte-eau-carbone";

// Valeurs de TEST uniquement (fixtures) : ce ne sont pas des facteurs de production.
const factor = (code: string, value: number | null, status: "a_sourcer" | "valide" = "valide") => ({
  code,
  label: code,
  unit: "u",
  value,
  status,
  source: "test",
});

const validFactors: FactorMap = {
  carburant_gazole: factor("carburant_gazole", 2),
  transport_utilitaire: factor("transport_utilitaire", 0.5),
  materiau_terre_vegetale: factor("materiau_terre_vegetale", 100),
  eau_arrosage: factor("eau_arrosage", 10),
  eau_reseau_carbone: factor("eau_reseau_carbone", 0.5),
};

const complete: WorksiteImpactInputs = {
  surfaceM2: 50,
  distanceKm: 20,
  engineFuelLitres: 10,
  materialsMissing: [],
  materials: [{ factorCode: "materiau_terre_vegetale", label: "Terre", quantity: 3 }],
};

describe("Empreinte eau + carbone — facteurs", () => {
  it("n'utilise jamais un facteur non validé, même chiffré", () => {
    const f = { x: factor("x", 5, "a_sourcer") };
    expect(usableFactor(f, "x")).toBeNull();
  });

  it("refuse un facteur absent ou sans valeur", () => {
    expect(usableFactor({}, "x")).toBeNull();
    expect(usableFactor({ x: factor("x", null) }, "x")).toBeNull();
  });
});

describe("Empreinte eau + carbone — calcul", () => {
  it("calcule carbone et eau quand toutes les données et facteurs sont présents", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    // carburant 10 × 2 = 20 ; transport 20 × 2 (A/R) × 0,5 = 20 ; terre 3 × 100 = 300 → 340
    // + eau 500 L × 0,5 €/m³ fictif = 0,25 kg (facteur de test eau_reseau_carbone)
    expect(r.carbonKgCo2e).toBeCloseTo(340.25, 10);
    // arrosage 50 m² × 10 = 500 L
    expect(r.waterLitres).toBe(500);
    expect(r.complete).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it("applique l'hypothèse explicite d'aller-retour", () => {
    expect(ROUND_TRIP_FACTOR).toBe(2);
    const r = computeWorksiteImpact(
      {
        surfaceM2: null,
        distanceKm: 10,
        engineFuelLitres: null,
        materialsMissing: [],
        materials: [],
      },
      validFactors,
    );
    expect(r.carbonLines.find((l) => l.label.startsWith("Transport"))?.value).toBe(10);
  });

  it("n'affiche jamais zéro pour une donnée manquante : le total est null", () => {
    const r = computeWorksiteImpact({ ...complete, distanceKm: null }, validFactors);
    expect(r.carbonKgCo2e).toBeNull();
    expect(r.complete).toBe(false);
    expect(r.missing.some((m) => m.includes("distance non renseignée"))).toBe(true);
  });

  it("signale un facteur non validé et ne calcule pas la ligne concernée", () => {
    const factors = {
      ...validFactors,
      carburant_gazole: factor("carburant_gazole", 2, "a_sourcer"),
    };
    const r = computeWorksiteImpact(complete, factors);
    expect(r.carbonKgCo2e).toBeNull();
    expect(r.missing.some((m) => m.includes("facteur non validé"))).toBe(true);
    // l'eau reste calculable indépendamment du carbone
    expect(r.waterLitres).toBe(500);
  });

  it("signale une quantité de matériau absente", () => {
    const r = computeWorksiteImpact(
      {
        ...complete,
        materials: [{ factorCode: "materiau_terre_vegetale", label: "Terre", quantity: null }],
      },
      validFactors,
    );
    expect(r.carbonKgCo2e).toBeNull();
    expect(r.missing).toContain("Terre : quantité non précisée");
  });

  it("ne calcule pas le carbone tant qu'une fourniture n'est pas rattachée", () => {
    const r = computeWorksiteImpact(
      { ...complete, materialsMissing: ["Bigbag : non classée"], materials: [] },
      validFactors,
    );
    expect(r.carbonKgCo2e).toBeNull();
    expect(r.missing).toContain("Matériaux : Bigbag : non classée");
  });

  it("calcule le carbone de l'eau d'arrosage : volume × facteur eau de réseau", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    // 500 L = 0,5 m³ × 0,5 kg CO2e/m³ = 0,25 kg, ajouté au total carbone
    const line = r.carbonLines.find((l) => l.label.startsWith("Arrosage (carbone"));
    expect(line?.value).toBeCloseTo(0.25, 10);
    expect(r.carbonKgCo2e).toBeCloseTo(340.25, 10);
  });

  it("sans facteur eau de réseau, le carbone reste indisponible", () => {
    const { eau_reseau_carbone: _omit, ...rest } = validFactors;
    const r = computeWorksiteImpact(complete, rest);
    expect(r.carbonKgCo2e).toBeNull();
    expect(
      r.missing.some((m) => m.includes("eau de réseau") || m.includes("eau_reseau_carbone")),
    ).toBe(true);
  });

  it("sans aucun facteur validé, rien n'est inventé", () => {
    const r = computeWorksiteImpact(complete, {});
    expect(r.carbonKgCo2e).toBeNull();
    expect(r.waterLitres).toBeNull();
    expect(r.complete).toBe(false);
  });
});
