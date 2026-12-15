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
  CLIENT_ZONE_META,
  defaultTimeValueFilters,
  type ClientZone,
  type TimeValueFilters,
} from "@/lib/pilot-time-value";
import {
  nonClassedReason,
  POSITIONING_ZONE_ORDER,
  summarizeByZone,
} from "@/lib/pilot-client-positioning";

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

  // Même calcul que l'onglet Temps : une seule source de zones.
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

  const rows = analysis.clients;
  const summary = useMemo(() => summarizeByZone(rows), [rows]);

  const medHours = useMemo(() => {
    const hs = rows
      .filter((r) => r.hours > 0 && r.caHt > 0)
      .map((r) => r.hours)
      .sort((a, b) => a - b);
    if (!hs.length) return 0;
    const mid = Math.floor(hs.length / 2);
    return hs.length % 2 ? hs[mid] : (hs[mid - 1] + hs[mid]) / 2;
  }, [rows]);

  const points = rows
    .filter((r) => r.zone !== "non_classe" && r.resultPerHour != null)
    .map((r) => ({
      x: Number(r.hours.toFixed(1)),
      y: Math.round(r.resultPerHour as number),
      z: Math.round(r.caHt),
      name: r.name,
      zone: r.zone,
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
          Zones calculées comme dans Temps ↔ valeur : taux horaire net = CA/h − charges variables/h,
          comparé à la cible nette ({formatEuro(target)}/h). Les charges fixes ne sont pas réparties
          à l'heure
          {analysis.cost.fixedCostPerHour != null
            ? ` (${formatEuro(analysis.cost.fixedCostPerHour)}/h à couvrir par l'entreprise)`
            : ""}
          . La taille des bulles représente le CA HT.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        {POSITIONING_ZONE_ORDER.map((z: ClientZone) => (
          <Card key={z}>
            <CardContent className="space-y-1 p-4">
              <Badge variant="outline" className={CLIENT_ZONE_META[z].badge}>
                {CLIENT_ZONE_META[z].label}
              </Badge>
              <p className="text-2xl font-semibold">{summary[z].count}</p>
              <p className="text-xs text-muted-foreground">{formatEuro(summary[z].caHt)} HT</p>
            </CardContent>
          </Card>
        ))}
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Temps consommé et taux horaire net</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <p className="text-sm text-muted-foreground">Chargement…</p>
          ) : points.length === 0 ? (
            <p className="text-sm text-muted-foreground">Aucun client classable sur la période.</p>
          ) : (
            <ChartContainer config={{}} className="h-[300px] w-full sm:h-[380px]">
              <ScatterChart margin={{ top: 10, right: 16, bottom: 24, left: 8 }}>
                <CartesianGrid strokeDasharray="3 3" />
                <XAxis
                  type="number"
                  dataKey="x"
                  name="Heures"
                  fontSize={11}
                  label={{
                    value: "Temps consommé (h)",
                    position: "insideBottom",
                    offset: -14,
                    fontSize: 11,
                  }}
                />
                <YAxis
                  type="number"
                  dataKey="y"
                  name="Taux net"
                  fontSize={11}
                  width={62}
                  label={{ value: "€/h net", angle: -90, position: "insideLeft", fontSize: 11 }}
                />
                <ZAxis type="number" dataKey="z" range={[40, 420]} name="CA HT" />
                <ChartTooltip
                  content={({ active, payload }) => {
                    if (!active || !payload?.length) return null;
                    const d = payload[0].payload as (typeof points)[number];
                    return (
                      <div className="rounded-md border bg-background p-2 text-xs shadow-sm">
                        <p className="font-medium">{d.name}</p>
                        <p>Temps : {d.x} h</p>
                        <p>Taux net : {d.y} €/h</p>
                        <p>CA HT : {formatEuro(d.z)}</p>
                        <p className="text-muted-foreground">{CLIENT_ZONE_META[d.zone].label}</p>
                      </div>
                    );
                  }}
                />
                <ReferenceLine x={medHours} stroke="var(--pp-neutral)" strokeDasharray="4 4" />
                <ReferenceLine y={target} stroke="var(--pp-charges)" strokeDasharray="4 4" />
                <Scatter data={points} fill="var(--primary)" />
              </ScatterChart>
            </ChartContainer>
          )}
          <p className="mt-2 text-xs text-muted-foreground">
            Ligne verticale : médiane du temps ({medHours.toFixed(1)} h). Ligne horizontale : cible
            nette ({formatEuro(target)}/h).
          </p>
        </CardContent>
      </Card>

      {POSITIONING_ZONE_ORDER.filter((z) => z !== "non_classe").map((z) => {
        const list = rows.filter((r) => r.zone === z);
        if (!list.length) return null;
        return (
          <Card key={z}>
            <CardHeader>
              <CardTitle className="text-base">
                {CLIENT_ZONE_META[z].label} · {list.length}
              </CardTitle>
              <p className="text-xs text-muted-foreground">{CLIENT_ZONE_META[z].hint}</p>
            </CardHeader>
            <CardContent>
              <ul className="divide-y text-sm">
                {list.map((r) => (
                  <li key={r.clientId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground">
                      {r.hours.toFixed(1)} h ·{" "}
                      {r.resultPerHour != null ? `${Math.round(r.resultPerHour)} €/h net` : "—"} ·{" "}
                      {formatEuro(r.caHt)} HT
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
              {CLIENT_ZONE_META.non_classe.label} · {summary.non_classe.count}
            </CardTitle>
            <p className="text-xs text-muted-foreground">{CLIENT_ZONE_META.non_classe.hint}</p>
          </CardHeader>
          <CardContent>
            <ul className="divide-y text-sm">
              {rows
                .filter((r) => r.zone === "non_classe")
                .map((r) => (
                  <li key={r.clientId} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground">{nonClassedReason(r)}</span>
                  </li>
                ))}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
