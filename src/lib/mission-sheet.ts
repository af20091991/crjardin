import { createMission, type MissionInput, type SubcontractorMission } from "@/lib/subcontractors";
import { missionFieldsFromSheet } from "@/lib/mission-sheet-fields";
import {
  createWorksiteSheet,
  deleteWorksiteSheet,
  type WorksiteSheet,
  type WorksiteSheetInput,
} from "@/lib/worksite";

/**
 * Crée une intervention complète : la fiche de chantier, puis la mission SST liée.
 * Si la mission échoue, la fiche créée est supprimée (pas de fiche orpheline).
 */
export async function createMissionWithSheet(params: {
  sheet: WorksiteSheetInput;
  mission: Omit<MissionInput, "worksite_sheet_id" | "client_id" | "mission_date">;
}): Promise<{ sheet: WorksiteSheet; mission: SubcontractorMission }> {
  if (!params.sheet.intervention_date) {
    throw new Error("Une date d'intervention est obligatoire pour créer la mission.");
  }
  const sheet = await createWorksiteSheet(params.sheet);
  try {
    const mission = await createMission({ ...params.mission, ...missionFieldsFromSheet(sheet) });
    return { sheet, mission };
  } catch (err) {
    await deleteWorksiteSheet(sheet.id).catch(() => undefined);
    throw err;
  }
}
