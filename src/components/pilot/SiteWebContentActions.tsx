import { useEffect, useMemo, useState } from "react";
import { LoadingState as SharedLoadingState } from "@/components/pilot/LoadingState";
import { formatCount as formatNumber, formatShare as formatPercent } from "@/lib/format-utils";
import { FileText, Target } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { friendlyConnectionError } from "@/components/pilot/SiteWebGoogleConnection";
import { SortableDataTable, type SortableColumn } from "@/components/pilot/SiteWebSortableTable";
import { querySearchConsole } from "@/lib/site-web-api";
import { SITE_WEB_SITE_URL as SITE_URL } from "@/lib/site-web-config";
import { metricValue } from "@/lib/site-web-metrics";

/** Affiche « — » pour une mesure indisponible, jamais un zéro fictif. */
const fmtCount = (value: number | null) => (value === null ? "—" : formatNumber(value));
const fmtPercent = (value: number | null) => (value === null ? "—" : formatPercent(value));

type Row = {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
};

function isOpportunity(row: Row) {
  const impressions = metricValue(row.impressions);
  const position = metricValue(row.position);
  const ctr = metricValue(row.ctr);
  return (
    impressions !== null &&
    position !== null &&
    ctr !== null &&
    impressions >= 30 &&
    position <= 20 &&
    ctr < 0.08
  );
}

const pageColumns: Array<SortableColumn<Row>> = [
  {
    key: "page",
    label: "Page",
    align: "left",
    render: (row) => cleanPage(row.keys?.[0] ?? "—"),
    sortValue: (row) => row.keys?.[0] ?? "",
  },
  {
    key: "position",
    label: "Position",
    render: (row) => formatPosition(metricValue(row.position) ?? undefined),
    sortValue: (row) => metricValue(row.position) ?? 999,
    tone: (row) => {
      const position = metricValue(row.position);
      return position !== null && position <= 10 ? "positive" : null;
    },
  },
  {
    key: "impressions",
    label: "Impressions",
    render: (row) => fmtCount(metricValue(row.impressions)),
    sortValue: (row) => metricValue(row.impressions) ?? -1,
  },
  {
    key: "clicks",
    label: "Clics",
    render: (row) => fmtCount(metricValue(row.clicks)),
    sortValue: (row) => metricValue(row.clicks) ?? -1,
  },
  {
    key: "ctr",
    label: "CTR",
    render: (row) => fmtPercent(metricValue(row.ctr)),
    sortValue: (row) => metricValue(row.ctr) ?? -1,
    tone: (row) => {
      if (isOpportunity(row)) return "warning";
      const ctr = metricValue(row.ctr);
      return ctr !== null && ctr >= 0.15 ? "positive" : null;
    },
  },
];

export function SiteWebContentView() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      const result = await querySearchConsole({
        siteUrl: SITE_URL,
        startDate: yearStart(),
        endDate: yesterday(),
        dimensions: ["page"],
      });
      if (!active) return;
      setRows((result.data?.rows ?? []) as Row[]);
      setError(result.error);
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const pages = useMemo(
    () => rows.filter((row) => (row.keys?.[0] ?? "").startsWith("http")),
    [rows],
  );

  return (
    <div className="space-y-4">
      {error && <GoogleDataError code={error} />}
      <Card className="p-5">
        <Header
          icon={FileText}
          title="Contenus"
          description="Pages réellement visibles dans Google, issues de Search Console."
        />
        <p className="mt-2 text-xs text-muted-foreground">
          Périmètre : {formatDateLabel(yearStart())} → {formatDateLabel(yesterday())}
        </p>
        <div className="mt-5 overflow-x-auto">
          {loading ? (
            <LoadingState />
          ) : (
            <SortableDataTable
              columns={pageColumns}
              rows={pages}
              getRowKey={(row, index) => `${row.keys?.[0] ?? "row"}-${index}`}
              searchField={(row) => cleanPage(row.keys?.[0] ?? "")}
              searchPlaceholder="Rechercher une page…"
              minImpressionsField={(row) => metricValue(row.impressions) ?? -1}
              defaultSortKey="impressions"
              defaultSortDirection="desc"
              highlightRow={isOpportunity}
            />
          )}
        </div>
      </Card>
    </div>
  );
}

export function SiteWebActionsView() {
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const load = async () => {
      setLoading(true);
      setError(null);
      const result = await querySearchConsole({
        siteUrl: SITE_URL,
        startDate: yearStart(),
        endDate: yesterday(),
        dimensions: ["query"],
      });
      if (!active) return;
      setRows((result.data?.rows ?? []) as Row[]);
      setError(result.error);
      setLoading(false);
    };
    void load();
    return () => {
      active = false;
    };
  }, []);

  const actions = useMemo(
    () =>
      rows
        .filter(isOpportunity)
        .sort(
          (a, b) =>
            (metricValue(b.impressions) ?? 0) * (0.08 - (metricValue(b.ctr) ?? 0)) -
            (metricValue(a.impressions) ?? 0) * (0.08 - (metricValue(a.ctr) ?? 0)),
        )
        .slice(0, 10),
    [rows],
  );

  return (
    <div className="space-y-4">
      {error && <GoogleDataError code={error} />}
      <Card className="p-5">
        <Header
          icon={Target}
          title="Actions"
          description="Actions proposées uniquement à partir de requêtes réellement observées dans Search Console."
        />
        <p className="mt-2 text-xs text-muted-foreground">
          Règle : au moins 30 impressions, position ≤ 20 et CTR &lt; 8 %.
        </p>
        <div className="mt-5 space-y-3">
          {loading ? (
            <LoadingState />
          ) : actions.length === 0 ? (
            <EmptyState text="Aucune action prioritaire détectée sur les données disponibles." />
          ) : (
            actions.map((row, index) => {
              const query = row.keys?.[0] ?? "Requête inconnue";
              const position = metricValue(row.position);
              const ctr = metricValue(row.ctr);
              const action =
                position !== null && position <= 10
                  ? "Optimiser le titre et la description pour améliorer le CTR."
                  : "Renforcer et enrichir le contenu correspondant à cette requête.";
              return (
                <div key={`${query}-${index}`} className="rounded-lg border border-border/60 p-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium">{query}</p>
                      <p className="mt-1 text-sm text-muted-foreground">
                        {fmtCount(metricValue(row.impressions))} impressions ·{" "}
                        {fmtCount(metricValue(row.clicks))} clics
                      </p>
                    </div>
                    <Badge variant="outline" className="font-normal">
                      Prioritaire
                    </Badge>
                  </div>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <Badge variant="outline" className="font-normal">
                      Position {formatPosition(position ?? undefined)}
                    </Badge>
                    <Badge variant="outline" className="font-normal">
                      CTR {fmtPercent(ctr)}
                    </Badge>
                  </div>
                  <p className="mt-3 text-sm text-muted-foreground">{action}</p>
                </div>
              );
            })
          )}
        </div>
      </Card>
    </div>
  );
}

function Header({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof FileText;
  title: string;
  description: string;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-lg bg-muted/50 p-2 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div>
        <h2 className="font-serif text-lg font-semibold">{title}</h2>
        <p className="mt-0.5 text-sm text-muted-foreground">{description}</p>
      </div>
    </div>
  );
}

function GoogleDataError({ code }: { code: string }) {
  return (
    <Card className="border-destructive/30 bg-destructive/5 p-4 text-sm text-destructive">
      Données Google indisponibles : {friendlyConnectionError(code) ?? code}
    </Card>
  );
}

function LoadingState() {
  return <SharedLoadingState label="Chargement des données Google…" />;
}

function EmptyState({ text }: { text: string }) {
  return <p className="py-8 text-center text-sm text-muted-foreground">{text}</p>;
}

function yearStart() {
  return `${new Date().getFullYear()}-01-01`;
}

function yesterday() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}

function formatDateLabel(value: string) {
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR").format(parsed);
}

function formatPosition(value: number | undefined) {
  if (value === undefined || !Number.isFinite(Number(value)) || Number(value) <= 0) return "—";
  return Number(value).toFixed(1).replace(".", ",");
}

function cleanPage(value: string) {
  try {
    const url = new URL(value);
    return `${url.pathname}${url.search}`;
  } catch {
    return value;
  }
}
