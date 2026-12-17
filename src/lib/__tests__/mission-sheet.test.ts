import { describe, expect, it } from "bun:test";
import { missionFieldsFromSheet } from "@/lib/mission-sheet-fields";

describe("missionFieldsFromSheet", () => {
  it("reporte le lien, le client et la date de la fiche", () => {
    expect(
      missionFieldsFromSheet({ id: "s1", client_id: "c1", intervention_date: "2027-01-11" }),
    ).toEqual({ worksite_sheet_id: "s1", client_id: "c1", mission_date: "2027-01-11" });
  });

  it("accepte une fiche sans client rattaché", () => {
    expect(
      missionFieldsFromSheet({ id: "s2", client_id: null, intervention_date: "2026-12-20" }),
    ).toEqual({ worksite_sheet_id: "s2", client_id: null, mission_date: "2026-12-20" });
  });
});
