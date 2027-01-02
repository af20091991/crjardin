// E-Jumpy — Transport : contrôle de la charge utile, de la remorque et de la charge verticale.
import { useEffect, useState } from "react";
import { getEjumpyParameter, getMyEjumpyVehicle } from "@/lib/ejumpy-vehicle";
import { checkTransport, type CheckResult, type TransportLimits } from "@/lib/ejumpy-transport";

const LIMIT_KEYS = {
  payloadKg: "payload_kg",
  towingBrakedKg: "towing_braked_kg",
  towingUnbrakedKg: "towing_unbraked_kg",
  verticalLoadMaxKg: "vertical_load_max_kg",
} as const;

const STATUS_STYLE: Record<CheckResult["status"], string> = {
  conforme: "text-emerald-700",
  depassement: "text-red-700 font-semibold",
  donnees_insuffisantes: "text-amber-700",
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

  if (error) return <p className="p-4 text-red-700">{error}</p>;
  if (!limits) return <p className="p-4">Chargement…</p>;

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
    <div className="mx-auto max-w-2xl space-y-6 p-4">
      <header>
        <h1 className="text-2xl font-semibold">E-Jumpy — Transport</h1>
        <p className="text-sm text-muted-foreground">
          Vérifie la charge, la remorque et la charge verticale par rapport aux limites du véhicule.
        </p>
      </header>

      <section className="space-y-3">
        <label className="block">
          <span className="text-sm">Charge transportée (kg)</span>
          <input
            inputMode="decimal"
            className="mt-1 w-full rounded border px-3 py-2"
            value={loadKg}
            onChange={(e) => setLoadKg(e.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-sm">Masse de la remorque (kg)</span>
          <input
            inputMode="decimal"
            className="mt-1 w-full rounded border px-3 py-2"
            value={trailerKg}
            onChange={(e) => setTrailerKg(e.target.value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={trailerBraked}
            onChange={(e) => setTrailerBraked(e.target.checked)}
          />
          Remorque freinée
        </label>
        <label className="block">
          <span className="text-sm">Charge verticale à l'attelage (kg)</span>
          <input
            inputMode="decimal"
            className="mt-1 w-full rounded border px-3 py-2"
            value={verticalKg}
            onChange={(e) => setVerticalKg(e.target.value)}
          />
        </label>
      </section>

      <section className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded border p-3">
            <p className="text-sm font-medium">{row.label}</p>
            <p className={`text-sm ${STATUS_STYLE[row.check.status]}`}>{row.check.message}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
