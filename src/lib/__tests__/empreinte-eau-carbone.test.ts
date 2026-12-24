import { describe, expect, it } from "bun:test";
import {
  computeWorksiteImpact,
  usableFactor,
  usableRange,
  ROUND_TRIP_FACTOR,
  PLANTING_MAJORATION_BY_YEAR,
  MOTOBINEUSE_L_PER_HOUR,
  MOTOBINEUSE_HOURS_PER_100_M2,
  reliabilityScore,
  type FactorMap,
  type WorksiteImpactInputs,
} from "@/lib/empreinte-eau-carbone";

// Valeurs de TEST uniquement (fixtures) : ce ne sont pas des facteurs de production.
const factor = (
  code: string,
  value: number | null,
  status: "a_sourcer" | "valide" | "estimation" = "valide",
  valueMax: number | null = null,
) => ({ code, label: code, unit: "u", value, valueMax, status, source: "test" });

const validFactors: FactorMap = {
  carburant_gazole: factor("carburant_gazole", 2),
  carburant_sp98: factor("carburant_sp98", 2),
  transport_utilitaire: factor("transport_utilitaire", 0.5),
  materiau_terre_vegetale: factor("materiau_terre_vegetale", 100),
  eau_reseau_carbone: factor("eau_reseau_carbone", 0.5),
  eau_arrosage_couvre_sol_vivaces: factor("eau_arrosage_couvre_sol_vivaces", 5, "valide", 10),
  eau_arrosage_arbustes: factor("eau_arrosage_arbustes", 15, "valide", 25),
  eau_arrosage_arbres: factor("eau_arrosage_arbres", 30, "valide", 50),
};

const mix = { couvreSolVivaces: 50, arbustes: 30, arbres: 20 };

const complete: WorksiteImpactInputs = {
  surfaceM2: 100,
  distanceKm: 20,
  workDays: 1,
  motorHours: 5,
  plantingYear: 1,
  wateringMix: mix,
  materialsMissing: [],
  materials: [{ factorCode: "materiau_terre_vegetale", label: "Terre", quantity: 3 }],
};

describe("Empreinte eau + carbone — facteurs", () => {
  it("n'utilise jamais un facteur non validé, même chiffré", () => {
    expect(usableFactor({ x: factor("x", 5, "a_sourcer") }, "x")).toBeNull();
  });

  it("refuse un facteur absent ou sans valeur", () => {
    expect(usableFactor({}, "x")).toBeNull();
    expect(usableFactor({ x: factor("x", null) }, "x")).toBeNull();
  });

  it("lit une fourchette et refuse une borne haute inférieure à la basse", () => {
    expect(usableRange({ x: factor("x", 5, "valide", 10) }, "x")).toEqual({ min: 5, max: 10 });
    expect(usableRange({ x: factor("x", 5) }, "x")).toEqual({ min: 5, max: 5 });
    expect(usableRange({ x: factor("x", 5, "valide", 2) }, "x")).toBeNull();
  });
});

describe("Empreinte eau + carbone — eau d'arrosage par catégorie", () => {
  it("applique les plages par catégorie et la majoration de plantation", () => {
    // 50 m² couvre-sol × 5–10 ; 30 m² arbustes × 15–25 ; 20 m² arbres × 30–50 ; × 1,5
    const r = computeWorksiteImpact(complete, validFactors);
    const majoration = PLANTING_MAJORATION_BY_YEAR[1];
    const min = (50 * 5 + 30 * 15 + 20 * 30) * majoration;
    const max = (50 * 10 + 30 * 25 + 20 * 50) * majoration;
    expect(majoration).toBe(1.5);
    expect(r.water?.min).toBeCloseTo(min, 10);
    expect(r.water?.max).toBeCloseTo(max, 10);
    expect(r.waterLines).toHaveLength(3);
  });

  it("signale une répartition qui ne totalise pas 100 % et ne calcule pas l'eau", () => {
    const r = computeWorksiteImpact(
      { ...complete, wateringMix: { couvreSolVivaces: 50, arbustes: 30, arbres: 30 } },
      validFactors,
    );
    expect(r.water).toBeNull();
    expect(r.missing.some((m) => m.includes("doit faire 100 %"))).toBe(true);
  });

  it("signale une répartition non renseignée", () => {
    const r = computeWorksiteImpact({ ...complete, wateringMix: null }, validFactors);
    expect(r.water).toBeNull();
    expect(r.missing.some((m) => m.includes("répartition des surfaces non renseignée"))).toBe(true);
  });

  it("ne calcule pas l'eau sans surface", () => {
    const r = computeWorksiteImpact({ ...complete, surfaceM2: null }, validFactors);
    expect(r.water).toBeNull();
    expect(r.missing.some((m) => m.includes("surface non renseignée"))).toBe(true);
  });

  it("le carbone de l'eau suit la fourchette : volume min/max × facteur eau de réseau", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    const line = r.carbonLines.find((l) => l.label.startsWith("Arrosage (carbone"));
    expect(line?.value?.min).toBeCloseTo((r.water!.min / 1000) * 0.5, 10);
    expect(line?.value?.max).toBeCloseTo((r.water!.max / 1000) * 0.5, 10);
  });
});

describe("Empreinte eau + carbone — calcul carbone", () => {
  it("calcule le carbone quand toutes les données et facteurs sont présents", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    // carburant 10 × 2 = 20 ; transport 20 × 2 × 0,5 = 20 ; terre 3 × 100 = 300 → 340
    // + carbone de l'eau : volume min/max × 0,5 €/m³ (fixture), très petit
    expect(r.carbon?.min).toBeGreaterThan(340);
    expect(r.carbon?.max).toBeGreaterThanOrEqual(r.carbon!.min);
    expect(r.complete).toBe(true);
    expect(r.missing).toEqual([]);
  });

  it("applique l'hypothèse explicite d'aller-retour", () => {
    expect(ROUND_TRIP_FACTOR).toBe(2);
    const r = computeWorksiteImpact(
      { ...complete, surfaceM2: null, motorHours: null, materials: [], wateringMix: null },
      validFactors,
    );
    expect(r.carbonLines.find((l) => l.label.startsWith("Transport"))?.value).toEqual({
      min: 20,
      max: 20,
    });
  });

  it("n'affiche jamais zéro pour une donnée manquante : le total est null", () => {
    const r = computeWorksiteImpact({ ...complete, distanceKm: null }, validFactors);
    expect(r.carbon).toBeNull();
    expect(r.complete).toBe(false);
    expect(r.missing.some((m) => m.includes("distance non renseignée"))).toBe(true);
  });

  it("signale un facteur non validé et ne calcule pas la ligne concernée", () => {
    const factors = {
      ...validFactors,
      carburant_sp98: factor("carburant_sp98", 2, "a_sourcer"),
    };
    const r = computeWorksiteImpact(complete, factors);
    expect(r.carbon).toBeNull();
    expect(r.missing.some((m) => m.includes("facteur non validé"))).toBe(true);
    // l'eau reste calculable indépendamment du carbone
    expect(r.water).not.toBeNull();
  });

  it("signale une quantité de matériau absente", () => {
    const r = computeWorksiteImpact(
      {
        ...complete,
        materials: [{ factorCode: "materiau_terre_vegetale", label: "Terre", quantity: null }],
      },
      validFactors,
    );
    expect(r.carbon).toBeNull();
    expect(r.missing).toContain("Terre : quantité non précisée");
  });

  it("ne calcule pas le carbone tant qu'une fourniture n'est pas rattachée", () => {
    const r = computeWorksiteImpact(
      { ...complete, materialsMissing: ["Bigbag : non classée"], materials: [] },
      validFactors,
    );
    expect(r.carbon).toBeNull();
    expect(r.missing).toContain("Matériaux : Bigbag : non classée");
  });

  it("sans facteur eau de réseau, le carbone reste indisponible", () => {
    const { eau_reseau_carbone: _omit, ...rest } = validFactors;
    const r = computeWorksiteImpact(complete, rest);
    expect(r.carbon).toBeNull();
    expect(r.missing.some((m) => m.includes("eau_reseau_carbone"))).toBe(true);
  });

  it("sans aucun facteur validé, rien n'est inventé", () => {
    const r = computeWorksiteImpact(complete, {});
    expect(r.carbon).toBeNull();
    expect(r.water).toBeNull();
    expect(r.complete).toBe(false);
  });
});

describe("Empreinte eau + carbone — motobineuse, jours et majoration (valeurs utilisateur)", () => {
  it("motobineuse : heures × 2 L/h × SP98", () => {
    expect(MOTOBINEUSE_L_PER_HOUR).toBe(2);
    expect(MOTOBINEUSE_HOURS_PER_100_M2).toBe(1.5);
    const r = computeWorksiteImpact({ ...complete, motorHours: 1.5 }, validFactors);
    // 1,5 h × 2 L/h × 2 kg/L (fixture) = 6
    expect(r.carbonLines.find((l) => l.label.startsWith("Motobineuse"))?.value).toEqual({
      min: 6,
      max: 6,
    });
  });

  it("ne calcule pas la motobineuse sans heures et ne compte pas zéro", () => {
    const r = computeWorksiteImpact({ ...complete, motorHours: null }, validFactors);
    expect(r.carbon).toBeNull();
    expect(r.missing.some((m) => m.includes("heures de fonctionnement non renseignées"))).toBe(
      true,
    );
  });

  it("transport : distance aller × aller-retour × jours de chantier", () => {
    const r = computeWorksiteImpact({ ...complete, workDays: 4 }, validFactors);
    // 20 km × 2 × 4 jours × 0,5 = 80
    expect(r.carbonLines.find((l) => l.label.startsWith("Transport"))?.value).toEqual({
      min: 80,
      max: 80,
    });
  });

  it("ne calcule pas le transport sans nombre de jours", () => {
    const r = computeWorksiteImpact({ ...complete, workDays: null }, validFactors);
    expect(r.carbon).toBeNull();
    expect(r.missing.some((m) => m.includes("nombre de jours de chantier non renseigné"))).toBe(
      true,
    );
  });

  it("majoration : +50 % an 1, +25 % an 2, aucune en entretien", () => {
    const y2 = computeWorksiteImpact({ ...complete, plantingYear: 2 }, validFactors);
    const y3 = computeWorksiteImpact({ ...complete, plantingYear: 3 }, validFactors);
    const base = 50 * 5 + 30 * 15 + 20 * 30;
    expect(y2.water?.min).toBeCloseTo(base * 1.25, 10);
    expect(y3.water?.min).toBeCloseTo(base * 1, 10);
  });

  it("fiabilité : eau moyenne, facteur validé élevé, estimation basse", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    expect(r.waterLines.every((l) => l.reliability === "moyenne")).toBe(true);
    expect(r.carbonLines.find((l) => l.label.startsWith("Motobineuse"))?.reliability).toBe(
      "elevee",
    );
    expect(r.reliabilityScore).not.toBeNull();
  });

  it("distance moyenne par défaut : fiabilité estimation et carbone marqué estimé", () => {
    const r = computeWorksiteImpact({ ...complete, distanceEstimated: true }, validFactors);
    const transport = r.carbonLines.find((l) => l.label.startsWith("Transport"));
    expect(transport?.reliability).toBe("estimation");
    expect(transport?.estimated).toBe(true);
    expect(r.carbonEstimated).toBe(true);
  });

  it("le score de fiabilité ne descend jamais à zéro avec une estimation", () => {
    const factors = {
      ...validFactors,
      materiau_terre_vegetale: factor("materiau_terre_vegetale", 10, "estimation", 35),
    };
    const r = computeWorksiteImpact(complete, factors);
    expect(r.reliabilityScore).toBeGreaterThan(0);
    expect(reliabilityScore([])).toBeNull();
  });
});

describe("Empreinte eau + carbone — estimations non sourcées", () => {
  it("utilise une estimation et la signale dans le carbone", () => {
    const factors = {
      ...validFactors,
      materiau_terre_vegetale: {
        ...factor("materiau_terre_vegetale", 10, "estimation", 35),
        source: "estimation",
      },
    };
    const r = computeWorksiteImpact(complete, factors);
    expect(r.carbon).not.toBeNull();
    expect(r.carbonEstimated).toBe(true);
    const terre = r.carbonLines.find((l) => l.label === "Terre");
    // 3 m³ × 10 à 35 kgCO2e/m³
    expect(terre?.value).toEqual({ min: 30, max: 105 });
    expect(terre?.estimated).toBe(true);
  });

  it("ne marque pas l'estimation quand tous les facteurs sont sourcés", () => {
    const r = computeWorksiteImpact(complete, validFactors);
    expect(r.carbonEstimated).toBe(false);
  });

  it("une estimation n'est jamais considérée comme validée", () => {
    const f = { x: factor("x", 5, "estimation") };
    expect(usableFactor(f, "x")).toBe(5);
    expect(usableRange(f, "x")).toEqual({ min: 5, max: 5 });
  });
});
