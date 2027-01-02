import { describe, expect, it } from "bun:test";
import { buildDirectionsBody, parseDirectionsSummary } from "@/lib/ejumpy-routing";

const throws = (fn: () => unknown): boolean => {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
};

describe("buildDirectionsBody", () => {
  it("envoie longitude puis latitude", () => {
    expect(
      buildDirectionsBody([
        { lng: 3.8767, lat: 43.6108 },
        { lng: 3.697, lat: 43.4 },
      ]),
    ).toEqual({
      coordinates: [
        [3.8767, 43.6108],
        [3.697, 43.4],
      ],
    });
  });
  it("refuse moins de deux points", () => {
    expect(throws(() => buildDirectionsBody([{ lng: 3, lat: 43 }]))).toBe(true);
  });
  it("refuse une coordonnée hors limites", () => {
    expect(
      throws(() =>
        buildDirectionsBody([
          { lng: 3, lat: 95 },
          { lng: 3, lat: 43 },
        ]),
      ),
    ).toBe(true);
  });
});

describe("parseDirectionsSummary", () => {
  it("convertit mètres et secondes en km et minutes (valeurs du test réel du 02/01/2027)", () => {
    const response = {
      bbox: [],
      metadata: {},
      routes: [{ summary: { distance: 34278.3, duration: 3024.5 } }],
    };
    expect(parseDirectionsSummary(response)).toEqual({ distanceKm: 34.3, durationMin: 50 });
  });
  it("renvoie null si la forme est inattendue", () => {
    expect(parseDirectionsSummary({ routes: [] })).toBeNull();
    expect(parseDirectionsSummary({ routes: [{ summary: { distance: "x" } }] })).toBeNull();
    expect(parseDirectionsSummary(null)).toBeNull();
  });
});

import { parseGeocodeFirst } from "@/lib/ejumpy-routing";

describe("parseGeocodeFirst", () => {
  it("lit le premier résultat (valeurs réelles du test du 02/01/2027 : Sète)", () => {
    const response = {
      features: [
        { geometry: { coordinates: [3.689653, 43.403553] }, properties: { label: "Sete, France" } },
      ],
    };
    expect(parseGeocodeFirst(response)).toEqual({
      label: "Sete, France",
      lng: 3.689653,
      lat: 43.403553,
    });
  });
  it("renvoie null sans résultat", () => {
    expect(parseGeocodeFirst({ features: [] })).toBeNull();
    expect(parseGeocodeFirst({})).toBeNull();
  });
});
