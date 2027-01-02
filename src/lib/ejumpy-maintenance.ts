// E-Jumpy — Maintenance : le véhicule est lié à un équipement du Parc (equipment.ejumpy_vehicle_id).
// La maintenance est donc pilotée depuis E-Jumpy, en réutilisant les tables existantes du Parc.
import { supabase } from "@/integrations/supabase/client";
import type { Equipment } from "@/lib/parc-materiel";

/** Équipement du Parc lié au véhicule E-Jumpy, ou null si le lien n'existe pas. */
export async function getVehicleEquipment(vehicleId: string): Promise<Equipment | null> {
  const { data, error } = await supabase
    .from("equipment")
    .select("*")
    .eq("ejumpy_vehicle_id", vehicleId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as Equipment | null) ?? null;
}
