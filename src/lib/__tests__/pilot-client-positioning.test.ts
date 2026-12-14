import { describe, expect, test } from "bun:test";
import {
  classifyPositioning,
  fidelityScore,
  summarizePositioning,
} from "@/lib/pilot-client-positioning";
import type { ClientTimeValue } from "@/lib/pilot-time-value";

function row(p: Partial<ClientTimeValue> & { clientId: string }): ClientTimeValue {
  return {
    name: p.clientId,
    caHt: 1000,
    hours: 10,
    hoursBasis: "reelles",
    interventions: 1,
    charges: null,
    resultatBrut: null,
    caPerHour: 100,
    resultPerHour: 100,
    mainPrestation: null,
    zone: "non_classe",
    rank: null,
    ...p,
  };
}

const sales = (clientId: string, years: number[], count: number) =>
  Array.from({ length: count }, (_, i) => ({
    client_id: clientId,
    entry_date: `${years[i % years.length]}-05-01`,
  }));

describe("fidelityScore", () => {
  test("aucune vente : pas de score inventé", () => {
    expect(fidelityScore(0, 0)).toBeNull();
  });
  test("plafonds atteints : score maximal", () => {
    expect(fidelityScore(3, 5)).toBe(100);
    expect(fidelityScore(9, 40)).toBe(100);
  });
  test("une seule vente sur un exercice : score faible", () => {
    expect(fidelityScore(1, 1)).toBe(Math.round((1 / 3) * 50 + (1 / 5) * 50));
  });
});

describe("classifyPositioning", () => {
  const target = 60;

  test("rentable et fidèle : à cultiver", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: 90 })],
      entries: sales("a", [2024, 2025, 2026], 5),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("cultiver");
  });

  test("rentable mais peu récurrent : à fidéliser", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: 90 })],
      entries: sales("a", [2026], 1),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("fideliser");
  });

  test("fidèle mais sous la cible : à optimiser", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: 20 })],
      entries: sales("a", [2024, 2025, 2026], 5),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("optimiser");
  });

  test("sous la cible et peu récurrent : à requalifier", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: 20 })],
      entries: sales("a", [2026], 1),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("requalifier");
  });

  test("aucun temps documenté : non classé, sans valeur inventée", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", hours: 0, hoursBasis: "aucune" })],
      entries: sales("a", [2026], 2),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("non_classe");
  });

  test("temps issu des ventes (vendues) : classé comme les autres", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: 90, hoursBasis: "vendues" })],
      entries: sales("a", [2024, 2025, 2026], 5),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("cultiver");
  });

  test("aucune rentabilité calculable : non classé", () => {
    const [c] = classifyPositioning({
      rows: [row({ clientId: "a", resultPerHour: null, caPerHour: null })],
      entries: sales("a", [2026], 2),
      targetHourlyRate: target,
    });
    expect(c.quadrant).toBe("non_classe");
  });

  test("synthèse : comptes et CA par quadrant", () => {
    const rows = classifyPositioning({
      rows: [
        row({ clientId: "a", caHt: 500, resultPerHour: 90 }),
        row({ clientId: "b", caHt: 300, hours: 0 }),
      ],
      entries: [...sales("a", [2024, 2025, 2026], 5), ...sales("b", [2026], 1)],
      targetHourlyRate: target,
    });
    const s = summarizePositioning(rows);
    expect(s.cultiver).toEqual({ count: 1, caHt: 500 });
    expect(s.non_classe).toEqual({ count: 1, caHt: 300 });
  });
});
