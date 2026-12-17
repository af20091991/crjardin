import type { MissionInput } from "@/lib/subcontractors";
import type { WorksiteSheet } from "@/lib/worksite";

/** Champs de la mission reportés depuis la fiche, pour qu'une intervention n'ait qu'une date et un client. */
export function missionFieldsFromSheet(
  sheet: Pick<WorksiteSheet, "id" | "client_id" | "intervention_date">,
): Pick<MissionInput, "worksite_sheet_id" | "client_id" | "mission_date"> {
  return {
    worksite_sheet_id: sheet.id,
    client_id: sheet.client_id,
    mission_date: sheet.intervention_date ?? "",
  };
}
