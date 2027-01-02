// E-Jumpy — accès aux données du véhicule (table ejumpy_vehicles).
// Toutes les requêtes passent par le client Supabase de l'utilisateur connecté :
// la sécurité repose sur les règles RLS (propriétaire uniquement).

import { supabase } from "@/integrations/supabase/client";
import { createEquipment } from "@/lib/parc-materiel";

export interface EjumpyVehicle {
  id: string;
  label: string;
  model: string;
  nominalBatteryKwh: number | null;
  usableBatteryKwh: number | null;
  usableBatteryStatus: "non_confirmee" | "confirmee";
  usableBatterySource: string | null;
  safetyReservePct: number;
}

interface VehicleRow {
  id: string;
  label: string;
  model: string;
  nominal_battery_kwh: number | null;
  usable_battery_kwh: number | null;
  usable_battery_status: string;
  usable_battery_source: string | null;
  safety_reserve_pct: number;
}

function toVehicle(row: VehicleRow): EjumpyVehicle {
  return {
    id: row.id,
    label: row.label,
    model: row.model,
    nominalBatteryKwh: row.nominal_battery_kwh,
    usableBatteryKwh: row.usable_battery_kwh,
    usableBatteryStatus: row.usable_battery_status === "confirmee" ? "confirmee" : "non_confirmee",
    usableBatterySource: row.usable_battery_source,
    safetyReservePct: row.safety_reserve_pct,
  };
}

/** Renvoie le premier véhicule E-Jumpy de l'utilisateur, ou null s'il n'en a pas encore. */
export async function getMyEjumpyVehicle(): Promise<EjumpyVehicle | null> {
  const { data, error } = await supabase
    .from("ejumpy_vehicles")
    .select(
      "id, label, model, nominal_battery_kwh, usable_battery_kwh, usable_battery_status, usable_battery_source, safety_reserve_pct",
    )
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return data ? toVehicle(data as VehicleRow) : null;
}

export interface CreateVehicleInput {
  label: string;
  nominalBatteryKwh: number | null;
  /** Capacité utile confirmée par l'utilisateur. null = non confirmée. */
  usableBatteryKwh: number | null;
  /** Source de la confirmation (obligatoire si usableBatteryKwh est renseignée). */
  usableBatterySource: string | null;
}

/** Crée le véhicule. La capacité n'est marquée « confirmée » que si une valeur et une source sont fournies. */
export async function createEjumpyVehicle(input: CreateVehicleInput): Promise<EjumpyVehicle> {
  const confirmed =
    input.usableBatteryKwh !== null &&
    input.usableBatteryKwh > 0 &&
    input.usableBatterySource !== null &&
    input.usableBatterySource.trim() !== "";
  const { data, error } = await supabase
    .from("ejumpy_vehicles")
    .insert({
      label: input.label.trim(),
      nominal_battery_kwh: input.nominalBatteryKwh,
      usable_battery_kwh: confirmed ? input.usableBatteryKwh : null,
      usable_battery_status: confirmed ? "confirmee" : "non_confirmee",
      usable_battery_source: confirmed ? input.usableBatterySource!.trim() : null,
    })
    .select(
      "id, label, model, nominal_battery_kwh, usable_battery_kwh, usable_battery_status, usable_battery_source, safety_reserve_pct",
    )
    .single();
  if (error) throw new Error(error.message);
  const vehicle = toVehicle(data as VehicleRow);

  // Le véhicule apparaît aussi dans le Parc matériel (lien par ejumpy_vehicle_id).
  try {
    await createEquipment({
      name: vehicle.label,
      category: "vehicule",
      status: "en_service",
      ejumpy_vehicle_id: vehicle.id,
    });
  } catch (linkError) {
    // Pas de véhicule orphelin : on annule la création E-Jumpy si le Parc échoue.
    await supabase.from("ejumpy_vehicles").delete().eq("id", vehicle.id);
    throw linkError instanceof Error ? linkError : new Error("Création dans le Parc impossible.");
  }
  return vehicle;
}

export interface EjumpyParameter {
  value: number;
  unit: string;
  provenance: string;
  source: string;
}

/** Paramètre sourcé d'un véhicule (ex. consommation de référence), ou null s'il n'existe pas. */
export async function getEjumpyParameter(
  vehicleId: string,
  key: string,
): Promise<EjumpyParameter | null> {
  const { data, error } = await supabase
    .from("ejumpy_parameters")
    .select("value, unit, provenance, source")
    .eq("vehicle_id", vehicleId)
    .eq("key", key)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return {
    value: Number(data.value),
    unit: data.unit,
    provenance: data.provenance,
    source: data.source,
  };
}

/**
 * Modifie le véhicule E-Jumpy et répercute le nom dans le Parc matériel.
 * Même règle que la création : capacité « confirmée » seulement si valeur et source sont fournies.
 */
export async function updateEjumpyVehicle(
  vehicleId: string,
  input: CreateVehicleInput,
): Promise<void> {
  const confirmed =
    input.usableBatteryKwh !== null &&
    input.usableBatteryKwh > 0 &&
    input.usableBatterySource !== null &&
    input.usableBatterySource.trim() !== "";
  const label = input.label.trim();
  const { error } = await supabase
    .from("ejumpy_vehicles")
    .update({
      label,
      nominal_battery_kwh: input.nominalBatteryKwh,
      usable_battery_kwh: confirmed ? input.usableBatteryKwh : null,
      usable_battery_status: confirmed ? "confirmee" : "non_confirmee",
      usable_battery_source: confirmed ? input.usableBatterySource!.trim() : null,
    })
    .eq("id", vehicleId);
  if (error) throw new Error(error.message);

  const { error: parcError } = await supabase
    .from("equipment")
    .update({ name: label })
    .eq("ejumpy_vehicle_id", vehicleId);
  if (parcError)
    throw new Error(`Véhicule mis à jour, mais pas le Parc matériel : ${parcError.message}`);
}
