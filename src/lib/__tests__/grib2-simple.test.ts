import { describe, expect, it } from "bun:test";
import { decodeGrib2Simple, valueAtNearest } from "@/lib/grib2-simple";

// Message GRIB2 réel (187 octets) : température 2 m AROME, échéance J+1, zone Montpellier.
// Valeurs de référence obtenues par la bibliothèque officielle meteole le 02/01/2027.
const FIXTURE_B64 =
  "R1JJQv//AAIAAAAAAAAAuwAAABUBAFUAAA8AAQfrAQIJAAAAAQAAAEgDAAAAAAQAAAAABv///////////////////wAAAAIAAAACAAAAAP////8CmaooADq/EDACmUiAADsguAAAYagAAGGoAAAAACIEAAAAAAAAAv/MAAAAAQAAABhnAAAAAAL///////8AAAAVBQAAAAQAAEOLpDCAEAAAEAAAAAAGBv8AAAANBwSAVQAAAIdANzc3Nw==";

function throws(fn: () => unknown): boolean {
  try {
    fn();
    return false;
  } catch {
    return true;
  }
}

const bytes = Uint8Array.from(atob(FIXTURE_B64), (c) => c.charCodeAt(0));

describe("decodeGrib2Simple", () => {
  const field = decodeGrib2Simple(bytes);

  it("lit la grille lat/lon (2 x 2, pas de 0,025°)", () => {
    expect(field.grid.ni).toBe(2);
    expect(field.grid.nj).toBe(2);
    expect(field.grid.di).toBeCloseTo(0.025, 6);
    expect(field.grid.dj).toBeCloseTo(0.025, 6);
  });

  it("retrouve les valeurs de référence de la bibliothèque officielle (kelvins)", () => {
    expect(valueAtNearest(field, 43.625, 3.85)).toBeCloseTo(279.3003, 3);
    expect(valueAtNearest(field, 43.625, 3.875)).toBeCloseTo(279.61475, 3);
    expect(valueAtNearest(field, 43.6, 3.85)).toBeCloseTo(279.2827, 3);
    expect(valueAtNearest(field, 43.6, 3.875)).toBeCloseTo(279.81104, 3);
  });

  it("renvoie null hors de la grille", () => {
    expect(valueAtNearest(field, 50, 3.85)).toBeNull();
  });

  it("refuse un fichier qui n'est pas du GRIB", () => {
    expect(throws(() => decodeGrib2Simple(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8, 9])))).toBe(
      true,
    );
  });
});
