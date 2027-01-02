// E-Jumpy — Trajectoire : calcul d'un itinéraire en voiture entre deux points (coordonnées saisies).
import { useState } from "react";
import { getDrivingRoute, type RoutingResult } from "@/lib/ejumpy-routing.functions";

function parseCoord(text: string): number | null {
  const value = Number(text.trim().replace(",", "."));
  return text.trim() === "" || Number.isNaN(value) ? null : value;
}

export function EjumpyTrajectoirePage() {
  const [fromLat, setFromLat] = useState("43.6108");
  const [fromLng, setFromLng] = useState("3.8767");
  const [toLat, setToLat] = useState("43.4000");
  const [toLng, setToLng] = useState("3.6970");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RoutingResult | null>(null);

  async function compute() {
    const points = [
      { lat: parseCoord(fromLat), lng: parseCoord(fromLng) },
      { lat: parseCoord(toLat), lng: parseCoord(toLng) },
    ];
    if (points.some((p) => p.lat === null || p.lng === null)) {
      setResult({ ok: false, reason: "Coordonnées incomplètes ou invalides." });
      return;
    }
    setBusy(true);
    try {
      const res = await getDrivingRoute({
        data: { points: points.map((p) => ({ lat: p.lat as number, lng: p.lng as number })) },
      });
      setResult(res);
    } catch (e) {
      setResult({ ok: false, reason: e instanceof Error ? e.message : "Calcul impossible." });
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
          Itinéraire en voiture entre deux points, calculé par OpenRouteService.
        </p>
      </header>

      <section className="grid grid-cols-2 gap-3">
        <label className="text-sm">
          Départ latitude
          <input className={field} value={fromLat} onChange={(e) => setFromLat(e.target.value)} />
        </label>
        <label className="text-sm">
          Départ longitude
          <input className={field} value={fromLng} onChange={(e) => setFromLng(e.target.value)} />
        </label>
        <label className="text-sm">
          Arrivée latitude
          <input className={field} value={toLat} onChange={(e) => setToLat(e.target.value)} />
        </label>
        <label className="text-sm">
          Arrivée longitude
          <input className={field} value={toLng} onChange={(e) => setToLng(e.target.value)} />
        </label>
      </section>

      <button type="button" onClick={compute} disabled={busy} className="rounded border px-4 py-2">
        {busy ? "Calcul…" : "Calculer l'itinéraire"}
      </button>

      {result && (
        <div className="rounded border p-3 text-sm">
          {result.ok ? (
            <p>
              Distance : {result.route.distanceKm} km — Durée estimée : {result.route.durationMin}{" "}
              min
            </p>
          ) : (
            <p className="text-red-700">Échec : {result.reason}</p>
          )}
        </div>
      )}
    </div>
  );
}
