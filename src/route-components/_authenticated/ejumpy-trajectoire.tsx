// E-Jumpy — Trajectoire : itinéraire en voiture par adresses, avec étapes intermédiaires.
// Une étape peut aussi être saisie par coordonnées (latitude, longitude) si l'adresse ne suffit pas.
import { useState } from "react";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { geocodeAddress, getDrivingRoute } from "@/lib/ejumpy-routing.functions";
import type { LngLat, RouteSummary } from "@/lib/ejumpy-routing";

interface Stop {
  id: number;
  address: string;
  lat: string;
  lng: string;
}

type Outcome = { ok: true; route: RouteSummary; labels: string[] } | { ok: false; reason: string };

let nextId = 3;

function parseCoord(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || Number.isNaN(value) ? null : value;
}

export function EjumpyTrajectoirePage() {
  const [stops, setStops] = useState<Stop[]>([
    { id: 1, address: "", lat: "", lng: "" },
    { id: 2, address: "", lat: "", lng: "" },
  ]);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  const update = (id: number, patch: Partial<Stop>) =>
    setStops((list) => list.map((s) => (s.id === id ? { ...s, ...patch } : s)));

  function addStop() {
    // Une étape intermédiaire est insérée avant la dernière (arrivée).
    setStops((list) => [
      ...list.slice(0, -1),
      { id: nextId++, address: "", lat: "", lng: "" },
      list[list.length - 1],
    ]);
  }

  function removeStop(id: number) {
    setStops((list) => (list.length > 2 ? list.filter((s) => s.id !== id) : list));
  }

  async function compute() {
    setBusy(true);
    setOutcome(null);
    try {
      const points: LngLat[] = [];
      const labels: string[] = [];
      for (const stop of stops) {
        const lat = parseCoord(stop.lat);
        const lng = parseCoord(stop.lng);
        if (lat !== null && lng !== null) {
          points.push({ lat, lng });
          labels.push(`${lat}, ${lng}`);
          continue;
        }
        const address = stop.address.trim();
        if (address === "") {
          setOutcome({
            ok: false,
            reason: "Une étape est vide : saisissez une adresse ou des coordonnées.",
          });
          return;
        }
        const geo = await geocodeAddress({ data: { text: address } });
        if (!geo.ok) {
          setOutcome({ ok: false, reason: geo.reason });
          return;
        }
        points.push({ lat: geo.place.lat, lng: geo.place.lng });
        labels.push(geo.place.label);
      }
      const res = await getDrivingRoute({ data: { points } });
      setOutcome(
        res.ok ? { ok: true, route: res.route, labels } : { ok: false, reason: res.reason },
      );
    } catch (e) {
      setOutcome({ ok: false, reason: e instanceof Error ? e.message : "Calcul impossible." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell title="E-Jumpy — Trajectoire">
      <div className="mx-auto max-w-3xl space-y-5">
        <header>
          <h1 className="font-serif text-2xl font-semibold">E-Jumpy — Trajectoire</h1>
          <p className="text-sm text-muted-foreground">
            Itinéraire en voiture avec étapes intermédiaires. Saisissez une adresse, ou des
            coordonnées si besoin.
          </p>
        </header>

        {stops.map((stop, index) => {
          const label =
            index === 0 ? "Départ" : index === stops.length - 1 ? "Arrivée" : `Étape ${index}`;
          const isIntermediate = index > 0 && index < stops.length - 1;
          return (
            <Card key={stop.id}>
              <CardContent className="space-y-4 p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-serif text-lg font-semibold">{label}</h2>
                  {isIntermediate && (
                    <Button variant="outline" size="sm" onClick={() => removeStop(stop.id)}>
                      Supprimer
                    </Button>
                  )}
                </div>
                <div className="space-y-2">
                  <Label htmlFor={`ej-addr-${stop.id}`}>Adresse</Label>
                  <Input
                    id={`ej-addr-${stop.id}`}
                    value={stop.address}
                    placeholder="Ex. : Sète, France"
                    onChange={(e) => update(stop.id, { address: e.target.value })}
                  />
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer text-muted-foreground">
                    Saisir des coordonnées à la place
                  </summary>
                  <div className="mt-3 grid grid-cols-2 gap-3">
                    <div className="space-y-2">
                      <Label htmlFor={`ej-lat-${stop.id}`}>Latitude</Label>
                      <Input
                        id={`ej-lat-${stop.id}`}
                        value={stop.lat}
                        onChange={(e) => update(stop.id, { lat: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor={`ej-lng-${stop.id}`}>Longitude</Label>
                      <Input
                        id={`ej-lng-${stop.id}`}
                        value={stop.lng}
                        onChange={(e) => update(stop.id, { lng: e.target.value })}
                      />
                    </div>
                  </div>
                </details>
              </CardContent>
            </Card>
          );
        })}

        <div className="flex flex-wrap gap-3">
          <Button variant="outline" onClick={addStop}>
            Ajouter une étape
          </Button>
          <Button onClick={compute} disabled={busy}>
            {busy ? "Calcul…" : "Calculer l'itinéraire"}
          </Button>
        </div>

        {outcome && (
          <Card>
            <CardContent className="space-y-3 p-5 text-sm">
              {outcome.ok ? (
                <>
                  <p className="font-semibold">
                    Distance : {outcome.route.distanceKm} km — Durée estimée :{" "}
                    {outcome.route.durationMin} min
                  </p>
                  <ul className="list-disc pl-5 text-muted-foreground">
                    {outcome.labels.map((l, i) => (
                      <li key={i}>{l}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <Alert variant="destructive">
                  <AlertDescription>Échec : {outcome.reason}</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>
        )}
      </div>
    </AppShell>
  );
}
