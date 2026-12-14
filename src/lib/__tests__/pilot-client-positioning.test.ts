import { describe, expect, test } from "bun:test";
import { nonClassedReason, summarizeByZone } from "@/lib/pilot-client-positioning";
import type { ClientTimeValue } from "@/lib/pilot-time-value";

function row(p: Partial<ClientTimeValue> & { clientId: string }): ClientTimeValue {
  return {
    name: p.clientId,
    caHt: 1000,
    hours: 10,
    hoursBasis: "vendues",
    interventions: 1,
    charges: null,
    resultatBrut: null,
    caPerHour: 100,
    resultPerHour: 60,
    mainPrestation: null,
    zone: "strategique",
    rank: null,
    ...p,
  } as ClientTimeValue;
}

describe("summarizeByZone", () => {
  test("compte et CA par zone", () => {
    const s = summarizeByZone([
      row({ clientId: "a", caHt: 500, zone: "strategique" }),
      row({ clientId: "b", caHt: 300, zone: "non_classe", hours: 0 }),
      row({ clientId: "c", caHt: 200, zone: "chronophage" }),
    ]);
    expect(s.strategique).toEqual({ count: 1, caHt: 500 });
    expect(s.non_classe).toEqual({ count: 1, caHt: 300 });
    expect(s.chronophage).toEqual({ count: 1, caHt: 200 });
    expect(s.a_developper).toEqual({ count: 0, caHt: 0 });
  });
});

describe("nonClassedReason", () => {
  test("sans temps documenté", () => {
    expect(nonClassedReason(row({ clientId: "a", hours: 0, zone: "non_classe" }))).toContain(
      "Aucun temps",
    );
  });
  test("sans taux net", () => {
    expect(
      nonClassedReason(row({ clientId: "a", resultPerHour: null, zone: "non_classe" })),
    ).toContain("net");
  });
});
