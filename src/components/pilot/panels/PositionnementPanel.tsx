import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChartContainer, ChartTooltip } from "@/components/ui/chart";
import {
  CartesianGrid,
  ReferenceLine,
  Scatter,
  ScatterChart,
  XAxis,
  YAxis,
  ZAxis,
} from "@/components/ui/lazy-recharts";
import { Target } from "lucide-react";
import { usePilotData } from "@/components/pilot/usePilotData";
import { usePilotMode, usePilotPeriod, usePilotYear } from "@/lib/pilot-mode";
import { DEFAULT_SETTINGS, formatEuro } from "@/lib/pilot";
import { fetchHoursLedger } from "@/lib/pilot-hours-ledger";
import { listChargeRows } from "@/lib/pilot-charges";
import { entriesForMode, hoursLedgerForMode, chargeRowsForMode } from "@/lib/pilot-realized";
import {
  analyzeTimeValue,
  defaultTimeValueFilters,
  type TimeValueFilters,
} from "@/lib/pilot-time-value";
import {
  classifyPositioning,
  FIDELITY_THRESHOLD,
  POSITIONING_META,
  summarizePositioning,
  type PositioningQuadrant,
} from "@/lib/pilot-client-positioning";

const QUADRANTS: PositioningQuadrant[] = ["cultiver", "fideliser", "optimiser", "requalifier"];

export function PositionnementPanel() {
  const { mode } = usePilotMode();
  const { period } = usePilotPeriod();
  const { year: pilotYear } = usePilotYear();
  const { entries, settings, clients } = usePilotData();

  const ledger = useQuery({
    queryKey: ["pilot-hours-ledger-all", mode, period],
    queryFn: () => fetchHoursLedger(undefined, { mode, period }),
  });
  const charges = useQuery({ queryKey: ["pilot-charge-rows"], queryFn: listChargeRows });

  const filters: TimeValueFilters = useMemo(() => defaultTimeValueFilters(pilotYear), [pilotYear]);

  const realEntries = useMemo(
    () => entriesForMode(entries.data ?? [], mode, undefined, period),
    [entries.data, mode, period],
  );
  const realLedger = useMemo(
    () => hoursLedgerForMode(ledger.data ?? [], mode, undefined, period),
    [ledger.data, mode, period],
  );
  const realCharges = useMemo(
    () => chargeRowsForMode(charges.data ?? [], mode, undefined, period),
    [charges.data, mode, period],
  );

  const clientNames = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of clients.data ?? []) m.set(c.id, c.name);
    return m;
  }, [clients.data]);

  const target = settings.data?.target_hourly_rate ?? DEFAULT_SETTINGS.target_hourly_rate;

  const analysis = useMemo(
    () =>
      analyzeTimeValue({
        entries: realEntries,
        ledger: realLedger,
        chargeRows: realCharges,
        clientNames,
        filters,
        targetHourlyRate: target,
      }),
    [realEntries, realLedger, realCharges, clientNames, filters, target],
  );

  const positioned = useMemo(
    () =>
      classifyPositioning({
        rows: analysis.clients,
        entries: realEntries,
        targetHourlyRate: target,
      }),
    [analysis.clients, realEntries, target],
  );

  const summary = useMemo(() => summarizePositioning(positioned), [positioned]);

  const points = positioned
    .filter((p) => p.quadrant !== "non_classe" && p.fidelity != null && p.rate != null)
    .map((p) => ({
      x: p.fidelity as number,
      y: Math.round(p.rate as number),
      z: p.caHt,
      name: p.name,
      quadrant: p.quadrant,
    }));

  const loading = entries.isLoading || ledger.isLoading || charges.isLoading;

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h2 className="flex items-center gap-2 font-serif text-xl font-semibold">
          <Target className="h-5 w-5 text-primary" />
          Positionnement stratégique des clients
        </h2>
        <p className="text-sm text-muted-foreground">
          Rentabilité horaire réelle (axe vertical, cible {formatEuro(target)}/h) croisée avec la
          fidélité du client (axe horizontal, à partir des ventes enregistrées). Le score de
          fidélité repose sur des pondérations de départ, à valider.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {QUADRANTS.map((q) => (
          <Card key={q}>
            <CardContent className="space-y-1 p-4">
              <Badge variant="outline" className={POSITIONING_META[q].badge}>
                {POSITIONING_META[q].label}
              </Badge>
              <p className="text-2xl font-semibold">{summary[q].count}</p>
              <p className="text-xs text-muted-foreground">{formatEuro(summary[q].caHt)} HT</p>
            </CardContent>
          </Card>
        ))}
        <Card>
          <CardContent className="space-y-1 p-4">
            <Badge variant="outline" className={POSITIONING_META.non_classe.badge}>
              {POSITIONING_META.non_classe.label}
            </Badge>
            <p className="text-2xl font-semibold">{summary.non_classe.count}</p>
            <p className="text-xs text-muted-foreground">
              {formatEuro(summary.non_classe.caHt)} HT
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Rentabilité horaire et fidélité</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : points.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Données insuffisantes : aucun client n'a un temps réel et une rentabilité calculables
              sur la période.
            </p>
          ) : (
            <ChartContainer config={{}} className="h-[300px] w-full sm:h-[380px]">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="x"
                  domain={[0, 100]}
                  name="Fidélité"
                  fontSize={11}
                  label={{
                    value: "Fidélité (0–100)",
                    position: "insideBottom",
                    offset: -14,
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="Rentabilité"
                  fontSize={11}
                  width={62}
                  label={{ value: "€/h", angle: -90, position: "insideLeft", fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="z" range={[40, 420]} name="CA HT" />
                <ChartTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof points)[number];
                    return (
                      <div className="rounded-md border bg-background p-2 text-xs shadow-sm">
                        <p className="font-medium">{d.name}</p>
                        <p>Fidélité : {d.x}/100</p>
                        <p>Rentabilité : {d.y} €/h</p>
                        <p>CA HT : {formatEuro(d.z)}</p>
                        <p className="text-muted-foreground">
                          {POSITIONING_META[d.quadrant].label}
                        </p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine y={target} stroke="var(--pp-neutral)" strokeDasharray="4 4" />
                <ReferenceLine
                  x={FIDELITY_THRESHOLD}
                  stroke="var(--pp-neutral)"
                  strokeDasharray="4 4"
                />
                <Scatter data={points} fill="var(--primary)" />
              </ScatterChart>
            </ChartContainer>
          )}
        </CardContent>
      </Card>

      {QUADRANTS.map((q) => {
        const list = positioned.filter((p) => p.quadrant === q);
        if (!list.length) return null;
        return (
          <Card key={q}>
            <CardHeader>
              <CardTitle className="text-base">
                {POSITIONING_META[q].label} · {list.length}
              </CardTitle>
              <p className="text-xs text-muted-foreground">{POSITIONING_META[q].action}</p>
            </CardHeader>
            <CardContent>
              <ul className="divide-y text-sm">
                {list.map((p) => (
                  <li key={p.clientId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted-foreground">
                      {p.rate != null ? `${Math.round(p.rate)} €/h` : "—"} · fidélité{" "}
                      {p.fidelity ?? "—"}/100 · {formatEuro(p.caHt)} HT
                    </span>
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>
        );
      })}

      {summary.non_classe.count > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              {POSITIONING_META.non_classe.label} · {summary.non_classe.count}
            </CardTitle>
            <p className="text-xs text-muted-foreground">{POSITIONING_META.non_classe.action}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {positioned
                .filter((p) => p.quadrant === "non_classe")
                .map((p) => (
                  <li key={p.clientId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{p.name}</span>
                    <span className="text-muted-foreground">{p.reason}</span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
