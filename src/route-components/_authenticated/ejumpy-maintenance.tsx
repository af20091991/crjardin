// E-Jumpy — Maintenance : échéances, historique et ajout d'interventions du véhicule.
import type { ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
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

  const notice = (message: ReactNode) => (
    <AppShell title="E-Jumpy — Maintenance">
      <div className="mx-auto max-w-3xl space-y-5">
        <h1 className="font-serif text-2xl font-semibold">E-Jumpy — Maintenance</h1>
        <Card>
          <CardContent className="p-5 text-sm">{message}</CardContent>
        </Card>
      </div>
    </AppShell>
  );

  if (vehicleQuery.isLoading || equipmentQuery.isLoading) return notice("Chargement…");
  if (!vehicle) {
    return notice(
      <>
        Aucun véhicule E-Jumpy. Créez-le dans{" "}
        <Link to="/ejumpy-autonomie" className="underline">
          Autonomie
        </Link>
        .
      </>,
    );
  }
  if (!equipment) {
    return notice("Le véhicule n'est pas lié à un équipement du Parc matériel.");
  }

  const schedules = schedulesQuery.data ?? [];
  const history = historyQuery.data ?? [];

  return (
    <AppShell title="E-Jumpy — Maintenance">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <h1 className="font-serif text-2xl font-semibold">E-Jumpy — Maintenance</h1>
          <p className="text-sm text-muted-foreground">{equipment.name}</p>
        </header>

        <section className="space-y-3">
          <h2 className="font-serif text-lg font-semibold">Échéances</h2>
          {schedules.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune échéance prévue.</p>
          ) : (
            schedules.map((s) => {
              const urgency = maintenanceUrgency(s.next_due_date);
              return (
                <Card key={s.id}>
                  <CardContent className="flex items-center justify-between gap-4 p-4">
                    <div>
                      <p className="font-semibold">{s.maintenance_type_name}</p>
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
                  </CardContent>
                </Card>
              );
            })
          )}
        </section>

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-serif text-lg font-semibold">Historique</h2>
            <AddMaintenanceDialog equipmentId={equipmentId} onCreated={refresh} />
          </div>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucune intervention enregistrée.</p>
          ) : (
            history.map((m) => (
              <Card key={m.id}>
                <CardContent className="space-y-1 p-4 text-sm">
                  <p className="font-semibold">
                    {new Date(m.maintenance_date).toLocaleDateString("fr-FR")}
                  </p>
                  <p>{m.description}</p>
                  {m.cost !== null && <p className="text-muted-foreground">{m.cost} €</p>}
                </CardContent>
              </Card>
            ))
          )}
        </section>
      </div>
    </AppShell>
  );
}
