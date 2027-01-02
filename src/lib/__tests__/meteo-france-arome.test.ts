import { describe, expect, it } from "bun:test";
import { parseAromeRows, parseHorizonHours, type AromeRow } from "@/lib/meteo-france-arome";

// Lignes reprises à l'identique du journal du workflow (run 53246257474).
const TEMP_ROWS: AromeRow[] = [
  {
    latitude: 43.6,
    longitude: 3.875,
    run: "2027-01-02",
    forecast_horizon: "1 days 00:00:00",
    t_2m: 279.56485,
    tirf: null,
  },
  {
    latitude: 43.6,
    longitude: 3.875,
    run: "2027-01-02",
    forecast_horizon: "1 days 03:00:00",
    t_2m: 278.793579,
    tirf: null,
  },
];
const RAIN_ROWS: AromeRow[] = [
  {
    latitude: 43.6,
    longitude: 3.875,
    run: "2027-01-02",
    forecast_horizon: "1 days 00:00:00",
    t_2m: null,
    tirf: 0.070312,
  },
  {
    latitude: 43.6,
    longitude: 3.875,
    run: "2027-01-02",
    forecast_horizon: "1 days 03:00:00",
    t_2m: null,
    tirf: 0,
  },
];

describe("parseHorizonHours", () => {
  it("convertit une échéance en heures", () => {
    expect(parseHorizonHours("1 days 03:00:00")).toBe(27);
    expect(parseHorizonHours("1 days 00:00:00")).toBe(24);
  });
  it("renvoie null pour un format inconnu", () => {
    expect(parseHorizonHours("03:00:00")).toBeNull();
  });
});

describe("parseAromeRows", () => {
  it("convertit les kelvins en degrés Celsius", () => {
    const points = parseAromeRows(TEMP_ROWS);
    expect(points[0].temperatureC).toBe(6.4);
    expect(points[1].temperatureC).toBe(5.6);
    expect(points[0].offsetHours).toBe(24);
  });
  it("conserve les précipitations en mm", () => {
    const points = parseAromeRows(RAIN_ROWS);
    expect(points[0].precipitationMm).toBe(0.070312);
    expect(points[0].temperatureC).toBeNull();
  });
  it("ignore les lignes dont l'échéance est illisible et trie par décalage", () => {
    const mixed: AromeRow[] = [
      { ...TEMP_ROWS[1], forecast_horizon: "1 days 03:00:00" },
      { ...TEMP_ROWS[0], forecast_horizon: "bad" },
      TEMP_ROWS[0],
    ];
    const points = parseAromeRows(mixed);
    expect(points.map((p) => p.offsetHours)).toEqual([24, 27]);
  });
});
