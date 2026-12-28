import { createFileRoute, Link } from "@tanstack/react-router";
import { KpiSourceInfo } from "@/components/pilot/KpiSourceInfo";
import type { KpiContractId } from "@/lib/pilot-kpi-contract";
import { useMemo, useState, type CSSProperties, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AlertCircle,
  Bell,
  CalendarDays,
  CalendarRange,
  Euro,
  Globe2,
  LineChart as LineChartIcon,
  MapPin,
  Search,
  TrendingDown,
  TrendingUp,
  Users,
} from "lucide-react";
import { usePilotData } from "@/components/pilot/usePilotData";
import {
  DashboardCustomizer,
  DashboardBlock,
  PageBlocks,
} from "@/components/pilot/DashboardCustomizer";
import { CardOptions } from "@/components/pilot/CardOptions";
import { CatalogWidgetCard } from "@/components/pilot/CatalogWidgetCard";
import {
  SERIES_TYPES,
  SERIES_TYPES_SIMPLE,
  SHARE_TYPES,
  SeriesChart,
  ShareChart,
  type SeriesDef,
} from "@/components/pilot/DashboardCharts";
import { DataHealthBar, DataStateNotice } from "@/components/pilot/DataStateNotice";
import { resourceState, PILOT_AUTO_REFRESH_MS } from "@/lib/pilot-data-state";
import { EmptyState } from "@/components/pilot/EmptyState";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { listNotifications, type AppNotification } from "@/lib/notifications";
import {
  clientStatsWithHours,
  computeKpis,
  formatEuro,
  monthlySeries,
  DEFAULT_SETTINGS,
  type PilotEntry,
} from "@/lib/pilot";
import { useDashboardLayout, type DashboardBlockDef } from "@/lib/pilot-dashboard-layout";
import { fetchHoursLedger, formatHours } from "@/lib/pilot-hours-ledger";
import { useGestionMode } from "@/lib/pilot-gestion-mode";
import { gestionHoursForYear, rateWithGestion } from "@/lib/pilot-gestion-hours";
import { listHours } from "@/lib/pilot-hours";
import { usePilotPeriod } from "@/lib/pilot-mode";
import { useThresholds } from "@/lib/pilot-thresholds";
import { entriesForMode, hoursLedgerForMode } from "@/lib/pilot-realized";
import { resolveRealHours } from "@/lib/pilot-real-hours";
import { countSaleInterventions } from "@/lib/pilot-intervention-count";
import { monthlyChargeTotals, listChargeRows } from "@/lib/pilot-charges";
import { analyzeServices } from "@/lib/pilot-service-profitability";
import { listMissions, listSubcontractors } from "@/lib/subcontractors";
import { bySubcontractor, sstRows, sstTotals } from "@/lib/sst-analytics";
import { PP_COLORS, PP_SERIES } from "@/lib/pilot-colors";
import { listCaEntries, monthTotals, yearTotals } from "@/lib/pilot-ca";
import { useCardPrefs, type CardPrefs } from "@/lib/pilot-dashboard-card-prefs";
import { salesByCategory, salesByStatus, variationPct } from "@/lib/pilot-dashboard-views";
import type { WidgetContext } from "@/lib/pilot-dashboard-widgets";
import type { ClientStat } from "@/lib/pilot";
import { entityEligibility, statusOf, useEntityStatuses } from "@/lib/pilot-entity-rules";
import { friendlyConnectionError } from "@/components/pilot/SiteWebGoogleConnection";
import {
  listAnalyticsProperties,
  querySearchConsole,
  runAnalyticsReport,
  type SiteWebProvider,
} from "@/lib/site-web-api";
import {
  readSavedGa4Property,
  SITE_WEB_DEFAULT_GA4_PROPERTY_ID,
  SITE_WEB_SITE_URL as SITE_URL,
} from "@/lib/site-web-config";
import { pickProperty } from "@/lib/site-web-statistics";
import { formatHourlyRate, formatPercent } from "@/lib/format-utils";

type SearchRow = {
  keys?: string[];
  clicks?: number;
  impressions?: number;
  ctr?: number;
  position?: number;
};

type AnalyticsReport = { rows?: Array<{ metricValues?: Array<{ value?: string }> }> };

type SiteSnapshot = {
  searchRows: SearchRow[];
  previousRows: SearchRow[];
  dailyRows: SearchRow[];
  sessions: number | null;
  errors: Partial<Record<SiteWebProvider | "analytics", string>>;
};

const LOCAL_TERMS = [
  "montpellier",
  "castelnau",
  "lattes",
  "saint-jean-de-védas",
  "saint jean de vedas",
  "jacou",
  "clapiers",
  "le crès",
  "le cres",
  "juvignac",
  "pérols",
  "perols",
  "grabels",
  "saint-gély-du-fesc",
  "saint gely du fesc",
  "vendargues",
  "mauguio",
  "baillargues",
  "prades-le-lez",
  "prades le lez",
  "montferrier-sur-lez",
  "montferrier sur lez",
  "saint-clément-de-rivière",
  "saint clement de riviere",
  "villeneuve-lès-maguelone",
  "villeneuve les maguelone",
  "palavas-les-flots",
  "palavas les flots",
];

const DASHBOARD_BLOCKS: DashboardBlockDef[] = [
  { id: "vue-annee", label: "Vue année" },
  { id: "vue-mois", label: "Vue mois" },
  { id: "objectifs-sst", label: "SST" },
  { id: "rentabilite", label: "Rentabilité par prestation", defaultSize: "twothirds" },
  { id: "ca-prestation", label: "CA par prestation", defaultSize: "third" },
  { id: "cr", label: "Notifications CR" },
  { id: "site", label: "Trafic et recherche", defaultSize: "twothirds" },
  { id: "seo-local", label: "SEO local", defaultSize: "third" },
];

function DashboardPage() {
  const { entries, charges, settings, clients, states } = usePilotData();
  const { period } = usePilotPeriod();
  const thresholds = useThresholds();
  const now = useMemo(() => new Date(), []);
  const year = now.getFullYear();
  const month = now.getMonth();
  const monthNumber = month + 1;
  const set = settings.data ?? { user_id: "", ...DEFAULT_SETTINGS };
  const layout = useDashboardLayout(DASHBOARD_BLOCKS, "dashboard-home-v3");
  const prefsAnnee = useCardPrefs("vue-annee");
  const prefsMois = useCardPrefs("vue-mois");
  const prefsSst = useCardPrefs("sst");
  const prefsRenta = useCardPrefs("rentabilite-taux");
  const prefsRentaCa = useCardPrefs("rentabilite-ca");
  const prefsCr = useCardPrefs("cr");
  const prefsTrafic = useCardPrefs("site-trafic");
  const prefsSeo = useCardPrefs("site-seo");
  const [showAllCommunes, setShowAllCommunes] = useState(false);
  const entityStatuses = useEntityStatuses();

  const chargeRows = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["pilot-charge-rows"],
    queryFn: listChargeRows,
  });
  const hoursRows = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["pilot-hours", year],
    queryFn: () => listHours(year),
  });
  const caEntries = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["pilot-ca-entries", year],
    queryFn: () => listCaEntries(year),
  });
  const hoursLedger = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["pilot-hours-ledger", year],
    queryFn: () => fetchHoursLedger(year),
  });
  const missions = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["sst-missions"],
    queryFn: listMissions,
  });
  const subcontractors = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["sst-subcontractors"],
    queryFn: listSubcontractors,
  });
  const notifications = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["notifications"],
    queryFn: listNotifications,
  });
  const siteWeb = useQuery({
    refetchInterval: PILOT_AUTO_REFRESH_MS,
    queryKey: ["site-web-dashboard", year],
    queryFn: loadSiteSnapshot,
    staleTime: 1000 * 60 * 15,
  });

  const realEntries = useMemo(
    () => entriesForMode(entries.data ?? [], "reel", now, period),
    [entries.data, now, period],
  );
  const ledgerRows = useMemo(
    () => (hoursLedger.data ? hoursLedgerForMode(hoursLedger.data, "reel", now, period) : []),
    [hoursLedger.data, now, period],
  );
  const hoursResolution = useMemo(
    () => (hoursLedger.data ? resolveRealHours(ledgerRows, year) : undefined),
    [hoursLedger.data, ledgerRows, year],
  );
  const confirmedHoursByClient = useMemo(
    () => hoursResolution?.byClient ?? new Map<string, number>(),
    [hoursResolution],
  );

  const kpis = useMemo(
    () =>
      computeKpis({
        entries: entries.data ?? [],
        charges: charges.data ?? [],
        caCharges: chargeRows.data ?? [],
        settings: set,
        year,
        month,
        confirmedHoursByClient,
        mode: "reel",
        now,
        period,
      }),
    [
      entries.data,
      charges.data,
      chargeRows.data,
      set,
      year,
      month,
      confirmedHoursByClient,
      now,
      period,
    ],
  );

  const chargeTotals = useMemo(
    () =>
      monthlyChargeTotals(chargeRows.data ?? [], year, {
        mode: "projection",
        period: "exercice_complet",
      }),
    [chargeRows.data, year],
  );
  const monthCharges = chargeTotals[month] ?? 0;
  const monthResult = monthTotals(caEntries.data ?? [], monthNumber, { period }).benefice;

  const monthRevenueEntries = useMemo(
    () => scopedRevenueEntries(realEntries, year, monthNumber),
    [realEntries, year, monthNumber],
  );
  const yearRevenueEntries = useMemo(
    () => scopedRevenueEntries(realEntries, year),
    [realEntries, year],
  );
  const monthInterventions = useMemo(
    () => countSaleInterventions(monthRevenueEntries),
    [monthRevenueEntries],
  );
  const monthHours = useMemo(
    () => monthRevenueEntries.reduce((sum, row) => sum + (Number(row.hours) || 0), 0),
    [monthRevenueEntries],
  );
  const yearHours = useMemo(
    () => yearRevenueEntries.reduce((sum, row) => sum + (Number(row.hours) || 0), 0),
    [yearRevenueEntries],
  );

  const yearInterventions = useMemo(
    () => countSaleInterventions(yearRevenueEntries),
    [yearRevenueEntries],
  );
  const yearStats = useMemo(
    () => yearTotals(caEntries.data ?? [], { period }),
    [caEntries.data, period],
  );
  const monthStats = useMemo(
    () => monthTotals(caEntries.data ?? [], monthNumber, { period }),
    [caEntries.data, monthNumber, period],
  );
  const yearCharges = useMemo(
    () => chargeTotals.reduce((sum, value) => sum + value, 0),
    [chargeTotals],
  );
  const monthlyCa = useMemo(
    () => monthlySeries(entries.data ?? [], year, { mode: "reel", now, period }),
    [entries.data, year, now, period],
  );
  const statusMonths = useMemo(() => {
    const last = month;
    const first = Math.max(0, last - 3);
    return Array.from({ length: last - first + 1 }, (_, i) => ({
      month: first + i + 1,
      label: MONTH_LABELS[first + i] ?? "",
    }));
  }, [month]);
  const yearStatusRows = useMemo(
    () =>
      salesByStatus(
        caEntries.data ?? [],
        MONTH_LABELS.map((label, index) => ({ month: index + 1, label })),
      ).map((row, index) => ({
        ...row,
        Charges: Math.round(yearStats.months[index]?.chargesHt ?? 0),
      })),
    [caEntries.data, yearStats.months],
  );
  const monthStatusRows = useMemo(
    () =>
      salesByStatus(caEntries.data ?? [], statusMonths).map((row, index) => ({
        ...row,
        Charges: Math.round(
          yearStats.months[(statusMonths[index]?.month ?? 1) - 1]?.chargesHt ?? 0,
        ),
      })),
    [caEntries.data, statusMonths, yearStats.months],
  );
  const monthCategories = useMemo(
    () => salesByCategory(caEntries.data ?? [], monthNumber),
    [caEntries.data, monthNumber],
  );
  const yearCategories = useMemo(() => salesByCategory(caEntries.data ?? []), [caEntries.data]);
  const monthRate = monthStats.tauxHoraire > 0 ? monthStats.tauxHoraire : null;
  const gestionAnnee = useMemo(
    () => gestionHoursForYear(hoursRows.data ?? [], monthNumber),
    [hoursRows.data, monthNumber],
  );
  const { includeGestion } = useGestionMode();
  const displayedHourlyRate =
    kpis.tauxHoraireVendu > 0
      ? rateWithGestion(kpis.caHeuresVendues, kpis.totalHours, gestionAnnee, includeGestion)
      : null;

  const services = useMemo(
    () =>
      hoursLedger.data
        ? analyzeServices({
            entries: realEntries,
            ledger: ledgerRows,
            year,
            targetHourlyRate: set.target_hourly_rate || 0,
            thresholds,
          })
        : [],
    [hoursLedger.data, realEntries, ledgerRows, year, set.target_hourly_rate, thresholds],
  );

  const serviceDonut = useMemo(
    () =>
      services
        .filter((service) => service.caYear > 0)
        .slice(0, 6)
        .map((service) => ({ name: service.prestation, value: Math.round(service.caYear) })),
    [services],
  );

  const clientMonthTop = useMemo(
    () =>
      clientStatsWithHours(monthRevenueEntries, year)
        .filter(
          (client) =>
            !client.unassigned &&
            entityEligibility(statusOf(entityStatuses.data, client.clientId)).ranking,
        )
        .slice(0, 3),
    [monthRevenueEntries, year, entityStatuses.data],
  );
  const clientYearRanked = useMemo(
    () =>
      clientStatsWithHours(yearRevenueEntries, year).filter(
        (client) =>
          !client.unassigned &&
          entityEligibility(statusOf(entityStatuses.data, client.clientId)).ranking,
      ),
    [yearRevenueEntries, year, entityStatuses.data],
  );
  const clientYearTop = useMemo(() => clientYearRanked.slice(0, 3), [clientYearRanked]);

  // Données des graphiques ajoutés depuis le catalogue (présentation seule).
  const widgetCtx = useMemo<WidgetContext>(
    () => ({
      entries: caEntries.data ?? [],
      months: yearStats.months,
      monthlyCa,
      clients: clientYearRanked,
      interventionsByMonth: MONTH_LABELS.map((_, index) =>
        countSaleInterventions(yearRevenueEntries, { year, month: index + 1 }),
      ),
      currentMonth: month,
      monthLabels: MONTH_LABELS,
      year,
    }),
    [
      caEntries.data,
      yearStats.months,
      monthlyCa,
      clientYearRanked,
      yearRevenueEntries,
      year,
      month,
    ],
  );

  const crNotifications = useMemo(
    () => (notifications.data ?? []).filter(isCrNotification),
    [notifications.data],
  );
  const sstData = useMemo(() => {
    const rows = sstRows({
      missions: missions.data ?? [],
      ssts: subcontractors.data ?? [],
      clients: clients.data ?? [],
      mode: "reel",
      year,
    });
    return { totals: sstTotals(rows), bySst: bySubcontractor(rows).slice(0, 6) };
  }, [missions.data, subcontractors.data, clients.data, year]);
  const sst = sstData.totals;

  const site = siteWeb.data;
  const siteTotals = useMemo(() => buildSearchTotals(site?.searchRows ?? []), [site?.searchRows]);
  const localRankings = useMemo(
    () => buildLocalRankings(site?.searchRows ?? []),
    [site?.searchRows],
  );
  const keywordMovements = useMemo(
    () => buildKeywordMovements(site?.searchRows ?? [], site?.previousRows ?? []),
    [site?.searchRows, site?.previousRows],
  );
  const searchTrend = useMemo(() => buildSearchTrend(site?.dailyRows ?? []), [site?.dailyRows]);

  const loading =
    entries.isLoading ||
    charges.isLoading ||
    settings.isLoading ||
    chargeRows.isLoading ||
    hoursLedger.isLoading ||
    caEntries.isLoading ||
    clients.isLoading ||
    missions.isLoading ||
    subcontractors.isLoading ||
    notifications.isLoading;

  const dashboardStates = [
    states.entries,
    states.charges,
    states.settings,
    states.clients,
    resourceState("pilot-charge-rows", "Charges détaillées", chargeRows),
    resourceState("pilot-hours-ledger", "Heures Vente → Temps", hoursLedger),
    resourceState("pilot-ca-entries", "Chiffre d'affaires", caEntries),
    resourceState("sst-missions", "Missions SST", missions),
    resourceState("sst-subcontractors", "Sous-traitants", subcontractors),
    resourceState("notifications", "Notifications", notifications),
  ];
  const anyError = dashboardStates.some((state) => state.status === "error");

  if (loading && !anyError) {
    return <DashboardSkeleton />;
  }

  return (
    <div className="space-y-5">
      <div className="hidden flex-wrap items-start justify-between gap-3 md:flex">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {layout.page.subtitle || "Pilot Pro"}
          </p>
          <h2 className="font-serif text-3xl font-semibold tracking-tight">
            {layout.page.title || "Dashboard"}
          </h2>
        </div>
        <DashboardCustomizer defs={DASHBOARD_BLOCKS} layout={layout} />
      </div>

      {layout.page.showHealth && <DataHealthBar states={dashboardStates} />}

      <PageBlocks density={layout.page.density}>
        <DashboardBlock id="vue-annee" layout={layout}>
          <PeriodView
            prefs={prefsAnnee}
            icon={CalendarRange}
            title={layout.titleOf("vue-annee", `Vue année ${year}`)}
            stats={[
              {
                label: "Chiffre d'affaires HT",
                kpiId: "ca_annuel",
                value: formatEuro(kpis.caYear),
                delta: variationPct(kpis.caYTD, kpis.caPrevYTD),
                deltaLabel: "vs N-1 à date",
              },
              {
                label: "Charges",
                kpiId: "charges",
                value: formatEuro(yearCharges),
                hint:
                  kpis.caYear > 0
                    ? `${Math.round((yearCharges / kpis.caYear) * 100)} % du CA`
                    : undefined,
              },
              {
                label: "Résultat des saisies",
                value: formatEuro(yearStats.benefice),
                tone: yearStats.benefice < 0 ? "negative" : "positive",
              },
              {
                label: "Interventions",
                value: formatNumber(yearInterventions),
              },
              {
                label: "Temps",
                value: yearHours > 0 ? formatHours(yearHours) : "Non renseigné",
              },
              {
                label: "Marge horaire",
                value:
                  displayedHourlyRate != null
                    ? `${formatEuro(displayedHourlyRate)}/h`
                    : "Non disponible",
                tone:
                  displayedHourlyRate != null &&
                  set.target_hourly_rate > 0 &&
                  displayedHourlyRate < set.target_hourly_rate
                    ? "warning"
                    : undefined,
                hint:
                  set.target_hourly_rate > 0
                    ? `Cible ${formatEuro(set.target_hourly_rate)}/h`
                    : undefined,
              },
            ]}
            mainTitle="CA par mois et par statut · charges"
            statusRows={yearStatusRows}
            categories={yearCategories}
            clients={clientYearTop}
          />
        </DashboardBlock>

        <DashboardBlock id="vue-mois" layout={layout}>
          <PeriodView
            prefs={prefsMois}
            icon={CalendarDays}
            title={layout.titleOf("vue-mois", `Vue mois — ${formatMonthName(now)}`)}
            stats={[
              {
                label: "Chiffre d'affaires HT",
                kpiId: "ca_mois",
                value: formatEuro(kpis.caMonth),
                delta: variationPct(kpis.caMonth, monthlyCa[month]?.previous ?? 0),
                deltaLabel: "vs même mois N-1",
              },
              {
                label: "Charges",
                kpiId: "charges",
                value: formatEuro(monthCharges),
                hint:
                  kpis.caMonth > 0
                    ? `${Math.round((monthCharges / kpis.caMonth) * 100)} % du CA`
                    : undefined,
              },
              {
                label: "Résultat des saisies",
                value: formatEuro(monthResult),
                tone: monthResult < 0 ? "negative" : "positive",
              },
              {
                label: "Interventions",
                value: formatNumber(monthInterventions),
              },
              {
                label: "Temps",
                value: monthHours > 0 ? formatHours(monthHours) : "Non renseigné",
              },
              {
                label: "Marge horaire",
                value: monthRate != null ? `${formatEuro(monthRate)}/h` : "Non disponible",
                tone:
                  monthRate != null &&
                  set.target_hourly_rate > 0 &&
                  monthRate < set.target_hourly_rate
                    ? "warning"
                    : undefined,
                hint:
                  set.target_hourly_rate > 0
                    ? `Cible ${formatEuro(set.target_hourly_rate)}/h`
                    : undefined,
              },
            ]}
            mainTitle="CA par statut · 4 derniers mois"
            statusRows={monthStatusRows}
            categories={monthCategories}
            clients={clientMonthTop}
          />
        </DashboardBlock>

        <DashboardBlock id="objectifs-sst" layout={layout}>
          <Card className="p-4">
            <SectionHeading
              icon={Users}
              title={layout.titleOf("objectifs-sst", "SST")}
              subtitle={`Sous-traitance ${year}`}
              action={
                <CardOptions
                  prefs={prefsSst}
                  choices={[
                    {
                      id: "type",
                      label: "Type de graphique",
                      options: SERIES_TYPES,
                      fallback: "barres",
                    },
                  ]}
                  elements={SST_ELEMENTS}
                />
              }
            />
            {(() => {
              const tiles = [
                { id: "m-cost", label: "Total SST", value: formatEuro(sst.cost) },
                { id: "m-hours", label: "Heures SST", value: formatHours(sst.hours) },
                { id: "m-missions", label: "Missions", value: formatNumber(sst.missions) },
              ].filter((tile) => prefsSst.shown(tile.id));
              const series = SST_SERIES.filter((item) => prefsSst.shown(item.id));
              const showChart = prefsSst.shown("chart") && series.length > 0;
              const columns = [
                tiles.length > 0 ? "0.8fr" : null,
                showChart ? "1.2fr" : null,
              ].filter(Boolean);
              return columns.length === 0 ? (
                <div className="mt-4">
                  <NothingShown />
                </div>
              ) : (
                <div
                  className="mt-4 grid gap-4 xl:[grid-template-columns:var(--cols)]"
                  style={colsStyle(columns.join(" "))}
                >
                  {tiles.length > 0 && (
                    <div className="grid gap-3 sm:grid-cols-3 xl:grid-cols-1">
                      {tiles.map((tile) => (
                        <MiniMetric key={tile.id} label={tile.label} value={tile.value} />
                      ))}
                    </div>
                  )}
                  {showChart && (
                    <div className="h-[var(--chart-h,14rem)]">
                      {missions.isLoading ? (
                        <Skeleton className="h-full w-full" />
                      ) : sstData.bySst.length === 0 ? (
                        <EmptyState icon={Users} title="Aucune mission SST sur l'année." compact />
                      ) : (
                        <SeriesChart
                          data={sstData.bySst.map((row) => ({
                            name: row.key,
                            Coût: Math.round(row.cost),
                            CA: Math.round(row.revenue),
                          }))}
                          xKey="name"
                          series={series}
                          type={prefsSst.choice("type", SERIES_VALUES, "barres")}
                          formatLeft={formatK}
                          formatTooltip={(value) => formatEuro(value)}
                        />
                      )}
                    </div>
                  )}
                </div>
              );
            })()}
            {missions.isError && (
              <DataStateNotice
                state={resourceState("sst-missions", "Missions SST", missions)}
                className="mt-3"
              />
            )}
          </Card>
        </DashboardBlock>

        <DashboardBlock id="rentabilite" layout={layout}>
          <Card className="p-4">
            <SectionHeading
              icon={LineChartIcon}
              title={layout.titleOf("rentabilite", "Rentabilité par prestation")}
              subtitle="Taux horaire et CA par prestation"
              action={
                <CardOptions
                  prefs={prefsRenta}
                  choices={[
                    {
                      id: "type",
                      label: "Type de graphique",
                      options: SERIES_TYPES_SIMPLE,
                      fallback: "barres",
                    },
                  ]}
                  elements={RENTA_ELEMENTS}
                />
              }
            />
            <div className="mt-4 h-[var(--chart-h,18rem)]">
              {hoursLedger.isLoading ? (
                <Skeleton className="h-full w-full" />
              ) : services.length === 0 ? (
                <EmptyState
                  icon={LineChartIcon}
                  title="Données de prestation insuffisantes."
                  compact
                />
              ) : RENTA_SERIES.every((item) => !prefsRenta.shown(item.id)) ? (
                <NothingShown />
              ) : (
                <SeriesChart
                  data={serviceChartRows(services)}
                  xKey="name"
                  series={RENTA_SERIES.filter((item) => prefsRenta.shown(item.id))}
                  type={prefsRenta.choice("type", SIMPLE_VALUES, "barres")}
                  formatLeft={(v) => `${formatHourlyRate(v)}`}
                  formatRight={formatK}
                  formatTooltip={(value, name) =>
                    name === "CA" ? formatEuro(value) : `${formatHourlyRate(value)}`
                  }
                />
              )}
            </div>
          </Card>
        </DashboardBlock>

        <DashboardBlock id="ca-prestation" layout={layout}>
          <Card className="p-4">
            <SectionHeading
              icon={Euro}
              title={layout.titleOf("ca-prestation", "CA par prestation")}
              subtitle={`Part de chaque prestation · ${year}`}
              action={
                <CardOptions
                  prefs={prefsRentaCa}
                  choices={[
                    {
                      id: "type",
                      label: "Type de graphique",
                      options: SHARE_TYPES,
                      fallback: "donut",
                    },
                  ]}
                  elements={[]}
                />
              }
            />
            <div className="mt-4 h-[var(--chart-h,18rem)]">
              {hoursLedger.isLoading ? (
                <Skeleton className="h-full w-full" />
              ) : serviceDonut.length === 0 ? (
                <EmptyState icon={LineChartIcon} title="Données insuffisantes." compact />
              ) : (
                <ShareChart
                  rows={serviceDonut}
                  type={prefsRentaCa.choice("type", SHARE_VALUES, "donut")}
                  formatValue={formatEuro}
                />
              )}
            </div>
          </Card>
        </DashboardBlock>

        <DashboardBlock id="cr" layout={layout} collapsible="Notifications CR">
          <Card className="p-4">
            <SectionHeading
              icon={Bell}
              title={layout.titleOf("cr", "Notifications CR Chantier")}
              subtitle="Annotations, lectures, préconisations et interactions client"
              action={
                <CardOptions
                  prefs={prefsCr}
                  choices={[
                    {
                      id: "lines",
                      label: "Nombre de lignes",
                      options: [
                        { value: "3", label: "3 lignes" },
                        { value: "5", label: "5 lignes" },
                        { value: "10", label: "10 lignes" },
                      ],
                      fallback: "3",
                    },
                  ]}
                  elements={[{ id: "unread", label: "Non lues uniquement", defaultShown: false }]}
                />
              }
            />
            <div className="mt-4 space-y-2">
              {notifications.isLoading ? (
                <Skeleton className="h-28 w-full" />
              ) : crNotifications.length === 0 ? (
                <EmptyState icon={Bell} title="Aucune interaction client récente." compact />
              ) : (
                crNotifications
                  .filter((item) => !prefsCr.shown("unread", false) || !item.is_read)
                  .slice(0, Number(prefsCr.choice("lines", ["3", "5", "10"], "3")))
                  .map((notification) => (
                    <NotificationRow key={notification.id} notification={notification} />
                  ))
              )}
            </div>
          </Card>
        </DashboardBlock>

        <DashboardBlock id="site" layout={layout} collapsible="Trafic et recherche">
          <Card className="p-4">
            <SectionHeading
              icon={Globe2}
              title={layout.titleOf("site", "Trafic & recherche")}
              subtitle="Google Analytics 4 et Search Console · 30 derniers jours"
              action={
                <>
                  <Button asChild size="sm" variant="outline">
                    <Link to="/pilot/site-web">Ouvrir Site web</Link>
                  </Button>
                  <CardOptions
                    prefs={prefsTrafic}
                    choices={[
                      {
                        id: "type",
                        label: "Type de graphique",
                        options: SERIES_TYPES_SIMPLE,
                        fallback: "lignes",
                      },
                    ]}
                    elements={TRAFIC_ELEMENTS}
                  />
                </>
              }
            />
            {(() => {
              const tiles = [
                { id: "m-sessions", label: "Sessions", value: formatNumber(site?.sessions ?? 0) },
                { id: "m-clics", label: "Clics", value: formatNumber(siteTotals.clicks) },
                {
                  id: "m-impressions",
                  label: "Impressions",
                  value: formatNumber(siteTotals.impressions),
                },
                {
                  id: "m-position",
                  label: "Position",
                  value: formatDecimal(siteTotals.position),
                },
              ].filter((tile) => prefsTrafic.shown(tile.id));
              const series = TRAFIC_SERIES.filter((item) => prefsTrafic.shown(item.id));
              const showChart = prefsTrafic.shown("chart") && series.length > 0;
              return (
                <>
                  {tiles.length > 0 && (
                    <div
                      className="mt-4 grid gap-3 sm:[grid-template-columns:var(--cols)]"
                      style={colsStyle(`repeat(${tiles.length}, minmax(0, 1fr))`)}
                    >
                      {tiles.map((tile) => (
                        <MiniMetric
                          key={tile.id}
                          label={tile.label}
                          value={siteWeb.isLoading ? "…" : tile.value}
                        />
                      ))}
                    </div>
                  )}
                  {showChart && (
                    <div className="mt-4 h-[var(--chart-h,16rem)]">
                      {siteWeb.isLoading ? (
                        <Skeleton className="h-full w-full" />
                      ) : searchTrend.length === 0 ? (
                        <EmptyState
                          icon={Search}
                          title="Aucune courbe Search Console disponible."
                          compact
                        />
                      ) : (
                        <SeriesChart
                          data={searchTrend}
                          xKey="date"
                          series={series}
                          type={prefsTrafic.choice("type", SIMPLE_VALUES, "lignes")}
                          formatLeft={formatNumber}
                          formatRight={formatNumber}
                          formatTooltip={(value) => formatNumber(value)}
                        />
                      )}
                    </div>
                  )}
                  {tiles.length === 0 && !showChart && (
                    <div className="mt-4">
                      <NothingShown />
                    </div>
                  )}
                </>
              );
            })()}
            <SiteErrors errors={site?.errors} />
          </Card>
        </DashboardBlock>

        <DashboardBlock id="seo-local" layout={layout} collapsible="SEO local">
          <Card className="p-4">
            <SectionHeading
              icon={MapPin}
              title={layout.titleOf("seo-local", "SEO local")}
              subtitle="Communes autour de Montpellier"
              action={<CardOptions prefs={prefsSeo} elements={SEO_ELEMENTS} />}
            />
            {prefsSeo.shown("communes") && (
              <>
                <div className="mt-4 space-y-2">
                  {siteWeb.isLoading ? (
                    <Skeleton className="h-40 w-full" />
                  ) : localRankings.length === 0 ? (
                    <EmptyState icon={MapPin} title="Aucune requête locale disponible." compact />
                  ) : (
                    localRankings.slice(0, showAllCommunes ? 16 : 6).map((row) => (
                      <div
                        key={row.commune}
                        className="grid grid-cols-[1fr_auto_auto] items-center gap-2 rounded-md border border-border/70 px-3 py-2 text-sm"
                      >
                        <span className="font-medium">{row.commune}</span>
                        <span className="text-muted-foreground">
                          {formatNumber(row.impressions)} imp.
                        </span>
                        <Badge variant="outline">pos. {formatDecimal(row.position)}</Badge>
                      </div>
                    ))
                  )}
                </div>
                {localRankings.length > 6 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="mt-2 w-full"
                    onClick={() => setShowAllCommunes((shown) => !shown)}
                  >
                    {showAllCommunes
                      ? "Voir moins"
                      : `Voir plus (${Math.min(localRankings.length - 6, 10)})`}
                  </Button>
                )}
              </>
            )}
            {(prefsSeo.shown("hausse") || prefsSeo.shown("baisse")) && (
              <div
                className="mt-4 grid gap-3 sm:[grid-template-columns:var(--cols)]"
                style={colsStyle(
                  `repeat(${Number(prefsSeo.shown("hausse")) + Number(prefsSeo.shown("baisse"))}, minmax(0, 1fr))`,
                )}
              >
                {prefsSeo.shown("hausse") && (
                  <KeywordList title="En hausse" rows={keywordMovements.up} icon={TrendingUp} />
                )}
                {prefsSeo.shown("baisse") && (
                  <KeywordList title="En baisse" rows={keywordMovements.down} icon={TrendingDown} />
                )}
              </div>
            )}
            {SEO_ELEMENTS.every((item) => !prefsSeo.shown(item.id)) && (
              <div className="mt-4">
                <NothingShown />
              </div>
            )}
          </Card>
        </DashboardBlock>

        {layout.extras.map((id) => (
          <DashboardBlock key={id} id={id} layout={layout}>
            <CatalogWidgetCard extraId={id} layout={layout} ctx={widgetCtx} />
          </DashboardBlock>
        ))}
        {layout.ordered.every((id) => layout.isHidden(id)) && (
          <div className="col-span-12">
            <NothingShown message="Tous les blocs sont masqués : ouvrez « Personnaliser » pour en afficher." />
          </div>
        )}
      </PageBlocks>
    </div>
  );
}

function DashboardSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" role="status">
      <Skeleton className="h-12 w-80" />
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 8 }).map((_, index) => (
          <Skeleton key={index} className="h-28 rounded-xl" />
        ))}
      </div>
      <Skeleton className="h-72 rounded-xl" />
    </div>
  );
}

function SectionHeading({
  icon: Icon,
  title,
  subtitle,
  action,
}: {
  icon: typeof Euro;
  title: string;
  subtitle: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-3">
      <div className="rounded-lg bg-primary/10 p-2 text-primary">
        <Icon className="h-4 w-4" />
      </div>
      <div className="min-w-0 flex-1">
        <h3 className="font-serif text-lg font-semibold tracking-tight">{title}</h3>
        <p className="text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {action && <div className="flex shrink-0 items-center gap-1">{action}</div>}
    </div>
  );
}

function NothingShown({
  message = "Aucun élément affiché : ouvrez les options de l'encart pour en choisir.",
}: {
  message?: string;
}) {
  return (
    <p className="rounded-md border border-dashed border-border/70 px-3 py-6 text-center text-sm text-muted-foreground">
      {message}
    </p>
  );
}

function MiniMetric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/70 bg-muted/20 px-3 py-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-1 font-serif text-2xl font-semibold tabular-nums">{value}</p>
    </div>
  );
}

const MONTH_LABELS = [
  "Jan",
  "Fév",
  "Mar",
  "Avr",
  "Mai",
  "Juin",
  "Juil",
  "Aoû",
  "Sep",
  "Oct",
  "Nov",
  "Déc",
];

type PeriodStat = {
  label: string;
  kpiId?: KpiContractId;
  value: string;
  hint?: string;
  tone?: "positive" | "negative" | "warning";
  delta?: number | null;
  deltaLabel?: string;
};

type StatusChartRow = {
  label: string;
  Réglé: number;
  Réalisé: number;
  Planifié: number;
  Particulier: number;
  Charges: number;
};

type ToggleSeries = SeriesDef & { id: string; label: string };

const STATUS_SERIES: ToggleSeries[] = [
  { id: "s-regle", label: "Courbe : Réglé", key: "Réglé", color: PP_COLORS.primary },
  { id: "s-realise", label: "Courbe : Réalisé", key: "Réalisé", color: PP_COLORS.mid },
  { id: "s-planifie", label: "Courbe : Planifié", key: "Planifié", color: PP_COLORS.planned },
  {
    id: "s-charges",
    label: "Courbe : Charges",
    key: "Charges",
    color: PP_COLORS.charges,
    kind: "line",
  },
];

const SST_SERIES: ToggleSeries[] = [
  { id: "s-cost", label: "Série : Coût", key: "Coût", color: PP_COLORS.charges },
  { id: "s-ca", label: "Série : CA", key: "CA", color: PP_COLORS.sales },
];

const RENTA_SERIES: ToggleSeries[] = [
  {
    id: "s-taux",
    label: "Série : Taux horaire",
    key: "taux",
    name: "Taux horaire",
    color: PP_COLORS.primary,
  },
  {
    id: "s-ca",
    label: "Série : CA",
    key: "CA",
    color: PP_COLORS.sales,
    kind: "line",
    axis: "right",
  },
];

const TRAFIC_SERIES: ToggleSeries[] = [
  { id: "s-clics", label: "Série : Clics", key: "clics", name: "Clics", color: PP_COLORS.sales },
  {
    id: "s-impr",
    label: "Série : Impressions",
    key: "impressions",
    name: "Impressions",
    color: PP_COLORS.primary,
  },
  {
    id: "s-pos",
    label: "Série : Position",
    key: "position",
    name: "Position",
    color: PP_COLORS.warning,
    axis: "right",
  },
];

const seriesElements = (series: ToggleSeries[]) =>
  series.map((item) => ({ id: item.id, label: item.label }));

const SST_ELEMENTS = [
  { id: "m-cost", label: "Total SST" },
  { id: "m-hours", label: "Heures SST" },
  { id: "m-missions", label: "Missions" },
  { id: "chart", label: "Graphique" },
  ...seriesElements(SST_SERIES),
];

const RENTA_ELEMENTS = seriesElements(RENTA_SERIES);

const TRAFIC_ELEMENTS = [
  { id: "m-sessions", label: "Sessions" },
  { id: "m-clics", label: "Clics" },
  { id: "m-impressions", label: "Impressions" },
  { id: "m-position", label: "Position" },
  { id: "chart", label: "Graphique" },
  ...seriesElements(TRAFIC_SERIES),
];

const SEO_ELEMENTS = [
  { id: "communes", label: "Communes" },
  { id: "hausse", label: "Mots-clés en hausse" },
  { id: "baisse", label: "Mots-clés en baisse" },
];

const CLIENT_NAME_MAX = 18;

const SHARE_VALUES = SHARE_TYPES.map((item) => item.value);

const SERIES_VALUES = SERIES_TYPES.map((item) => item.value);

const SIMPLE_VALUES = SERIES_TYPES_SIMPLE.map((item) => item.value);

/** Colonnes d'une grille pilotées par une variable CSS (présentation seule). */
function colsStyle(template: string): CSSProperties {
  return { "--cols": template } as CSSProperties;
}

function PeriodView({
  prefs,
  icon: Icon,
  title,
  stats,
  mainTitle,
  statusRows,
  categories,
  clients,
}: {
  prefs: CardPrefs;
  icon: typeof Euro;
  title: string;
  stats: PeriodStat[];
  mainTitle: string;
  statusRows: StatusChartRow[];
  categories: Array<{ name: string; value: number }>;
  clients: ClientStat[];
}) {
  const visibleStats = stats.filter((stat) => prefs.shown(stat.label));
  const series = STATUS_SERIES.filter((item) => prefs.shown(item.id));
  const hasStatus = statusRows.some(
    (row) => row.Réglé + row.Réalisé + row.Planifié + row.Particulier > 0,
  );
  const showStatus = prefs.shown("chart-status");
  const showCategories = prefs.shown("chart-categories");
  const showClients = prefs.shown("chart-clients");
  const clientRows = clients.map((client) => ({
    name:
      client.name.length > CLIENT_NAME_MAX
        ? `${client.name.slice(0, CLIENT_NAME_MAX - 1)}…`
        : client.name,
    value: Math.round(client.ca),
  }));
  const columns = [
    showStatus ? "1.4fr" : null,
    showCategories ? "0.8fr" : null,
    showClients ? "0.8fr" : null,
  ].filter(Boolean);
  const elements = [
    ...stats.map((stat) => ({ id: stat.label, label: stat.label })),
    { id: "chart-status", label: "Graphique CA par statut" },
    ...seriesElements(STATUS_SERIES),
    { id: "chart-categories", label: "Graphique CA par catégorie" },
    { id: "chart-clients", label: "Graphique Top 3 clients" },
  ];
  const choices = [
    { id: "type-status", label: "Type — CA par statut", options: SERIES_TYPES, fallback: "empile" },
    {
      id: "type-categories",
      label: "Type — CA par catégorie",
      options: SHARE_TYPES,
      fallback: "donut",
    },
    { id: "type-clients", label: "Type — Top 3 clients", options: SHARE_TYPES, fallback: "barres" },
  ];
  return (
    <Card className="p-4">
      <div className="flex items-center gap-2">
        <div className="rounded-lg bg-primary/10 p-1.5 text-primary">
          <Icon className="h-4 w-4" />
        </div>
        <h3 className="flex-1 font-serif text-lg font-semibold tracking-tight">{title}</h3>
        <CardOptions prefs={prefs} elements={elements} choices={choices} />
      </div>
      {visibleStats.length > 0 && (
        <div
          className="mt-3 grid grid-cols-2 gap-2 md:grid-cols-3 xl:[grid-template-columns:var(--cols)]"
          style={colsStyle(`repeat(${visibleStats.length}, minmax(0, 1fr))`)}
        >
          {visibleStats.map((stat) => (
            <div
              key={stat.label}
              className="rounded-md border border-border/70 bg-muted/20 px-3 py-2"
            >
              <div className="flex items-start justify-between gap-1">
                <p className="truncate text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  {stat.label}
                </p>
                <KpiSourceInfo kpiId={stat.kpiId} className="-mt-1 h-5 w-5 shrink-0" />
              </div>
              <p
                className={cn(
                  "font-serif text-xl font-semibold tabular-nums",
                  stat.tone === "negative" && "text-destructive",
                  stat.tone === "warning" && "text-[var(--pp-warning)]",
                )}
              >
                {stat.value}
              </p>
              <p
                className={cn(
                  "truncate text-[11px] tabular-nums",
                  stat.delta == null
                    ? "text-muted-foreground"
                    : stat.delta >= 0
                      ? "text-primary"
                      : "text-destructive",
                )}
              >
                {stat.delta != null
                  ? `${stat.delta >= 0 ? "+" : ""}${formatPercent(stat.delta)} ${stat.deltaLabel ?? ""}`
                  : (stat.hint ?? " ")}
              </p>
            </div>
          ))}
        </div>
      )}
      {columns.length > 0 && (
        <div
          className="mt-4 grid gap-4 xl:[grid-template-columns:var(--cols)]"
          style={colsStyle(columns.join(" "))}
        >
          {showStatus && (
            <div>
              <p className="text-xs font-medium text-muted-foreground">{mainTitle}</p>
              <div className="mt-1 h-[var(--chart-h,12rem)]">
                {!hasStatus ? (
                  <EmptyState icon={LineChartIcon} title="Aucune vente sur la période." compact />
                ) : series.length === 0 ? (
                  <NothingShown />
                ) : (
                  <SeriesChart
                    data={statusRows}
                    xKey="label"
                    series={series}
                    type={prefs.choice("type-status", SERIES_VALUES, "empile")}
                    formatLeft={formatK}
                    formatTooltip={(value) => formatEuro(value)}
                  />
                )}
              </div>
            </div>
          )}
          {showCategories && (
            <div>
              <p className="text-xs font-medium text-muted-foreground">CA par catégorie</p>
              <div className="mt-1 h-[var(--chart-h,12rem)]">
                {categories.length === 0 ? (
                  <EmptyState icon={LineChartIcon} title="Données insuffisantes." compact />
                ) : (
                  <ShareChart
                    rows={categories}
                    type={prefs.choice("type-categories", SHARE_VALUES, "donut")}
                    formatValue={formatEuro}
                  />
                )}
              </div>
            </div>
          )}
          {showClients && (
            <div>
              <p className="text-xs font-medium text-muted-foreground">
                Top 3 clients — rentabilité
              </p>
              <div className="mt-1 h-[var(--chart-h,12rem)]">
                {clientRows.length === 0 ? (
                  <EmptyState icon={Users} title="Aucun client classable." compact />
                ) : (
                  <ShareChart
                    rows={clientRows}
                    type={prefs.choice("type-clients", SHARE_VALUES, "barres")}
                    formatValue={formatEuro}
                  />
                )}
              </div>
            </div>
          )}
        </div>
      )}
      {visibleStats.length === 0 && columns.length === 0 && (
        <div className="mt-3">
          <NothingShown />
        </div>
      )}
    </Card>
  );
}

function KeywordList({
  title,
  rows,
  icon: Icon,
}: {
  title: string;
  rows: Array<{ keyword: string; delta: number; impressions: number }>;
  icon: typeof TrendingUp;
}) {
  return (
    <div className="rounded-md border border-border/70 p-3">
      <p className="flex items-center gap-1.5 text-sm font-medium">
        <Icon className="h-4 w-4 text-primary" /> {title}
      </p>
      <div className="mt-2 space-y-1.5">
        {rows.length === 0 ? (
          <p className="text-xs text-muted-foreground">Données insuffisantes.</p>
        ) : (
          rows.map((row) => (
            <div key={row.keyword} className="flex items-center justify-between gap-2 text-xs">
              <span className="min-w-0 truncate">{row.keyword}</span>
              <span className="shrink-0 font-medium tabular-nums">
                {row.delta > 0 ? "+" : ""}
                {formatNumber(row.delta)}
              </span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function NotificationRow({ notification }: { notification: AppNotification }) {
  return (
    <div className="flex items-start gap-3 rounded-md border border-border/70 px-3 py-2">
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{notification.title}</p>
        {notification.body && (
          <p className="line-clamp-2 text-xs text-muted-foreground">{notification.body}</p>
        )}
        <p className="mt-1 text-xs text-muted-foreground">
          {formatDateShort(notification.created_at)}
        </p>
      </div>
      {!notification.is_read && <Badge>Non lu</Badge>}
    </div>
  );
}

function SiteErrors({ errors }: { errors?: SiteSnapshot["errors"] }) {
  const messages = Object.values(errors ?? {})
    .map((code) => friendlyConnectionError(code) ?? code)
    .filter(Boolean);
  if (messages.length === 0) return null;
  return (
    <div className="mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive">
      {messages[0]}
    </div>
  );
}

async function loadSiteSnapshot(): Promise<SiteSnapshot> {
  const current = dateRange(30, 1);
  const previous = dateRange(30, 31);
  const errors: SiteSnapshot["errors"] = {};

  const [daily, currentQueries, previousQueries, analytics] = await Promise.all([
    querySearchConsole({
      siteUrl: SITE_URL,
      startDate: current.start,
      endDate: current.end,
      dimensions: ["date"],
    }),
    querySearchConsole({
      siteUrl: SITE_URL,
      startDate: current.start,
      endDate: current.end,
      dimensions: ["query"],
    }),
    querySearchConsole({
      siteUrl: SITE_URL,
      startDate: previous.start,
      endDate: previous.end,
      dimensions: ["query"],
    }),
    loadAnalyticsSessions(current.start, current.end),
  ]);

  if (daily.error) errors.google_search_console = daily.error;
  if (currentQueries.error) errors.google_search_console = currentQueries.error;
  if (analytics.error) errors.analytics = analytics.error;

  return {
    searchRows: currentQueries.data?.rows ?? [],
    previousRows: previousQueries.data?.rows ?? [],
    dailyRows: daily.data?.rows ?? [],
    sessions: analytics.sessions,
    errors,
  };
}

async function loadAnalyticsSessions(
  startDate: string,
  endDate: string,
): Promise<{ sessions: number | null; error: string | null }> {
  const propertiesResult = await listAnalyticsProperties();
  if (propertiesResult.error) return { sessions: null, error: propertiesResult.error };
  const properties = propertiesResult.data?.properties ?? [];
  const selected = pickProperty(
    properties,
    readSavedGa4Property(),
    SITE_WEB_DEFAULT_GA4_PROPERTY_ID,
  );
  if (!selected)
    return { sessions: null, error: "Aucune propriété Google Analytics 4 accessible." };
  const reportResult = await runAnalyticsReport({
    propertyId: selected.name.replace(/^properties\//, ""),
    startDate,
    endDate,
    dimensions: ["date"],
    metrics: ["sessions"],
  });
  if (reportResult.error) return { sessions: null, error: reportResult.error };
  const report = reportResult.data as AnalyticsReport | null;
  const sessions = (report?.rows ?? []).reduce(
    (sum, row) => sum + Number(row.metricValues?.[0]?.value ?? 0),
    0,
  );
  return { sessions, error: null };
}

function scopedRevenueEntries(entries: PilotEntry[], year: number, month?: number): PilotEntry[] {
  return entries.filter((entry) => {
    const d = new Date(entry.entry_date);
    if (!Number.isFinite(d.getTime())) return false;
    if (d.getFullYear() !== year) return false;
    if (month != null && d.getMonth() + 1 !== month) return false;
    return Number(entry.amount_ht) > 0;
  });
}

function buildSearchTotals(rows: SearchRow[]) {
  const clicks = rows.reduce((sum, row) => sum + Number(row.clicks ?? 0), 0);
  const impressions = rows.reduce((sum, row) => sum + Number(row.impressions ?? 0), 0);
  const weightedPosition = rows.reduce(
    (sum, row) => sum + Number(row.position ?? 0) * Number(row.impressions ?? 0),
    0,
  );
  return {
    clicks,
    impressions,
    position: impressions > 0 ? weightedPosition / impressions : 0,
  };
}

function buildLocalRankings(rows: SearchRow[]) {
  return LOCAL_TERMS.map((term) => {
    const matching = rows.filter((row) => (row.keys?.[0] ?? "").toLowerCase().includes(term));
    const totals = buildSearchTotals(matching);
    return { commune: labelCommune(term), ...totals };
  })
    .filter((row) => row.impressions > 0)
    .sort((a, b) => a.position - b.position);
}

function buildKeywordMovements(current: SearchRow[], previous: SearchRow[]) {
  const before = new Map(
    previous.map((row) => [row.keys?.[0] ?? "", Number(row.impressions ?? 0)]),
  );
  const movements = current
    .map((row) => {
      const keyword = row.keys?.[0] ?? "";
      return {
        keyword,
        impressions: Number(row.impressions ?? 0),
        delta: Number(row.impressions ?? 0) - (before.get(keyword) ?? 0),
      };
    })
    .filter((row) => row.keyword && row.impressions >= 10 && row.delta !== 0);
  return {
    up: movements
      .filter((row) => row.delta > 0)
      .sort((a, b) => b.delta - a.delta)
      .slice(0, 4),
    down: movements
      .filter((row) => row.delta < 0)
      .sort((a, b) => a.delta - b.delta)
      .slice(0, 4),
  };
}

function buildSearchTrend(rows: SearchRow[]) {
  return rows.slice(-30).map((row) => ({
    date: formatDateShort(row.keys?.[0] ?? ""),
    clics: Number(row.clicks ?? 0),
    impressions: Number(row.impressions ?? 0),
    position: Number(row.position ?? 0),
  }));
}

function serviceChartRows(services: ReturnType<typeof analyzeServices>) {
  return services
    .filter((service) => service.caYear > 0 || (service.tauxHoraire ?? 0) > 0)
    .slice(0, 8)
    .map((service) => ({
      name: service.prestation,
      taux: Math.round(service.tauxHoraire ?? 0),
      CA: Math.round(service.caYear),
    }));
}

function isCrNotification(notification: AppNotification): boolean {
  const text =
    `${notification.type} ${notification.title} ${notification.body ?? ""}`.toLowerCase();
  return [
    "cr",
    "compte",
    "rapport",
    "annotation",
    "préconisation",
    "preconisation",
    "client",
    "lu",
    "question",
  ].some((word) => text.includes(word));
}

function dateRange(days: number, endOffsetDays: number) {
  const end = new Date();
  end.setDate(end.getDate() - endOffsetDays);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

function formatMonthName(date: Date): string {
  return date.toLocaleDateString("fr-FR", { month: "long", year: "numeric" });
}

function formatDateShort(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "—";
  return date.toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit" });
}

function formatNumber(value: number): string {
  return new Intl.NumberFormat("fr-FR").format(Math.round(value));
}

function formatDecimal(value: number): string {
  return value > 0 ? value.toFixed(1).replace(".", ",") : "—";
}

function formatK(value: number): string {
  if (Math.abs(value) >= 1000) return `${Math.round(value / 1000)} k`;
  return String(Math.round(value));
}

function labelCommune(term: string): string {
  const map: Record<string, string> = {
    "saint jean de vedas": "Saint-Jean-de-Védas",
    "saint-jean-de-védas": "Saint-Jean-de-Védas",
    "le cres": "Le Crès",
    "le crès": "Le Crès",
    perols: "Pérols",
    "saint gely du fesc": "Saint-Gély-du-Fesc",
    "saint-gély-du-fesc": "Saint-Gély-du-Fesc",
    "prades le lez": "Prades-le-Lez",
    "montferrier sur lez": "Montferrier-sur-Lez",
    "saint clement de riviere": "Saint-Clément-de-Rivière",
    "villeneuve les maguelone": "Villeneuve-lès-Maguelone",
    "palavas les flots": "Palavas-les-Flots",
  };
  return map[term] ?? term.charAt(0).toUpperCase() + term.slice(1);
}

export { DashboardPage };
export default DashboardPage;
