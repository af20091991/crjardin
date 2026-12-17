import { supabase } from "@/integrations/supabase/client";
import {
  createMission,
  updateMission,
  type MissionInput,
  type SubcontractorMission,
} from "@/lib/subcontractors";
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

/**
 * Reporte la date et le client de la fiche sur la mission SST liée, pour que le calendrier
 * et les finances restent cohérents après une modification de la fiche.
 */
export async function syncMissionFromSheet(
  sheet: Pick<WorksiteSheet, "id" | "client_id" | "intervention_date">,
): Promise<void> {
  if (!sheet.intervention_date) return;
  const { data, error } = await supabase
    .from("subcontractor_missions")
    .select("id")
    .eq("worksite_sheet_id", sheet.id);
  if (error) throw error;
  const fields = { client_id: sheet.client_id, mission_date: sheet.intervention_date };
  for (const row of (data ?? []) as { id: string }[]) {
    await updateMission(row.id, fields);
  }
}

/**
 * Reporte la date et le client d'une mission sur sa fiche liée (sens mission → fiche).
 * Ne fait rien si la mission n'a pas de fiche.
 */
export async function syncSheetFromMission(
  mission: Pick<SubcontractorMission, "worksite_sheet_id" | "mission_date" | "client_id">,
): Promise<void> {
  if (!mission.worksite_sheet_id || !mission.mission_date) return;
  const { error } = await supabase
    .from("worksite_sheets")
    .update({ intervention_date: mission.mission_date.slice(0, 10), client_id: mission.client_id })
    .eq("id", mission.worksite_sheet_id);
  if (error) throw error;
}
