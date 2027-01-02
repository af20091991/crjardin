import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { toast } from "sonner";
import {
  computeSegment,
  DEFAULT_SAFETY_RESERVE_PCT,
  type SegmentResult,
} from "@/lib/ejumpy-autonomie";
import {
  createEjumpyVehicle,
  type EjumpyVehicle,
  getEjumpyParameter,
  getMyEjumpyVehicle,
  updateEjumpyVehicle,
} from "@/lib/ejumpy-vehicle";

const CONSUMPTION_KEY = "consumption_wltp_teh_kwh_100km";

const DEFAULT_SOURCE = "Confirmée par le propriétaire (déclaration du 01/01/2027)";

function parseNumber(value: string): number | null {
  const n = Number(value.replace(",", "."));
  return value.trim() === "" || !Number.isFinite(n) ? null : n;
}

function statusMessage(result: SegmentResult): string {
  switch (result.status) {
    case "suffisant":
      return "Trajet possible : la réserve de sécurité est respectée.";
    case "energie_insuffisante":
      return "Trajet non possible sans recharge : la réserve de sécurité n'est pas respectée.";
    case "donnees_insuffisantes":
      return "Calcul impossible : la capacité utile n'est pas confirmée.";
    case "entree_invalide":
      return `Saisie invalide (${result.issues.join(", ")}).`;
  }
}

export function EjumpyAutonomiePage() {
  const queryClient = useQueryClient();
  const {
    data: vehicle,
    isLoading,
    error,
  } = useQuery({
    queryKey: ["ejumpy-vehicle"],
    queryFn: getMyEjumpyVehicle,
  });

  const { data: consumptionRef } = useQuery({
    queryKey: ["ejumpy-param", vehicle?.id, CONSUMPTION_KEY],
    queryFn: () => getEjumpyParameter(vehicle!.id, CONSUMPTION_KEY),
    enabled: !!vehicle?.id,
  });

  const [label, setLabel] = useState("Citroën ë-Jumpy XL");
  const [nominal, setNominal] = useState("75");
  const [usable, setUsable] = useState("69");
  const [confirm, setConfirm] = useState(false);
  const [saving, setSaving] = useState(false);

  const [distance, setDistance] = useState("");
  const [consumption, setConsumption] = useState("");
  const [batteryStart, setBatteryStart] = useState("");

  useEffect(() => {
    if (consumptionRef && consumption === "") setConsumption(String(consumptionRef.value));
  }, [consumptionRef, consumption]);

  async function handleCreate() {
    const usableKwh = confirm ? parseNumber(usable) : null;
    setSaving(true);
    try {
      await createEjumpyVehicle({
        label: label || "Véhicule E-Jumpy",
        nominalBatteryKwh: parseNumber(nominal),
        usableBatteryKwh: usableKwh,
        usableBatterySource: confirm ? DEFAULT_SOURCE : null,
      });
      await queryClient.invalidateQueries({ queryKey: ["ejumpy-vehicle"] });
      toast.success("Véhicule enregistré.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible.");
    } finally {
      setSaving(false);
    }
  }

  const result =
    vehicle !== null && vehicle !== undefined
      ? computeSegment({
          distanceKm: parseNumber(distance) ?? NaN,
          consumptionKwhPer100Km: parseNumber(consumption) ?? NaN,
          batteryStartKwh: parseNumber(batteryStart) ?? NaN,
          usableCapacityKwh:
            vehicle.usableBatteryStatus === "confirmee" ? vehicle.usableBatteryKwh : null,
          safetyReservePct: vehicle.safetyReservePct ?? DEFAULT_SAFETY_RESERVE_PCT,
        })
      : null;

  return (
    <AppShell title="E-Jumpy — Autonomie">
      <div className="mx-auto max-w-3xl space-y-5">
        {isLoading && <p className="text-sm text-muted-foreground">Chargement…</p>}
        {error && (
          <Alert variant="destructive">
            <AlertDescription>
              Impossible de charger le véhicule :{" "}
              {error instanceof Error ? error.message : "erreur"}
            </AlertDescription>
          </Alert>
        )}

        {!isLoading && !error && vehicle === null && (
          <Card>
            <CardContent className="space-y-4 p-5">
              <h2 className="font-serif text-lg font-semibold">Enregistrer le véhicule</h2>
              <p className="text-sm text-muted-foreground">
                Aucun véhicule E-Jumpy n'est enregistré. La capacité utile n'est utilisée que si
                vous la confirmez.
              </p>
              <div className="space-y-2">
                <Label htmlFor="ej-label">Nom du véhicule</Label>
                <Input id="ej-label" value={label} onChange={(e) => setLabel(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ej-nominal">Capacité nominale (kWh, valeur commerciale)</Label>
                <Input
                  id="ej-nominal"
                  inputMode="decimal"
                  value={nominal}
                  onChange={(e) => setNominal(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="ej-usable">Capacité utile (kWh)</Label>
                <Input
                  id="ej-usable"
                  inputMode="decimal"
                  value={usable}
                  onChange={(e) => setUsable(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2">
                <Checkbox
                  id="ej-confirm"
                  checked={confirm}
                  onCheckedChange={(v) => setConfirm(v === true)}
                />
                <Label htmlFor="ej-confirm">Je confirme cette capacité utile</Label>
              </div>
              <Button onClick={handleCreate} disabled={saving}>
                {saving ? "Enregistrement…" : "Enregistrer le véhicule"}
              </Button>
            </CardContent>
          </Card>
        )}

        {vehicle && (
          <>
            <Card>
              <CardContent className="space-y-1 p-5 text-sm">
                <p className="font-semibold">{vehicle.label}</p>
                <p>
                  Capacité utile :{" "}
                  {vehicle.usableBatteryStatus === "confirmee" && vehicle.usableBatteryKwh !== null
                    ? `${vehicle.usableBatteryKwh} kWh (confirmée)`
                    : "non confirmée — aucun calcul d'autonomie n'est possible"}
                </p>
                <p>Réserve de sécurité : {vehicle.safetyReservePct} %</p>
              </CardContent>
            </Card>

            <VehicleEditCard vehicle={vehicle} />

            <Card>
              <CardContent className="space-y-4 p-5">
                <h2 className="font-serif text-lg font-semibold">Calcul d'un segment</h2>
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="space-y-2">
                    <Label htmlFor="ej-distance">Distance (km)</Label>
                    <Input
                      id="ej-distance"
                      inputMode="decimal"
                      value={distance}
                      onChange={(e) => setDistance(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ej-conso">Consommation (kWh/100 km)</Label>
                    <Input
                      id="ej-conso"
                      inputMode="decimal"
                      value={consumption}
                      onChange={(e) => setConsumption(e.target.value)}
                    />
                    {consumptionRef && (
                      <p className="text-xs text-muted-foreground">
                        Valeur de référence pré-remplie : {consumptionRef.value} kWh/100 km (WLTP,
                        cycle normalisé, non mesuré). Source : {consumptionRef.source}
                      </p>
                    )}
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="ej-start">Batterie au départ (kWh)</Label>
                    <Input
                      id="ej-start"
                      inputMode="decimal"
                      value={batteryStart}
                      onChange={(e) => setBatteryStart(e.target.value)}
                    />
                  </div>
                </div>
                {result && (
                  <div className="space-y-1 text-sm">
                    <p className="font-semibold">{statusMessage(result)}</p>
                    {result.energyKwh !== null && (
                      <p>Énergie consommée : {result.energyKwh.toFixed(2)} kWh</p>
                    )}
                    {result.batteryEndKwh !== null && (
                      <p>
                        Batterie à l'arrivée : {result.batteryEndKwh.toFixed(2)} kWh
                        {result.batteryEndPct !== null && ` (${result.batteryEndPct.toFixed(0)} %)`}
                      </p>
                    )}
                    {result.rechargeNeededKwh !== null && result.rechargeNeededKwh > 0 && (
                      <p>
                        Énergie à recharger pour la réserve : {result.rechargeNeededKwh.toFixed(2)}{" "}
                        kWh
                      </p>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}

function VehicleEditCard({ vehicle }: { vehicle: EjumpyVehicle }) {
  const queryClient = useQueryClient();
  const [open, setOpen] = useState(false);
  const [label, setLabel] = useState(vehicle.label);
  const [nominal, setNominal] = useState(String(vehicle.nominalBatteryKwh ?? ""));
  const [usable, setUsable] = useState(String(vehicle.usableBatteryKwh ?? ""));
  const [confirm, setConfirm] = useState(vehicle.usableBatteryStatus === "confirmee");
  const [saving, setSaving] = useState(false);

  async function handleSave() {
    setSaving(true);
    try {
      await updateEjumpyVehicle(vehicle.id, {
        label: label || "Véhicule E-Jumpy",
        nominalBatteryKwh: parseNumber(nominal),
        usableBatteryKwh: confirm ? parseNumber(usable) : null,
        usableBatterySource: confirm ? (vehicle.usableBatterySource ?? DEFAULT_SOURCE) : null,
      });
      await queryClient.invalidateQueries({ queryKey: ["ejumpy-vehicle"] });
      setOpen(false);
      toast.success("Véhicule mis à jour (et Parc matériel).");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Mise à jour impossible.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center justify-between">
          <h2 className="font-serif text-lg font-semibold">Modifier le véhicule</h2>
          <Button variant="outline" onClick={() => setOpen((v) => !v)}>
            {open ? "Fermer" : "Modifier"}
          </Button>
        </div>
        {open && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="ej-edit-label">Nom du véhicule</Label>
              <Input id="ej-edit-label" value={label} onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ej-edit-nominal">Capacité nominale (kWh)</Label>
              <Input
                id="ej-edit-nominal"
                inputMode="decimal"
                value={nominal}
                onChange={(e) => setNominal(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ej-edit-usable">Capacité utile (kWh)</Label>
              <Input
                id="ej-edit-usable"
                inputMode="decimal"
                value={usable}
                onChange={(e) => setUsable(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="ej-confirm-edit"
                checked={confirm}
                onCheckedChange={(v) => setConfirm(v === true)}
              />
              <Label htmlFor="ej-confirm-edit">Capacité utile confirmée</Label>
            </div>
            <Button onClick={handleSave} disabled={saving}>
              {saving ? "Enregistrement…" : "Enregistrer les modifications"}
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
