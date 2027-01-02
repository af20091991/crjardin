// E-Jumpy — Trajectoire : itinéraire en voiture par adresses, avec étapes intermédiaires.
// Une étape peut aussi être saisie par coordonnées (latitude, longitude) si l'adresse ne suffit pas.
import { useState } from "react";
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

  const field = "mt-1 w-full rounded border px-3 py-2";

  return (
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <h1 className="text-2xl font-semibold">E-Jumpy — Trajectoire</h1>
        <p className="text-sm text-muted-foreground">
          Itinéraire en voiture avec étapes intermédiaires. Saisissez une adresse, ou des
          coordonnées si besoin.
        </p>
      </header>

      <section className="space-y-4">
        {stops.map((stop, index) => {
          const label =
            index === 0 ? "Départ" : index === stops.length - 1 ? "Arrivée" : `Étape ${index}`;
          return (
            <div key={stop.id} className="space-y-2 rounded border p-3">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium">{label}</span>
                {index > 0 && index < stops.length - 1 && (
                  <button
                    type="button"
                    className="text-sm underline"
                    onClick={() => removeStop(stop.id)}
                  >
                    Supprimer
                  </button>
                )}
              </div>
              <label className="block text-sm">
                Adresse
                <input
                  className={field}
                  value={stop.address}
                  placeholder="Ex. : Sète, France"
                  onChange={(e) => update(stop.id, { address: e.target.value })}
                />
              </label>
              <details className="text-sm">
                <summary className="cursor-pointer">Saisir des coordonnées à la place</summary>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  <label>
                    Latitude
                    <input
                      className={field}
                      value={stop.lat}
                      onChange={(e) => update(stop.id, { lat: e.target.value })}
                    />
                  </label>
                  <label>
                    Longitude
                    <input
                      className={field}
                      value={stop.lng}
                      onChange={(e) => update(stop.id, { lng: e.target.value })}
                    />
                  </label>
                </div>
              </details>
            </div>
          );
        })}
        <button type="button" onClick={addStop} className="rounded border px-4 py-2 text-sm">
          Ajouter une étape
        </button>
      </section>

      <button type="button" onClick={compute} disabled={busy} className="rounded border px-4 py-2">
        {busy ? "Calcul…" : "Calculer l'itinéraire"}
      </button>

      {outcome && (
        <div className="space-y-2 rounded border p-3 text-sm">
          {outcome.ok ? (
            <>
              <p>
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
            <p className="text-red-700">Échec : {outcome.reason}</p>
          )}
        </div>
      )}
    </div>
  );
}
