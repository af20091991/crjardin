import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { AppShell } from "@/components/AppShell";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Plus, ClipboardList, ChevronRight, Search, X, CalendarClock } from "lucide-react";
import { listWorksiteSheets, INTERVENANTS } from "@/lib/worksite";
import { listClients } from "@/lib/clients";
import { listMissions, listSubcontractors } from "@/lib/subcontractors";
import { useRole } from "@/hooks/use-role";
import { parseWorksiteIntervenants } from "@/lib/worksite-sst";
import type { WorksiteSheet } from "@/lib/worksite";
import type { SubcontractorMission } from "@/lib/subcontractors";

type Period = "all" | "upcoming" | "30d" | "year" | "undated";

type SortKey = "date_desc" | "date_asc" | "client";

/** Ligne de la liste : une fiche de chantier ou une mission sous-traitée (SST). */
type Entry =
  | {
      kind: "fiche";
      id: string;
      date: string | null;
      label: string;
      sheet: WorksiteSheet;
      /** Mission SST liée à cette fiche (même intervention, une seule ligne à l'écran). */
      mission: SubcontractorMission | null;
      sstName: string | null;
    }
  | {
      kind: "mission";
      id: string;
      date: string | null;
      label: string;
      mission: SubcontractorMission;
      sstName: string;
      clientName: string;
    };

const PAGE = 25;

function sheetName(s: WorksiteSheet) {
  return [s.civility?.trim(), s.client_name?.trim()].filter(Boolean).join(" ") || "Sans nom";
}

function monthKey(d: string | null) {
  if (!d) return "sans-date";
  const dt = new Date(d);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key: string) {
  if (key === "sans-date") return "Sans date";
  const [y, m] = key.split("-");
  return new Date(Number(y), Number(m) - 1, 1).toLocaleDateString("fr-FR", {
    month: "long",
    year: "numeric",
  });
}

export function FichesIndexRoute() {
  return (
    <AppShell title="Fiches SST">
      <FichesIndex />
    </AppShell>
  );
}

export function FichesIndex() {
  const navigate = useNavigate();
  const { canEdit, canView, role, isLoading: roleLoading } = useRole();
  // La création de fiche est réservée au gérant : le prestataire n'y a pas accès.
  const canCreate = canEdit && role !== "prestataire";
  useEffect(() => {
    if (!roleLoading && !canView) navigate({ to: "/", replace: true });
  }, [canView, roleLoading, navigate]);
  const { data: sheets, isLoading } = useQuery({
    queryKey: ["worksite-sheets"],
    queryFn: listWorksiteSheets,
    enabled: canView,
  });
  const { data: missions } = useQuery({
    queryKey: ["sst-missions"],
    queryFn: listMissions,
    enabled: canView,
  });
  const { data: ssts = [] } = useQuery({
    queryKey: ["sst-list"],
    queryFn: listSubcontractors,
    enabled: canView,
  });
  const { data: clients = [] } = useQuery({
    queryKey: ["clients"],
    queryFn: listClients,
    enabled: canView,
  });
  const [search, setSearch] = useState("");
  const [intervenant, setIntervenant] = useState("all");
  const [period, setPeriod] = useState<Period>("all");
  const [sort, setSort] = useState<SortKey>("date_desc");
  const [limit, setLimit] = useState(PAGE);
  const q = search.trim().toLowerCase();
  const entries = useMemo<Entry[]>(() => {
    const now = new Date();
    const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const inPeriod = (date: string | null) => {
      if (period === "all") return true;
      if (!date) return period === "undated";
      if (period === "undated") return false;
      const t = new Date(date).getTime();
      if (period === "upcoming") return t >= todayStart;
      if (period === "30d") return Date.now() - t <= 30 * 864e5;
      return new Date(date).getFullYear() === now.getFullYear();
    };
    const matches = (values: (string | null | undefined)[]) =>
      !q || values.some((f) => f?.toLowerCase().includes(q));

    // Une intervention = une fiche + sa mission liée : une seule ligne est affichée.
    const sstById = new Map(ssts.map((x) => [x.id, x.name]));
    const clientById = new Map(clients.map((c) => [c.id, c.name]));
    const sheetIds = new Set((sheets ?? []).map((x) => x.id));
    const missionBySheet = new Map<string, SubcontractorMission>();
    for (const m of missions ?? []) {
      if (!m.archived_at && m.worksite_sheet_id && sheetIds.has(m.worksite_sheet_id))
        missionBySheet.set(m.worksite_sheet_id, m);
    }

    const fiches: Entry[] = [];
    for (const sheet of sheets ?? []) {
      if (
        intervenant !== "all" &&
        !parseWorksiteIntervenants(sheet.intervenant).includes(intervenant)
      )
        continue;
      if (!inPeriod(sheet.intervention_date)) continue;
      if (
        !matches([
          sheetName(sheet),
          sheet.address,
          ...parseWorksiteIntervenants(sheet.intervenant),
          sheet.intervenant,
          sheet.contact_person,
          ...sheet.tasks,
        ])
      )
        continue;
      const linked = missionBySheet.get(sheet.id) ?? null;
      fiches.push({
        kind: "fiche",
        id: sheet.id,
        date: sheet.intervention_date,
        label: sheetName(sheet),
        sheet,
        mission: linked,
        sstName: linked ? (sstById.get(linked.subcontractor_id) ?? "Sous-traitant") : null,
      });
    }

    // Missions sans fiche (ou dont la fiche n'existe plus) : une ligne « Mission SST ».
    // Filtrées par intervenant seulement si ce filtre n'est pas actif (il vise les fiches).
    const missionEntries: Entry[] = [];
    if (intervenant === "all") {
      for (const m of missions ?? []) {
        if (m.archived_at) continue;
        if (m.worksite_sheet_id && sheetIds.has(m.worksite_sheet_id)) continue;
        if (!inPeriod(m.mission_date)) continue;
        const sstName = sstById.get(m.subcontractor_id) ?? "Sous-traitant";
        const clientName = m.client_id ? (clientById.get(m.client_id) ?? "Client") : "Sans client";
        if (!matches([clientName, m.service_requested, sstName, m.objective])) continue;
        missionEntries.push({
          kind: "mission",
          id: m.id,
          date: m.mission_date,
          label: clientName,
          mission: m,
          sstName,
          clientName,
        });
      }
    }

    const list = [...fiches, ...missionEntries];
    list.sort((a, b) => {
      if (sort === "client") return a.label.localeCompare(b.label, "fr");
      const da = a.date ? new Date(a.date).getTime() : 0;
      const db = b.date ? new Date(b.date).getTime() : 0;
      return sort === "date_asc" ? da - db : db - da;
    });
    return list;
  }, [sheets, missions, ssts, clients, q, intervenant, period, sort]);
  const filtered = entries;
  const visible = filtered.slice(0, limit);
  const groups = useMemo(() => {
    const map = new Map<string, Entry[]>();
    for (const e of visible) {
      const key = sort === "client" ? e.label : monthKey(e.date);
      const arr = map.get(key) ?? [];
      arr.push(e);
      map.set(key, arr);
    }
    return [...map.entries()];
  }, [visible, sort]);
  const hasFilters = q !== "" || intervenant !== "all" || period !== "all";
  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="space-y-3 rounded-xl border border-border bg-card p-3">
        <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2">
          <div className="relative min-w-0">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLimit(PAGE);
              }}
              placeholder="Rechercher un client, une adresse, une tâche…"
              className="pl-9"
            />
          </div>
          {canCreate && (
            <Link to="/fiches/new" className="shrink-0">
              <Button size="sm">
                <Plus className="mr-1.5 h-4 w-4" /> Nouvelle fiche
              </Button>
            </Link>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={intervenant}
            onValueChange={(v) => {
              setIntervenant(v);
              setLimit(PAGE);
            }}
          >
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Tous les intervenants</SelectItem>
              {INTERVENANTS.map((i) => (
                <SelectItem key={i} value={i}>
                  {i}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={period}
            onValueChange={(v) => {
              setPeriod(v as Period);
              setLimit(PAGE);
            }}
          >
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Toutes périodes</SelectItem>
              <SelectItem value="upcoming">À venir</SelectItem>
              <SelectItem value="30d">30 derniers jours</SelectItem>
              <SelectItem value="year">Année en cours</SelectItem>
              <SelectItem value="undated">Sans date</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => setSort(v as SortKey)}>
            <SelectTrigger className="h-8 w-44">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="date_desc">Plus récentes d'abord</SelectItem>
              <SelectItem value="date_asc">Plus anciennes d'abord</SelectItem>
              <SelectItem value="client">Par client (A→Z)</SelectItem>
            </SelectContent>
          </Select>
          {hasFilters && (
            <Button
              size="sm"
              variant="ghost"
              className="h-8"
              onClick={() => {
                setSearch("");
                setIntervenant("all");
                setPeriod("all");
              }}
            >
              <X className="mr-1 h-3.5 w-3.5" /> Réinitialiser
            </Button>
          )}
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        {filtered.length} fiche{filtered.length > 1 ? "s" : ""}
        {visible.length < filtered.length ? ` · ${visible.length} affichée(s)` : ""}
      </p>
      {isLoading ? (
        <div className="space-y-2">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-14 w-full rounded-xl" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-10 text-center">
            <ClipboardList className="h-8 w-8 text-muted-foreground/60" />
            <p className="text-sm text-muted-foreground">Aucune fiche ne correspond.</p>
            {canCreate && (
              <Link to="/fiches/new">
                <Button>
                  <Plus className="mr-1.5 h-4 w-4" /> Créer une fiche
                </Button>
              </Link>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map(([key, rows]) => (
            <section key={key} className="space-y-1.5">
              <div className="flex items-baseline justify-between px-1">
                <h2 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {sort === "client" ? key : monthLabel(key)}
                </h2>
                <span className="text-[11px] text-muted-foreground">{rows.length}</span>
              </div>
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                {rows.map((e) =>
                  e.kind === "fiche" ? (
                    <Link
                      key={`fiche-${e.id}`}
                      to="/fiches/$ficheId"
                      params={{ ficheId: e.id }}
                      className="flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-accent/40"
                    >
                      <div className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
                        {e.date ? new Date(e.date).toLocaleDateString("fr-FR") : "—"}
                      </div>
                      <Badge variant="outline" className="shrink-0">
                        <ClipboardList className="mr-1 h-3 w-3" /> Fiche
                      </Badge>
                      {e.mission && (
                        <Badge className="shrink-0">
                          <CalendarClock className="mr-1 h-3 w-3" /> Mission SST
                        </Badge>
                      )}
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{e.label}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {e.sheet.address ?? "Adresse non renseignée"}
                          {e.sheet.tasks.length ? ` · ${e.sheet.tasks.length} tâche(s)` : ""}
                        </p>
                      </div>
                      {e.sstName && (
                        <Badge variant="secondary" className="shrink-0">
                          {e.sstName}
                        </Badge>
                      )}
                      {parseWorksiteIntervenants(e.sheet.intervenant).map((n) => (
                        <Badge key={n} variant="secondary" className="shrink-0">
                          {n}
                        </Badge>
                      ))}
                      <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                    </Link>
                  ) : (
                    <div
                      key={`mission-${e.id}`}
                      className="flex items-center gap-3 border-l-4 border-l-primary bg-primary/5 px-3 py-2.5"
                    >
                      <div className="w-24 shrink-0 text-xs tabular-nums text-muted-foreground">
                        {e.date ? new Date(e.date).toLocaleDateString("fr-FR") : "—"}
                      </div>
                      <Badge className="shrink-0">
                        <CalendarClock className="mr-1 h-3 w-3" /> Mission SST
                      </Badge>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{e.clientName}</p>
                        <p className="truncate text-xs text-muted-foreground">
                          {e.mission.service_requested}
                          {e.mission.objective ? ` · ${e.mission.objective}` : ""}
                        </p>
                      </div>
                      <Badge variant="secondary" className="shrink-0">
                        {e.sstName}
                      </Badge>
                    </div>
                  ),
                )}
              </div>
            </section>
          ))}
          {visible.length < filtered.length && (
            <div className="flex justify-center pt-1">
              <Button variant="outline" onClick={() => setLimit((l) => l + PAGE)}>
                Afficher {Math.min(PAGE, filtered.length - visible.length)} de plus
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
export default FichesIndexRoute;
