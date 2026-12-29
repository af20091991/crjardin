import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { upsertHours } from "@/lib/pilot-hours";
import { useAnalytics } from "@/lib/pilot-analytics";
import { ANALYTICS_QUERY_ROOT } from "@/lib/pilot-engine";
import { MONTHS, formatEuro } from "@/lib/pilot";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Clock,
  Timer,
  CalendarDays,
  Target,
  SlidersHorizontal,
  Info,
  Settings2,
  EyeOff,
  LineChart as LineChartIcon,
} from "lucide-react";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";
import { toast } from "sonner";
import { PP_COLORS } from "@/lib/pilot-colors";
import { EmptyState } from "@/components/pilot/EmptyState";
import { formatHourlyRate, formatRatio } from "@/lib/format-utils";
import { useRole } from "@/hooks/use-role";

type ColKey = "terrain" | "gestion" | "total" | "jours" | "ca" | "brut" | "net" | "caJour" | "part";
type GraphKey = "brut" | "net" | "cible" | "heures";

const COLUMNS: { key: ColKey; label: string; always?: boolean }[] = [
  { key: "terrain", label: "Temps terrain (h)", always: true },
  { key: "gestion", label: "Temps gestion (h)", always: true },
  { key: "total", label: "Temps total (h)" },
  { key: "jours", label: "Jours travaillés", always: true },
  { key: "ca", label: "CA HT" },
  { key: "brut", label: "Taux horaire brut" },
  { key: "net", label: "Taux horaire net" },
  { key: "caJour", label: "CA / jour" },
  { key: "part", label: "% terrain" },
];

const GRAPH_OPTIONS: { key: GraphKey; label: string }[] = [
  { key: "brut", label: "Courbe taux horaire brut" },
  { key: "net", label: "Courbe taux horaire net" },
  { key: "cible", label: "Courbe taux horaire cible (TJM)" },
  { key: "heures", label: "Histogramme heures terrain / gestion" },
];

const STORAGE_KEY = "pilot-taux-columns";
const DEFAULT_COLS: ColKey[] = [
  "terrain",
  "gestion",
  "total",
  "jours",
  "ca",
  "brut",
  "net",
  "caJour",
];
const GRAPH_STORAGE_KEY = "pilot-taux-graphs";
const DEFAULT_GRAPHS: GraphKey[] = ["brut", "net", "cible"];

export function HourlyRateSection() {
  const qc = useQueryClient();
  // Toutes les valeurs affichées proviennent du moteur analytique central.
  const { snapshot, isLoading, scope } = useAnalytics();
  const year = scope.year;
  const { canEdit } = useRole();

  const [cols, setCols] = useState<ColKey[]>(() => {
    if (typeof window === "undefined") return DEFAULT_COLS;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as ColKey[]) : DEFAULT_COLS;
    } catch {
      return DEFAULT_COLS;
    }
  });
  const toggleCol = (k: ColKey) => {
    setCols((prev) => {
      const next = prev.includes(k) ? prev.filter((c) => c !== k) : [...prev, k];
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const show = (k: ColKey) => COLUMNS.find((c) => c.key === k)?.always || cols.includes(k);

  const [graphs, setGraphs] = useState<GraphKey[]>(() => {
    if (typeof window === "undefined") return DEFAULT_GRAPHS;
    try {
      const raw = window.localStorage.getItem(GRAPH_STORAGE_KEY);
      return raw ? (JSON.parse(raw) as GraphKey[]) : DEFAULT_GRAPHS;
    } catch {
      return DEFAULT_GRAPHS;
    }
  });
  const toggleGraph = (k: GraphKey) => {
    setGraphs((prev) => {
      const next = prev.includes(k) ? prev.filter((g) => g !== k) : [...prev, k];
      try {
        window.localStorage.setItem(GRAPH_STORAGE_KEY, JSON.stringify(next));
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const showGraph = (k: GraphKey) => graphs.includes(k);

  const months = snapshot?.monthly.rows ?? [];
  const totals = snapshot?.monthly.totals ?? null;
  const missing = snapshot?.monthly.missingGestion ?? [];
  const tjm = snapshot?.tjm.result ?? null;
  const tauxCible = snapshot?.tjm.tauxCible ?? null;

  const hoursMut = useMutation({
    mutationFn: (p: {
      month: number;
      field: "temps_terrain" | "temps_gestion" | "jours_travailles";
      value: number | null;
    }) => upsertHours(year, p.month, { [p.field]: p.value }),
    onSuccess: () => qc.invalidateQueries({ queryKey: [ANALYTICS_QUERY_ROOT] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const chartData = months
    .filter((m) => m.brut != null)
    .map((m) => ({
      mois: MONTHS[m.month - 1],
      Brut: Number(m.brut?.toFixed(1)),
      Net: Number(m.net?.toFixed(1)),
      Cible: tauxCible,
    }));

  const heuresData = months.map((m) => ({
    mois: MONTHS[m.month - 1],
    Terrain: Number((m.temps_terrain ?? 0).toFixed(1)),
    Gestion: Number((m.temps_gestion ?? 0).toFixed(1)),
  }));

  // Lignes récapitulatives du tableau mensuel.
  // Moyenne : moyenne des valeurs renseignées, uniquement sur les mois ayant une activité.
  // Sous-total : somme des colonnes additives ; taux et ratio = agrégats pondérés du moteur.
  const activeMonths = months.filter(
    (m) =>
      m.ca > 0 ||
      (m.temps_terrain ?? 0) > 0 ||
      m.temps_gestion != null ||
      m.jours_travailles != null,
  );
  const cellValue = (m: (typeof months)[number], k: ColKey): number | null => {
    switch (k) {
      case "terrain":
        return m.temps_terrain ?? null;
      case "gestion":
        return m.temps_gestion ?? null;
      case "total": {
        const t = (m.temps_terrain ?? 0) + (m.temps_gestion ?? 0);
        return t > 0 ? t : null;
      }
      case "jours":
        return m.jours_travailles ?? null;
      case "ca":
        return m.ca;
      case "brut":
        return m.brut ?? null;
      case "net":
        return m.net ?? null;
      case "caJour":
        return m.caJour ?? null;
      case "part":
        return m.partTerrain ?? null;
    }
  };
  const avgOf = (k: ColKey): number | null => {
    const vals = activeMonths
      .map((m) => cellValue(m, k))
      .filter((v): v is number => v != null);
    return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) / vals.length : null;
  };
  const sumOf = (k: ColKey): number | null => {
    const vals = months.map((m) => cellValue(m, k)).filter((v): v is number => v != null);
    return vals.length > 0 ? vals.reduce((s, v) => s + v, 0) : null;
  };
  const subtotalOf = (k: ColKey): number | null => {
    switch (k) {
      case "brut":
        return totals && totals.totalTerrain > 0 ? totals.avgBrut : null;
      case "net":
        return totals && totals.totalTerrain + totals.totalGestion > 0 ? totals.avgNet : null;
      case "caJour":
        return totals && totals.totalJours > 0 ? totals.avgCaJour : null;
      case "part": {
        const terrain = sumOf("terrain") ?? 0;
        const gestion = sumOf("gestion") ?? 0;
        return terrain + gestion > 0 ? terrain / (terrain + gestion) : null;
      }
      default:
        return sumOf(k);
    }
  };
  const fmtSummary = (k: ColKey, v: number | null): string => {
    if (v == null) return "—";
    switch (k) {
      case "terrain":
      case "gestion":
      case "total":
        return v.toFixed(1);
      case "jours":
        return v.toFixed(1);
      case "ca":
      case "caJour":
        return formatEuro(v);
      case "brut":
      case "net":
        return formatHourlyRate(v);
      case "part":
        return formatRatio(v, 0);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-foreground">
            <Clock className="h-6 w-6 text-primary" /> Taux horaire &amp; TJM
          </h1>
          <p className="text-sm text-muted-foreground">
            Temps terrain récupéré automatiquement depuis le suivi CA, temps de gestion saisi mois
            par mois.
          </p>
        </div>
        <Popover>
          <PopoverTrigger asChild>
            <Button variant="outline" size="sm" className="gap-2">
              <SlidersHorizontal className="h-4 w-4" /> Modifier l'affichage
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-64 space-y-3">
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Graphiques affichés</p>
              {GRAPH_OPTIONS.map((g) => (
                <label key={g.key} className="flex items-center gap-2 text-sm">
                  <Checkbox checked={showGraph(g.key)} onCheckedChange={() => toggleGraph(g.key)} />
                  {g.label}
                </label>
              ))}
            </div>
            <div className="space-y-2 border-t border-border pt-2">
              <p className="text-xs font-medium text-muted-foreground">Colonnes affichées</p>
              {COLUMNS.map((c) => (
                <label key={c.key} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    checked={!!show(c.key)}
                    disabled={c.always}
                    onCheckedChange={() => toggleCol(c.key)}
                  />
                  {c.label}
                  {c.always && <span className="text-xs text-muted-foreground">(fixe)</span>}
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>
      </div>

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi
          icon={<Timer className="h-4 w-4" />}
          label="Taux horaire brut"
          value={formatHourlyRate(totals?.avgBrut ?? 0)}
          sub="CA ÷ heures terrain"
          accent
        />
        <Kpi
          icon={<Clock className="h-4 w-4" />}
          label="Taux horaire net"
          value={formatHourlyRate(totals?.avgNet ?? 0)}
          sub="CA ÷ (terrain + gestion)"
        />
        <Kpi
          icon={<CalendarDays className="h-4 w-4" />}
          label="CA / jour moyen"
          value={formatEuro(totals?.avgCaJour ?? 0)}
          sub={`${totals?.totalJours ?? 0} jours travaillés`}
        />
        <Kpi
          icon={<Target className="h-4 w-4" />}
          label="TJM cible"
          value={tjm ? formatEuro(tjm.tauxJournalier) : "—"}
          sub="Seuil de rentabilité"
        />
      </div>

      {missing.length > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
          <Info className="mt-0.5 h-4 w-4 shrink-0" />
          <p>
            Temps de gestion non renseigné pour&nbsp;:{" "}
            {missing.map((m) => MONTHS[m - 1]).join(", ")}. Sans cette saisie, le temps de gestion
            vaut 0 h : aucune valeur n'est estimée à sa place.
          </p>
        </div>
      )}

      {/* Graphiques */}
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Évolution du taux horaire</CardTitle>
          </CardHeader>
          <CardContent>
            {chartData.length === 0 ? (
              <EmptyState
                icon={LineChartIcon}
                title={`Aucune heure terrain connue pour ${year}.`}
                compact
              />
            ) : !showGraph("brut") && !showGraph("net") && !showGraph("cible") ? (
              <EmptyState
                icon={EyeOff}
                title="Aucune courbe sélectionnée."
                description="Utilisez « Modifier l'affichage »."
                compact
              />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <LineChart data={chartData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="mois" fontSize={12} />
                  <YAxis fontSize={12} unit="€" />
                  <Tooltip formatter={(v: number) => `${v} €/h`} />
                  <Legend />
                  {showGraph("brut") && (
                    <Line
                      type="monotone"
                      dataKey="Brut"
                      stroke={PP_COLORS.primary}
                      strokeWidth={2}
                    />
                  )}
                  {showGraph("net") && (
                    <Line type="monotone" dataKey="Net" stroke={PP_COLORS.sales} strokeWidth={2} />
                  )}
                  {showGraph("cible") && (
                    <Line
                      type="monotone"
                      dataKey="Cible"
                      name="Cible (TJM)"
                      stroke={PP_COLORS.charges}
                      strokeWidth={2}
                      strokeDasharray="5 4"
                      dot={false}
                    />
                  )}
                </LineChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Heures terrain / gestion</CardTitle>
          </CardHeader>
          <CardContent>
            {!showGraph("heures") ? (
              <EmptyState
                icon={EyeOff}
                title="Histogramme masqué."
                description="Utilisez « Modifier l'affichage »."
                compact
              />
            ) : (
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={heuresData} margin={{ top: 8, right: 12, left: -8, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" className="stroke-border" />
                  <XAxis dataKey="mois" fontSize={12} />
                  <YAxis fontSize={12} unit="h" />
                  <Tooltip formatter={(v: number) => `${v} h`} />
                  <Legend />
                  <Bar dataKey="Terrain" fill={PP_COLORS.primary} radius={[4, 4, 0, 0]} />
                  <Bar dataKey="Gestion" fill={PP_COLORS.mid} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Tableau mensuel */}
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-base">Suivi mensuel {year}</CardTitle>
        </CardHeader>
        <CardContent className="overflow-x-auto p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-3 py-2 font-medium">Mois</th>
                {COLUMNS.filter((c) => show(c.key)).map((c) => (
                  <th
                    key={c.key}
                    className={`px-3 py-2 font-medium ${["ca", "brut", "net", "caJour", "part", "total"].includes(c.key) ? "text-right" : ""}`}
                  >
                    {c.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {months.map((m) => {
                const gestionVal = m.temps_gestion;
                const total = (m.temps_terrain ?? 0) + (gestionVal ?? 0);
                return (
                  <tr key={m.month} className="border-b border-border/60 last:border-0">
                    <td className="px-3 py-1.5 font-medium">{MONTHS[m.month - 1]}</td>
                    {show("terrain") && (
                      <td className="px-3 py-1.5">
                        {m.terrainSource === "ca" ? (
                          <span className="inline-flex items-center gap-1.5 tabular-nums">
                            {(m.temps_terrain ?? 0).toFixed(1)}
                            <span className="rounded border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] text-sky-700">
                              auto CA
                            </span>
                          </span>
                        ) : m.temps_terrain && m.temps_terrain > 0 ? (
                          <span className="tabular-nums">{m.temps_terrain.toFixed(1)}</span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
                      </td>
                    )}
                    {show("gestion") && (
                      <td className="px-3 py-1.5">
                        <NumCell
                          key={`g-${m.month}-${gestionVal}`}
                          value={gestionVal}
                          placeholder="0"
                          onCommit={(v) =>
                            hoursMut.mutate({ month: m.month, field: "temps_gestion", value: v })
                          }
                        />
                      </td>
                    )}
                    {show("total") && (
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {total > 0 ? total.toFixed(1) : "—"}
                      </td>
                    )}
                    {show("jours") && (
                      <td className="px-3 py-1.5">
                        {canEdit ? (
                          <NumCell
                            key={`j-${year}-${m.month}-${m.jours_travailles}`}
                            value={m.jours_travailles}
                            onCommit={(v) =>
                              hoursMut.mutate({
                                month: m.month,
                                field: "jours_travailles",
                                value: v,
                              })
                            }
                          />
                        ) : (
                          <span className="tabular-nums">
                            {m.jours_travailles == null ? "—" : m.jours_travailles}
                          </span>
                        )}
                      </td>
                    )}
                    {show("ca") && (
                      <td className="px-3 py-1.5 text-right tabular-nums">{formatEuro(m.ca)}</td>
                    )}
                    {show("brut") && (
                      <td className="px-3 py-1.5 text-right font-medium tabular-nums text-primary">
                        {m.brut != null ? `${formatHourlyRate(m.brut)}` : "—"}
                      </td>
                    )}
                    {show("net") && (
                      <td className="px-3 py-1.5 text-right tabular-nums text-accent-foreground">
                        {m.net != null ? `${formatHourlyRate(m.net)}` : "—"}
                      </td>
                    )}
                    {show("caJour") && (
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {m.caJour != null ? formatEuro(m.caJour) : "—"}
                      </td>
                    )}
                    {show("part") && (
                      <td className="px-3 py-1.5 text-right tabular-nums">
                        {formatRatio(m.partTerrain, 0)}
                      </td>
                    )}
                  </tr>
                );
              })}
              {activeMonths.length > 0 && (
                <tr className="border-t-2 border-border bg-muted/40 text-muted-foreground">
                  <td className="px-3 py-1.5 font-medium italic">Moyenne</td>
                  {COLUMNS.filter((c) => show(c.key)).map((c) => (
                    <td
                      key={`avg-${c.key}`}
                      className={`px-3 py-1.5 italic tabular-nums ${["ca", "brut", "net", "caJour", "part", "total"].includes(c.key) ? "text-right" : ""}`}
                    >
                      {fmtSummary(c.key, avgOf(c.key))}
                    </td>
                  ))}
                </tr>
              )}
              {activeMonths.length > 0 && (
                <tr className="border-t border-border bg-muted/60 font-semibold text-foreground">
                  <td className="px-3 py-1.5">Sous-total</td>
                  {COLUMNS.filter((c) => show(c.key)).map((c) => (
                    <td
                      key={`sub-${c.key}`}
                      className={`px-3 py-1.5 tabular-nums ${["ca", "brut", "net", "caJour", "part", "total"].includes(c.key) ? "text-right" : ""}`}
                    >
                      {fmtSummary(c.key, subtotalOf(c.key))}
                    </td>
                  ))}
                </tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <div className="space-y-1 text-xs text-muted-foreground">
        <p>
          <strong>Taux horaire brut</strong> : CA rapporté aux seules heures terrain (temps
          productif facturable).
        </p>
        <p>
          <strong>Taux horaire net</strong> : CA rapporté au temps réellement mobilisé, terrain +
          gestion (devis, administratif, fournisseurs, bureau).
        </p>
        <p className="flex items-center gap-1.5">
          <Settings2 className="h-3.5 w-3.5" />
          Les paramètres TJM se règlent dans{" "}
          <Link
            to="/settings"
            search={{ tab: "pilotage" }}
            className="font-medium text-primary underline-offset-2 hover:underline"
          >
            Paramètres &gt; Pilotage
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

function Kpi({
  icon,
  label,
  value,
  sub,
  accent,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
}) {
  return (
    <Card className={accent ? "border-primary/30 bg-primary/5" : ""}>
      <CardContent className="p-4">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          {icon} {label}
        </div>
        <p className="mt-1 font-serif text-2xl font-semibold text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
      </CardContent>
    </Card>
  );
}

function NumCell({
  value,
  onCommit,
  placeholder,
}: {
  value: number | null;
  onCommit: (v: number | null) => void;
  placeholder?: string;
}) {
  const [v, setV] = useState(value == null ? "" : String(value));
  return (
    <Input
      className="h-8 w-24"
      type="number"
      placeholder={placeholder}
      value={v}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => {
        const num = v.trim() === "" ? null : Number(v);
        if (num !== value) onCommit(num);
      }}
    />
  );
}
