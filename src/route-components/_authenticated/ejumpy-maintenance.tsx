// E-Jumpy — Maintenance : échéances, historique et ajout d'interventions du véhicule.
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AddMaintenanceDialog } from "@/components/pilot/parc-materiel/AddMaintenanceDialog";
import { CompleteMaintenanceDialog } from "@/components/pilot/parc-materiel/CompleteMaintenanceDialog";
import { getMyEjumpyVehicle } from "@/lib/ejumpy-vehicle";
import { getVehicleEquipment } from "@/lib/ejumpy-maintenance";
import {
  listMaintenanceFor,
  listMaintenanceSchedules,
  maintenanceUrgency,
} from "@/lib/parc-materiel";

export function EjumpyMaintenancePage() {
  const vehicleQuery = useQuery({ queryKey: ["ejumpy", "vehicle"], queryFn: getMyEjumpyVehicle });
  const vehicle = vehicleQuery.data;
  const equipmentQuery = useQuery({
    queryKey: ["ejumpy", "maintenance-equipment", vehicle?.id],
    queryFn: () => getVehicleEquipment(vehicle!.id),
    enabled: !!vehicle,
  });
  const equipment = equipmentQuery.data;
  const equipmentId = equipment?.id ?? "";
  const schedulesQuery = useQuery({
    queryKey: ["ejumpy", "maintenance-schedules", equipmentId],
    queryFn: () => listMaintenanceSchedules(equipmentId),
    enabled: !!equipmentId,
  });
  const historyQuery = useQuery({
    queryKey: ["ejumpy", "maintenance-history", equipmentId],
    queryFn: () => listMaintenanceFor(equipmentId),
    enabled: !!equipmentId,
  });
  const refresh = () => {
    schedulesQuery.refetch();
    historyQuery.refetch();
  };

  if (vehicleQuery.isLoading || equipmentQuery.isLoading) return <p className="p-4">Chargement…</p>;
  if (!vehicle) {
    return (
      <p className="p-4">
        Aucun véhicule E-Jumpy. Créez-le dans{" "}
        <Link to="/ejumpy-autonomie" className="underline">
          Autonomie
        </Link>
        .
      </p>
    );
  }
  if (!equipment) {
    return <p className="p-4">Le véhicule n'est pas lié à un équipement du Parc matériel.</p>;
  }

  const schedules = schedulesQuery.data ?? [];
  const history = historyQuery.data ?? [];

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <h1 className="text-2xl font-semibold">E-Jumpy — Maintenance</h1>
        <p className="text-sm text-muted-foreground">{equipment.name}</p>
      </header>

      <section className="space-y-2">
        <h2 className="text-base font-medium">Échéances</h2>
        {schedules.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune échéance prévue.</p>
        ) : (
          schedules.map((s) => {
            const urgency = maintenanceUrgency(s.next_due_date);
            return (
              <div key={s.id} className="flex items-center justify-between rounded border p-3">
                <div>
                  <p className="font-medium">{s.maintenance_type_name}</p>
                  <p className="text-sm text-muted-foreground">
                    Échéance : {new Date(s.next_due_date).toLocaleDateString("fr-FR")}
                    {urgency === "overdue"
                      ? " — en retard"
                      : urgency === "soon"
                        ? " — bientôt"
                        : ""}
                  </p>
                </div>
                <CompleteMaintenanceDialog scheduleId={s.id} onCompleted={refresh} />
              </div>
            );
          })
        )}
      </section>

      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-medium">Historique</h2>
          <AddMaintenanceDialog equipmentId={equipmentId} onCreated={refresh} />
        </div>
        {history.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune intervention enregistrée.</p>
        ) : (
          history.map((m) => (
            <div key={m.id} className="rounded border p-3 text-sm">
              <p className="font-medium">
                {new Date(m.maintenance_date).toLocaleDateString("fr-FR")}
              </p>
              <p>{m.description}</p>
              {m.cost !== null && <p className="text-muted-foreground">{m.cost} €</p>}
            </div>
          ))
        )}
      </section>
    </div>
  );
}
