import { describe, expect, test } from "bun:test";
import { describeSourced, freshnessOf, isMeasurement, type Sourced } from "../ejumpy-provenance";

const NOW = "2027-01-01T12:00:00Z";

describe("ejumpy provenance — fraîcheur", () => {
  test("observation récente : fraîche", () => {
    expect(freshnessOf("2027-01-01T11:00:00Z", NOW, 2)).toBe("fraiche");
  });

  test("observation au-delà de l'âge maximal : périmée", () => {
    expect(freshnessOf("2026-12-31T08:00:00Z", NOW, 2)).toBe("perimee");
  });

  test("bord exact de l'âge maximal : fraîche", () => {
    expect(freshnessOf("2027-01-01T10:00:00Z", NOW, 2)).toBe("fraiche");
  });

  test("horodatage absent : inconnue", () => {
    expect(freshnessOf(null, NOW, 2)).toBe("inconnue");
  });

  test("horodatage dans le futur : inconnue (incohérent)", () => {
    expect(freshnessOf("2027-01-02T00:00:00Z", NOW, 2)).toBe("inconnue");
  });

  test("date illisible : inconnue", () => {
    expect(freshnessOf("pas-une-date", NOW, 2)).toBe("inconnue");
  });
});

describe("ejumpy provenance — affichage", () => {
  const fmt = (v: number) => `${v} km`;

  test("une estimation n'est jamais présentée comme une mesure", () => {
    const estimate: Sourced<number> = {
      value: 250,
      provenance: "estimee",
      source: "modèle",
      observedAt: null,
    };
    expect(isMeasurement(estimate)).toBe(false);
    expect(describeSourced(estimate, fmt)).toContain("Estimée");
    expect(describeSourced(estimate, fmt)).not.toContain("Mesurée");
  });

  test("une mesure est reconnue comme mesure", () => {
    const measure: Sourced<number> = {
      value: 250,
      provenance: "mesuree",
      source: "OBD",
      observedAt: "2027-01-01T11:00:00Z",
    };
    expect(isMeasurement(measure)).toBe(true);
    expect(describeSourced(measure, fmt)).toContain("Mesurée");
  });

  test("valeur absente : indisponible, sans substitut", () => {
    const missing: Sourced<number> = {
      value: null,
      provenance: "indisponible",
      source: "OBD",
      observedAt: null,
    };
    expect(describeSourced(missing, fmt)).toBe("Indisponible (OBD)");
    expect(isMeasurement(missing)).toBe(false);
  });
});
