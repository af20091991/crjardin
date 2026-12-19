import { describe, expect, it } from "bun:test";
import {
  compactRow,
  isSearchOpportunity,
  metricValue,
  ratio,
  sumDefined,
  sumMetric,
  weightedPosition,
} from "@/lib/site-web-metrics";

describe("metricValue", () => {
  it("garde les nombres finis, y compris zéro", () => {
    expect(metricValue(0)).toBe(0);
    expect(metricValue(12.5)).toBe(12.5);
    expect(metricValue("3")).toBe(3);
  });
  it("renvoie null pour une valeur absente, vide ou non numérique", () => {
    expect(metricValue(undefined)).toBeNull();
    expect(metricValue(null)).toBeNull();
    expect(metricValue("")).toBeNull();
    expect(metricValue("n/a")).toBeNull();
    expect(metricValue(Number.NaN)).toBeNull();
    expect(metricValue(Number.POSITIVE_INFINITY)).toBeNull();
  });
});

describe("sumMetric", () => {
  const rows = [{ c: 2 }, { c: undefined }, { c: 3 }];
  it("ignore les lignes sans valeur", () => {
    expect(sumMetric(rows, (r) => r.c)).toBe(5);
  });
  it("renvoie null (et non 0) quand aucune ligne ne porte la mesure", () => {
    expect(sumMetric([{ c: undefined }], (r) => r.c)).toBeNull();
    expect(sumMetric([] as Array<{ c?: number }>, (r) => r.c)).toBeNull();
  });
  it("additionne un zéro réel sans le confondre avec l'absence", () => {
    expect(sumMetric([{ c: 0 }], (r) => r.c)).toBe(0);
  });
});

describe("sumDefined", () => {
  it("additionne les parties disponibles seulement", () => {
    expect(sumDefined(1, undefined, 4, null)).toBe(5);
    expect(sumDefined(undefined, null)).toBeNull();
  });
});

describe("weightedPosition", () => {
  it("pondère par les impressions en excluant les lignes incomplètes", () => {
    const rows = [
      { position: 2, impressions: 100 },
      { position: 10, impressions: 300 },
      { position: undefined, impressions: 500 },
      { position: 4, impressions: undefined },
    ];
    expect(weightedPosition(rows, (r) => r)).toBeCloseTo((200 + 3000) / 400, 5);
  });
  it("renvoie null sans impressions exploitables", () => {
    expect(weightedPosition([{ position: 3, impressions: 0 }], (r) => r)).toBeNull();
    expect(weightedPosition([], (r) => r)).toBeNull();
  });
});

describe("ratio", () => {
  it("calcule clics / impressions", () => {
    expect(ratio(5, 100)).toBeCloseTo(0.05, 5);
    expect(ratio(0, 100)).toBe(0);
  });
  it("renvoie null sans impressions ou sans clics connus", () => {
    expect(ratio(5, 0)).toBeNull();
    expect(ratio(null, 100)).toBeNull();
    expect(ratio(5, null)).toBeNull();
  });
});

describe("compactRow", () => {
  it("omet les mesures absentes au lieu de les remplacer par 0", () => {
    expect(compactRow({ clicks: 0, impressions: undefined, position: null, ctr: "4" })).toEqual({
      clicks: 0,
      ctr: 4,
    });
  });
});

describe("isSearchOpportunity", () => {
  it("applique la règle 30 impressions, position ≤ 20, CTR < 8 %", () => {
    expect(isSearchOpportunity({ impressions: 30, position: 20, ctr: 0.0799 })).toBe(true);
    expect(isSearchOpportunity({ impressions: 29, position: 5, ctr: 0.01 })).toBe(false);
    expect(isSearchOpportunity({ impressions: 100, position: 21, ctr: 0.01 })).toBe(false);
    expect(isSearchOpportunity({ impressions: 100, position: 5, ctr: 0.08 })).toBe(false);
  });
  it("exclut une requête dont une mesure est absente", () => {
    expect(isSearchOpportunity({ impressions: 100, position: undefined, ctr: 0.01 })).toBe(false);
    expect(isSearchOpportunity({ impressions: 100, position: 5, ctr: null })).toBe(false);
  });
});
