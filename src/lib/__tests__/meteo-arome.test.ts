import { describe, expect, it } from "bun:test";
import {
  AROME_HORIZON_HOURS,
  buildAromeForecast,
  candidateRuns,
  categoryFor,
  coverageId,
  formatRunId,
  gridBox,
  hourlyPrecipitation,
  localParts,
} from "@/lib/meteo-arome";

describe("runs AROME", () => {
  it("formate le run au format de couverture", () => {
    expect(formatRunId(new Date("2027-01-02T03:00:00Z"))).toBe("2027-01-02T03.00.00Z");
  });

  it("construit l'identifiant de couverture complet", () => {
    expect(coverageId("TEMPERATURE__X", new Date("2027-01-02T00:00:00Z"))).toBe(
      "TEMPERATURE__X___2027-01-02T00.00.00Z",
    );
  });

  it("choisit le run le plus récent déjà publié (délai de 4 h, pas de 3 h)", () => {
    const runs = candidateRuns(new Date("2027-01-02T14:30:00Z"), 2);
    expect(runs[0].toISOString()).toBe("2027-01-02T09:00:00.000Z");
    expect(runs[1].toISOString()).toBe("2027-01-02T06:00:00.000Z");
  });

  it("l'horizon couvre environ deux jours", () => {
    expect(AROME_HORIZON_HOURS).toBe(51);
  });
});

describe("maille", () => {
  it("encadre le point par deux mailles de 0,025°, en ordre croissant", () => {
    const box = gridBox(43.61, 3.8767);
    expect(box.latMin).toBeCloseTo(43.6, 4);
    expect(box.latMax).toBeCloseTo(43.625, 4);
    expect(box.lonMin).toBeCloseTo(3.875, 4);
    expect(box.lonMax).toBeCloseTo(3.9, 4);
  });
});

describe("précipitations", () => {
  it("transforme le cumul en valeurs horaires", () => {
    expect(hourlyPrecipitation([0.5, 0.8, 0.8, 1.3])).toEqual([0.5, 0.3, 0, 0.5]);
  });

  it("renvoie null pour une valeur manquante, sans inventer de zéro", () => {
    expect(hourlyPrecipitation([0.5, null, 1])).toEqual([0.5, null, null]);
  });
});

describe("catégorie", () => {
  const base = { cloudPct: 20, precipitationMm: 0, snowMm: 0, temperatureC: 12 };
  it("soleil, nuageux, pluie, neige", () => {
    expect(categoryFor(base)).toBe("soleil");
    expect(categoryFor({ ...base, cloudPct: 80 })).toBe("nuageux");
    expect(categoryFor({ ...base, precipitationMm: 1 })).toBe("pluie");
    expect(categoryFor({ ...base, snowMm: 0.5, temperatureC: 0 })).toBe("neige");
  });

  it("ne devine pas sans nébulosité", () => {
    expect(categoryFor({ ...base, cloudPct: null })).toBeNull();
  });
});

describe("heure locale", () => {
  it("convertit UTC en heure de Paris (hiver, UTC+1)", () => {
    const parts = localParts(new Date("2027-01-02T23:00:00Z"));
    expect(parts.date).toBe("2027-01-03");
    expect(parts.hour).toBe(0);
  });
});

describe("assemblage du calendrier", () => {
  it("regroupe par jour local et ne remplit pas les champs absents", () => {
    const forecast = buildAromeForecast({
      latitude: 43.61,
      longitude: 3.87,
      fetchedAt: new Date("2027-01-02T10:00:00Z"),
      points: [
        {
          validTime: new Date("2027-01-02T11:00:00Z"),
          temperatureK: 283.15,
          humidityPct: 70,
          precipitationMm: 0,
          cloudPct: 10,
          snowMm: null,
        },
        {
          validTime: new Date("2027-01-02T12:00:00Z"),
          temperatureK: 285.15,
          humidityPct: null,
          precipitationMm: 2,
          cloudPct: 90,
          snowMm: null,
        },
      ],
    });
    const day = forecast.days["2027-01-02"];
    expect(day.hours.map((h) => h.hour)).toEqual([12, 13]);
    expect(day.temperatureMax).toBeCloseTo(12, 1);
    expect(day.temperatureMin).toBeCloseTo(10, 1);
    expect(day.probabilityMax).toBeNull();
    expect(day.hours[0].probability).toBeNull();
    expect(day.hours[1].humidity).toBeNull();
    expect(day.precipitationSum).toBe(2);
  });
});
