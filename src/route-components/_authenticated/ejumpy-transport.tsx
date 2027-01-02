// E-Jumpy — Transport : contrôle de la charge utile, de la remorque et de la charge verticale.
import { useEffect, useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { getEjumpyParameter, getMyEjumpyVehicle } from "@/lib/ejumpy-vehicle";
import { checkTransport, type CheckResult, type TransportLimits } from "@/lib/ejumpy-transport";

const LIMIT_KEYS = {
  payloadKg: "payload_kg",
  towingBrakedKg: "towing_braked_kg",
  towingUnbrakedKg: "towing_unbraked_kg",
  verticalLoadMaxKg: "vertical_load_max_kg",
} as const;

const STATUS_STYLE: Record<CheckResult["status"], string> = {
  conforme: "text-primary font-medium",
  depassement: "text-destructive font-semibold",
  donnees_insuffisantes: "text-muted-foreground",
};

function parseKg(text: string): number | null {
  const value = Number(text.replace(",", "."));
  return text.trim() === "" || Number.isNaN(value) ? null : value;
}

export function EjumpyTransportPage() {
  const [limits, setLimits] = useState<TransportLimits | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadKg, setLoadKg] = useState("");
  const [trailerKg, setTrailerKg] = useState("");
  const [trailerBraked, setTrailerBraked] = useState(false);
  const [verticalKg, setVerticalKg] = useState("");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const vehicle = await getMyEjumpyVehicle();
        if (!vehicle) {
          if (!cancelled) setError("Aucun véhicule E-Jumpy. Créez-le dans Autonomie.");
          return;
        }
        const entries = await Promise.all(
          Object.entries(LIMIT_KEYS).map(async ([field, key]) => {
            const p = await getEjumpyParameter(vehicle.id, key);
            return [field, p ? p.value : null] as const;
          }),
        );
        const next = Object.fromEntries(entries) as unknown as TransportLimits;
        if (!cancelled) setLimits(next);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : "Chargement impossible.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const body = (() => {
    if (error) {
      return (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      );
    }
    if (!limits) return <p className="text-sm text-muted-foreground">Chargement…</p>;

    const result = checkTransport(limits, {
      loadKg: parseKg(loadKg),
      trailerMassKg: parseKg(trailerKg),
      trailerBraked,
      verticalLoadKg: parseKg(verticalKg),
    });
    const rows: { label: string; check: CheckResult }[] = [
      { label: "Charge utile", check: result.payload },
      { label: "Remorque", check: result.towing },
      { label: "Charge verticale", check: result.vertical },
    ];

    return (
      <>
        <Card>
          <CardContent className="space-y-4 p-5">
            <div className="space-y-2">
              <Label htmlFor="ej-load">Charge transportée (kg)</Label>
              <Input
                id="ej-load"
                inputMode="decimal"
                value={loadKg}
                onChange={(e) => setLoadKg(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ej-trailer">Masse de la remorque (kg)</Label>
              <Input
                id="ej-trailer"
                inputMode="decimal"
                value={trailerKg}
                onChange={(e) => setTrailerKg(e.target.value)}
              />
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="ej-braked"
                checked={trailerBraked}
                onCheckedChange={(v) => setTrailerBraked(v === true)}
              />
              <Label htmlFor="ej-braked">Remorque freinée</Label>
            </div>
            <div className="space-y-2">
              <Label htmlFor="ej-vertical">Charge verticale à l'attelage (kg)</Label>
              <Input
                id="ej-vertical"
                inputMode="decimal"
                value={verticalKg}
                onChange={(e) => setVerticalKg(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-3">
          {rows.map((row) => (
            <Card key={row.label}>
              <CardContent className="space-y-1 p-4">
                <p className="font-semibold">{row.label}</p>
                <p className={`text-sm ${STATUS_STYLE[row.check.status]}`}>{row.check.message}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      </>
    );
  })();

  return (
    <AppShell title="E-Jumpy — Transport">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <h1 className="font-serif text-2xl font-semibold">E-Jumpy — Transport</h1>
          <p className="text-sm text-muted-foreground">
            Vérifie la charge, la remorque et la charge verticale par rapport aux limites du
            véhicule.
          </p>
        </header>
        {body}
      </div>
    </AppShell>
  );
}
