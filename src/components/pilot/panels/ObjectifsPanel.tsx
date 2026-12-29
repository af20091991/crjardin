import { useMemo, useState } from "react";
import { LoadingState } from "@/components/pilot/LoadingState";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  listGoals,
  createGoal,
  updateGoal,
  deleteGoal,
  computeGoalStats,
  goalProgress,
  isGoalLate,
  listMilestones,
  createMilestone,
  updateMilestone,
  deleteMilestone,
  milestoneProgress,
  THEMES,
  THEME_META,
  PRIORITY_META,
  STATUS_META,
  type Goal,
  type GoalInput,
  type GoalMilestone,
  type GoalTheme,
  type GoalPriority,
  type GoalStatus,
} from "@/lib/pilot-goals";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Plus,
  Trash2,
  Pencil,
  Target,
  CheckCircle2,
  Clock,
  TrendingUp,
  CalendarDays,
  ChevronUp,
  ChevronDown,
  ListChecks,
  AlertTriangle,
  Archive,
  Gauge,
} from "lucide-react";
import { toast } from "sonner";
import { formatPercent } from "@/lib/format-utils";

type Draft = {
  id?: string;
  theme: GoalTheme;
  title: string;
  echeance: string;
  priority: GoalPriority;
  status: GoalStatus;
  completed_date: string;
  valeur_cible: string;
  valeur_actuelle: string;
  unite: string;
  motif: string;
  comment: string;
};

// Exercices disponibles ; un nouvel exercice apparaît ici dès qu'il est ajouté.
const GOAL_YEARS = [2026, 2027] as const;
// Statuts qui exigent un motif.
const NEEDS_MOTIF: GoalStatus[] = ["echoue", "abandonne"];
// Ordre du clic sur le statut : en cours → réussi → échoué → abandonné → en cours.
const NEXT_STATUS: Record<GoalStatus, GoalStatus> = {
  en_cours: "termine",
  termine: "echoue",
  echoue: "abandonne",
  abandonne: "en_cours",
};

const emptyDraft = (theme: GoalTheme): Draft => ({
  theme,
  title: "",
  echeance: "",
  priority: "moyenne",
  status: "en_cours",
  completed_date: "",
  valeur_cible: "",
  valeur_actuelle: "",
  unite: "",
  motif: "",
  comment: "",
});

const parseNum = (v: string): number | null => {
  const t = v.trim().replace(",", ".");
  if (t === "") return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : NaN;
};

const fmtNum = (v: number | null | undefined) =>
  v == null ? "" : new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 2 }).format(v);

const fmtDate = (iso: string) => new Date(iso).toLocaleDateString("fr-FR");

export function ObjectifsPanel({
  filter,
  onClearFilter,
}: {
  filter?: "retard";
  onClearFilter: () => void;
}) {
  const qc = useQueryClient();
  const [year, setYear] = useState<number>(2026);
  const goalsQ = useQuery({
    queryKey: ["pilot-goals", year],
    queryFn: () => listGoals(year),
  });
  const milestonesQ = useQuery({
    queryKey: ["pilot-goal-milestones"],
    queryFn: listMilestones,
  });
  const allGoals = useMemo(() => goalsQ.data ?? [], [goalsQ.data]);
  const milestonesByGoal = useMemo(() => {
    const map = new Map<string, GoalMilestone[]>();
    for (const m of milestonesQ.data ?? []) {
      const list = map.get(m.goal_id) ?? [];
      list.push(m);
      map.set(m.goal_id, list);
    }
    return map;
  }, [milestonesQ.data]);

  // Filtre « en retard » : objectif en cours dont l'échéance réelle est dépassée.
  const lateGoals = useMemo(() => allGoals.filter((g) => isGoalLate(g)), [allGoals]);
  const goals = filter === "retard" ? lateGoals : allGoals;
  const stats = useMemo(() => computeGoalStats(allGoals), [allGoals]);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(emptyDraft("commercial"));
  const [toDelete, setToDelete] = useState<Goal | null>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [newStep, setNewStep] = useState<Record<string, string>>({});

  const invalidateGoals = () => qc.invalidateQueries({ queryKey: ["pilot-goals"] });
  const invalidateSteps = () => qc.invalidateQueries({ queryKey: ["pilot-goal-milestones"] });
  const onErr = (e: Error) => toast.error(e.message);

  const createMut = useMutation({
    mutationFn: createGoal,
    onSuccess: () => {
      invalidateGoals();
      toast.success("Objectif ajouté");
    },
    onError: onErr,
  });
  const updateMut = useMutation({
    mutationFn: (p: { id: string; input: Partial<GoalInput> }) => updateGoal(p.id, p.input),
    onSuccess: invalidateGoals,
    onError: onErr,
  });
  const deleteMut = useMutation({
    mutationFn: deleteGoal,
    onSuccess: () => {
      invalidateGoals();
      toast.success("Objectif supprimé");
    },
    onError: onErr,
  });
  const reorderMut = useMutation({
    mutationFn: async (p: { a: string; pa: number; b: string; pb: number }) => {
      await updateGoal(p.a, { position: p.pa });
      await updateGoal(p.b, { position: p.pb });
    },
    onSuccess: invalidateGoals,
    onError: onErr,
  });
  const addStepMut = useMutation({
    mutationFn: (p: { goal_id: string; libelle: string; position: number }) =>
      createMilestone(p.goal_id, p.libelle, p.position),
    onSuccess: invalidateSteps,
    onError: onErr,
  });
  const toggleStepMut = useMutation({
    mutationFn: (p: { id: string; fait: boolean }) => updateMilestone(p.id, { fait: p.fait }),
    onSuccess: invalidateSteps,
    onError: onErr,
  });
  const deleteStepMut = useMutation({
    mutationFn: deleteMilestone,
    onSuccess: invalidateSteps,
    onError: onErr,
  });
  // Report des objectifs en cours vers l'exercice suivant (sans doublon de titre).
  const reportMut = useMutation({
    mutationFn: async () => {
      const target = year + 1;
      const existing = await listGoals(target);
      const titles = new Set(existing.map((g) => g.title.trim().toLowerCase()));
      const toCopy = allGoals.filter(
        (g) => g.status === "en_cours" && !titles.has(g.title.trim().toLowerCase()),
      );
      const counters: Partial<Record<GoalTheme, number>> = {};
      for (const g of existing) counters[g.theme] = (counters[g.theme] ?? 0) + 1;
      for (const g of toCopy) {
        counters[g.theme] = (counters[g.theme] ?? 0) + 1;
        await createGoal({
          annee: target,
          theme: g.theme,
          title: g.title,
          priority: g.priority,
          status: "en_cours",
          comment: g.comment,
          valeur_cible: g.valeur_cible,
          valeur_actuelle: g.valeur_actuelle,
          unite: g.unite,
          position: counters[g.theme] ?? 1,
        });
      }
      return toCopy.length;
    },
    onSuccess: (n) => {
      invalidateGoals();
      setReportOpen(false);
      toast.success(`${n} objectif(s) reporté(s) vers ${year + 1}`);
    },
    onError: onErr,
  });

  const openNew = (theme: GoalTheme) => {
    setDraft(emptyDraft(theme));
    setOpen(true);
  };
  const openEdit = (g: Goal, status?: GoalStatus) => {
    setDraft({
      id: g.id,
      theme: g.theme,
      title: g.title,
      echeance: g.echeance ?? "",
      priority: g.priority,
      status: status ?? g.status,
      completed_date: g.completed_date ?? "",
      valeur_cible: fmtNum(g.valeur_cible).replace(/\s/g, ""),
      valeur_actuelle: fmtNum(g.valeur_actuelle).replace(/\s/g, ""),
      unite: g.unite ?? "",
      motif: g.motif ?? "",
      comment: g.comment ?? "",
    });
    setOpen(true);
  };

  const save = () => {
    if (!draft.title.trim()) {
      toast.error("Renseignez l'intitulé de l'objectif");
      return;
    }
    const vc = parseNum(draft.valeur_cible);
    const va = parseNum(draft.valeur_actuelle);
    if (Number.isNaN(vc) || Number.isNaN(va)) {
      toast.error("Les valeurs chiffrées doivent être des nombres");
      return;
    }
    if (NEEDS_MOTIF.includes(draft.status) && !draft.motif.trim()) {
      toast.error(`Un motif est requis pour le statut « ${STATUS_META[draft.status].label} »`);
      return;
    }
    const input: GoalInput = {
      theme: draft.theme,
      title: draft.title.trim(),
      echeance: draft.echeance || null,
      priority: draft.priority,
      status: draft.status,
      completed_date: draft.status === "termine" ? draft.completed_date || null : null,
      valeur_cible: vc,
      valeur_actuelle: va,
      unite: draft.unite.trim() || null,
      motif: NEEDS_MOTIF.includes(draft.status) ? draft.motif.trim() : null,
      comment: draft.comment.trim() || null,
    };
    if (draft.id) {
      updateMut.mutate({ id: draft.id, input });
    } else {
      const pos = allGoals.filter((g) => g.theme === draft.theme).length + 1;
      createMut.mutate({ ...input, annee: year, position: pos });
    }
    setOpen(false);
  };

  const cycleStatus = (g: Goal) => {
    const next = NEXT_STATUS[g.status];
    // Passer à un statut qui exige un motif ouvre directement la fiche pour le saisir.
    if (NEEDS_MOTIF.includes(next)) {
      openEdit(g, next);
      return;
    }
    updateMut.mutate({
      id: g.id,
      input: {
        status: next,
        completed_date:
          next === "termine" ? (g.completed_date ?? new Date().toISOString().slice(0, 10)) : null,
        motif: null,
      },
    });
  };

  const move = (rows: Goal[], idx: number, dir: -1 | 1) => {
    const g = rows[idx];
    const other = rows[idx + dir];
    if (!g || !other) return;
    reorderMut.mutate({
      a: g.id,
      pa: idx + 1 + dir,
      b: other.id,
      pb: idx + 1,
    });
  };

  const addStep = (goalId: string) => {
    const libelle = (newStep[goalId] ?? "").trim();
    if (!libelle) return;
    const count = milestonesByGoal.get(goalId)?.length ?? 0;
    addStepMut.mutate({ goal_id: goalId, libelle, position: count + 1 });
    setNewStep((s) => ({ ...s, [goalId]: "" }));
  };

  const nextYear = year + 1;
  const canReport = (GOAL_YEARS as readonly number[]).includes(nextYear) && stats.inProgress > 0;

  return (
    <div className="space-y-6">
      {/* En-tête */}
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-primary/20 bg-gradient-to-r from-primary/10 via-background to-accent/10 p-4 sm:p-5">
        <div className="space-y-1">
          <h1 className="flex items-center gap-2 font-serif text-2xl font-semibold text-foreground">
            <Target className="h-6 w-6 text-primary" /> Objectifs stratégiques
          </h1>
          <p className="text-sm text-muted-foreground">
            Pilotage de vos objectifs par thématique, en temps réel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Exercice"
            className="inline-flex items-center gap-1 rounded-full border border-border bg-card p-1"
          >
            {GOAL_YEARS.map((y) => (
              <button
                key={y}
                type="button"
                role="tab"
                aria-selected={year === y}
                onClick={() => setYear(y)}
                className={`flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-medium transition-colors ${
                  year === y
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                <CalendarDays className="h-3.5 w-3.5" /> {y}
              </button>
            ))}
          </div>
          <Button onClick={() => openNew("commercial")}>
            <Plus className="mr-1.5 h-4 w-4" /> Nouvel objectif
          </Button>
        </div>
      </div>

      {filter === "retard" && (
        <Card className="border-orange-200 bg-orange-50/50">
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <Clock className="h-4 w-4 text-orange-700" />
            <p className="text-sm text-foreground">
              {lateGoals.length} objectif{lateGoals.length > 1 ? "s" : ""} en retard (échéance
              dépassée, statut « en cours »).
            </p>
            <Button variant="outline" size="sm" className="ml-auto" onClick={onClearFilter}>
              Voir tous les objectifs
            </Button>
          </CardContent>
        </Card>
      )}

      {!goalsQ.isLoading && allGoals.length === 0 && (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-2 p-8 text-center">
            <Target className="h-8 w-8 text-primary/60" />
            <p className="font-medium text-foreground">Aucun objectif pour {year}</p>
            <p className="max-w-md text-sm text-muted-foreground">
              Ajoutez votre premier objectif, puis répartissez-le dans une thématique.
            </p>
            <Button className="mt-2" onClick={() => openNew("commercial")}>
              <Plus className="mr-1.5 h-4 w-4" /> Ajouter un objectif {year}
            </Button>
          </CardContent>
        </Card>
      )}

      {/* KPI */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <KpiTile
          icon={<TrendingUp className="h-4 w-4" />}
          label="Taux d'avancement"
          value={`${formatPercent(stats.completionRate)}`}
          sub={`${stats.done}/${Math.max(stats.total - stats.abandoned, 0)} atteints`}
          accent
        >
          <Progress value={stats.completionRate} className="mt-2 h-1.5" />
        </KpiTile>
        <KpiTile
          icon={<Target className="h-4 w-4" />}
          label="Objectifs suivis"
          value={String(stats.total)}
          sub={`${THEMES.length} thématiques`}
        />
        <KpiTile
          icon={<Clock className="h-4 w-4" />}
          label="En cours"
          value={String(stats.inProgress)}
          sub={
            [
              stats.failed > 0 ? `${stats.failed} échoué(s)` : null,
              stats.abandoned > 0 ? `${stats.abandoned} abandonné(s)` : null,
            ]
              .filter(Boolean)
              .join(" · ") || "Tous actifs"
          }
        />
        <KpiTile
          icon={<CheckCircle2 className="h-4 w-4" />}
          label="Réussis"
          value={String(stats.done)}
          sub={`${stats.byPriority.find((p) => p.priority === "haute")?.count ?? 0} priorité haute`}
        />
      </div>

      {/* Bilan de l'exercice */}
      {allGoals.length > 0 && (
        <Card>
          <CardContent className="flex flex-wrap items-center gap-3 p-4">
            <Archive className="h-4 w-4 text-primary" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-foreground">Bilan {year}</p>
              <p className="text-xs text-muted-foreground">
                {stats.done} réussi(s) · {stats.failed} échoué(s) · {stats.abandoned} abandonné(s) ·{" "}
                {stats.inProgress} en cours
              </p>
            </div>
            {canReport && (
              <Button
                variant="outline"
                size="sm"
                disabled={reportMut.isPending}
                onClick={() => setReportOpen(true)}
              >
                Reporter les objectifs en cours vers {nextYear}
              </Button>
            )}
          </CardContent>
        </Card>
      )}

      {/* Avancement par thématique */}
      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-5">
          {stats.byTheme.map((t) => (
            <div key={t.theme} className="space-y-1.5">
              <div className="flex items-center gap-1.5 text-sm font-medium text-foreground">
                <span>{THEME_META[t.theme].icon}</span>
                <span className="truncate">{THEME_META[t.theme].short}</span>
              </div>
              <Progress value={t.rate} className="h-1.5" />
              <p className="text-xs text-muted-foreground">
                {t.done}/{t.total} · {formatPercent(t.rate)}
              </p>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Cartes par thématique */}
      {goalsQ.isLoading ? (
        <LoadingState label="Chargement…" />
      ) : (
        <div className="space-y-6">
          {THEMES.map((theme) => {
            const rows = goals
              .filter((g) => g.theme === theme)
              .sort((a, b) => a.position - b.position);
            const meta = THEME_META[theme];
            const allRows = allGoals
              .filter((g) => g.theme === theme)
              .sort((a, b) => a.position - b.position);
            return (
              <section key={theme}>
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-lg font-semibold text-foreground">
                    <span>{meta.icon}</span> {meta.label}
                    <Badge variant="secondary" className="ml-1">
                      {rows.length}
                    </Badge>
                  </h2>
                  <Button variant="ghost" size="sm" onClick={() => openNew(theme)}>
                    <Plus className="mr-1 h-4 w-4" /> Ajouter
                  </Button>
                </div>
                {rows.length === 0 ? (
                  <Card>
                    <CardContent className="p-4 text-sm text-muted-foreground">
                      Aucun objectif dans cette thématique.
                    </CardContent>
                  </Card>
                ) : (
                  <div className="grid gap-3 md:grid-cols-2">
                    {rows.map((g) => {
                      const idx = allRows.findIndex((x) => x.id === g.id);
                      return (
                        <GoalCard
                          key={g.id}
                          goal={g}
                          accent={meta.color}
                          steps={milestonesByGoal.get(g.id) ?? []}
                          expanded={!!expanded[g.id]}
                          canUp={idx > 0}
                          canDown={idx >= 0 && idx < allRows.length - 1}
                          newStepValue={newStep[g.id] ?? ""}
                          onNewStepChange={(v) => setNewStep((s) => ({ ...s, [g.id]: v }))}
                          onAddStep={() => addStep(g.id)}
                          onToggleStep={(m) => toggleStepMut.mutate({ id: m.id, fait: !m.fait })}
                          onDeleteStep={(m) => deleteStepMut.mutate(m.id)}
                          onToggleExpand={() => setExpanded((e) => ({ ...e, [g.id]: !e[g.id] }))}
                          onToggle={() => cycleStatus(g)}
                          onEdit={() => openEdit(g)}
                          onDelete={() => setToDelete(g)}
                          onMoveUp={() => move(allRows, idx, -1)}
                          onMoveDown={() => move(allRows, idx, 1)}
                        />
                      );
                    })}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* Dialog ajout/édition */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {draft.id ? "Modifier l'objectif" : `Nouvel objectif ${year}`}
            </DialogTitle>
          </DialogHeader>
          <div className="max-h-[70vh] space-y-4 overflow-y-auto pr-1">
            <div className="space-y-1.5">
              <Label>Thématique</Label>
              <Select
                value={draft.theme}
                onValueChange={(v) => setDraft((d) => ({ ...d, theme: v as GoalTheme }))}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {THEMES.map((t) => (
                    <SelectItem key={t} value={t}>
                      {THEME_META[t].icon} {THEME_META[t].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label>Objectif</Label>
              <Textarea
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
                placeholder="Ex : Augmenter le panier moyen de 500 à 700 €"
                rows={2}
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Échéance</Label>
                <Input
                  type="date"
                  value={draft.echeance}
                  onChange={(e) => setDraft((d) => ({ ...d, echeance: e.target.value }))}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Priorité</Label>
                <Select
                  value={draft.priority}
                  onValueChange={(v) => setDraft((d) => ({ ...d, priority: v as GoalPriority }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(PRIORITY_META) as GoalPriority[]).map((p) => (
                      <SelectItem key={p} value={p}>
                        {PRIORITY_META[p].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label>Statut</Label>
                <Select
                  value={draft.status}
                  onValueChange={(v) => setDraft((d) => ({ ...d, status: v as GoalStatus }))}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {(Object.keys(STATUS_META) as GoalStatus[]).map((s) => (
                      <SelectItem key={s} value={s}>
                        {STATUS_META[s].icon} {STATUS_META[s].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {draft.status === "termine" && (
                <div className="space-y-1.5">
                  <Label>Date de réalisation</Label>
                  <Input
                    type="date"
                    value={draft.completed_date}
                    onChange={(e) => setDraft((d) => ({ ...d, completed_date: e.target.value }))}
                  />
                </div>
              )}
            </div>
            <div className="space-y-1.5 rounded-lg border border-border p-3">
              <Label className="flex items-center gap-1.5">
                <Gauge className="h-3.5 w-3.5" /> Indicateur mesurable (facultatif)
              </Label>
              <div className="grid grid-cols-3 gap-2">
                <Input
                  inputMode="decimal"
                  placeholder="Cible"
                  value={draft.valeur_cible}
                  onChange={(e) => setDraft((d) => ({ ...d, valeur_cible: e.target.value }))}
                />
                <Input
                  inputMode="decimal"
                  placeholder="Actuel"
                  value={draft.valeur_actuelle}
                  onChange={(e) => setDraft((d) => ({ ...d, valeur_actuelle: e.target.value }))}
                />
                <Input
                  placeholder="Unité (€, clients…)"
                  value={draft.unite}
                  onChange={(e) => setDraft((d) => ({ ...d, unite: e.target.value }))}
                />
              </div>
            </div>
            {NEEDS_MOTIF.includes(draft.status) && (
              <div className="space-y-1.5">
                <Label>Motif (obligatoire)</Label>
                <Textarea
                  value={draft.motif}
                  onChange={(e) => setDraft((d) => ({ ...d, motif: e.target.value }))}
                  placeholder={
                    draft.status === "echoue"
                      ? "Pourquoi l'objectif n'a pas été atteint ?"
                      : "Pourquoi l'objectif a été abandonné ?"
                  }
                  rows={2}
                />
              </div>
            )}
            <div className="space-y-1.5">
              <Label>Commentaires</Label>
              <Textarea
                value={draft.comment}
                onChange={(e) => setDraft((d) => ({ ...d, comment: e.target.value }))}
                placeholder="Notes, détails, chiffrage…"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Annuler
            </Button>
            <Button onClick={save} disabled={createMut.isPending || updateMut.isPending}>
              {draft.id ? "Enregistrer" : "Ajouter"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation report */}
      <AlertDialog open={reportOpen} onOpenChange={setReportOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reporter vers {nextYear} ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les {stats.inProgress} objectif(s) en cours de {year} seront copiés dans {nextYear},
              en statut « En cours ». Les objectifs déjà présents en {nextYear} (même intitulé) ne
              sont pas dupliqués. Les objectifs de {year} restent inchangés.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction onClick={() => reportMut.mutate()}>Reporter</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Confirmation suppression */}
      <AlertDialog open={!!toDelete} onOpenChange={(o: boolean) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Supprimer cet objectif ?</AlertDialogTitle>
            <AlertDialogDescription>{toDelete?.title}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Annuler</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (toDelete) deleteMut.mutate(toDelete.id);
                setToDelete(null);
              }}
            >
              Supprimer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function KpiTile({
  icon,
  label,
  value,
  sub,
  accent,
  children,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
  accent?: boolean;
  children?: React.ReactNode;
}) {
  return (
    <Card className={accent ? "border-primary/30 bg-primary/5" : ""}>
      <CardContent className="p-4">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          {icon} {label}
        </div>
        <p className="mt-1 text-2xl font-semibold text-foreground">{value}</p>
        {sub && <p className="text-xs text-muted-foreground">{sub}</p>}
        {children}
      </CardContent>
    </Card>
  );
}

function GoalCard({
  goal,
  accent,
  steps,
  expanded,
  canUp,
  canDown,
  newStepValue,
  onNewStepChange,
  onAddStep,
  onToggleStep,
  onDeleteStep,
  onToggleExpand,
  onToggle,
  onEdit,
  onDelete,
  onMoveUp,
  onMoveDown,
}: {
  goal: Goal;
  accent: string;
  steps: GoalMilestone[];
  expanded: boolean;
  canUp: boolean;
  canDown: boolean;
  newStepValue: string;
  onNewStepChange: (v: string) => void;
  onAddStep: () => void;
  onToggleStep: (m: GoalMilestone) => void;
  onDeleteStep: (m: GoalMilestone) => void;
  onToggleExpand: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onMoveUp: () => void;
  onMoveDown: () => void;
}) {
  const s = STATUS_META[goal.status];
  const p = PRIORITY_META[goal.priority];
  const late = isGoalLate(goal);
  const measure = goalProgress(goal);
  const stepsPct = milestoneProgress(steps);
  const echeanceLabel = goal.echeance ? fmtDate(goal.echeance) : goal.deadline;
  return (
    <Card className="group relative overflow-hidden transition-shadow hover:shadow-md">
      <div className="absolute inset-y-0 left-0 w-1" style={{ backgroundColor: accent }} />
      <CardContent className="space-y-2.5 py-3 pl-4 pr-3">
        <div className="flex items-start justify-between gap-2">
          <p
            className={`text-sm font-medium leading-snug ${goal.status === "abandonne" ? "text-muted-foreground line-through" : "text-foreground"}`}
          >
            {goal.title}
          </p>
          <div className="flex shrink-0 gap-0.5 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100">
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canUp}
              onClick={onMoveUp}
              aria-label="Monter"
            >
              <ChevronUp className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7"
              disabled={!canDown}
              onClick={onMoveDown}
              aria-label="Descendre"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-9 w-9 sm:h-7 sm:w-7" onClick={onEdit}>
              <Pencil className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-rose-600"
              onClick={onDelete}
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={onToggle}
            title="Changer le statut"
            className={`rounded-full border px-2 py-0.5 text-xs font-medium transition-transform hover:scale-105 ${s.tone}`}
          >
            {s.icon} {s.label}
          </button>
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${p.tone}`}>
            {p.label}
          </span>
          {echeanceLabel && (
            <span className="rounded-full border border-border bg-muted/40 px-2 py-0.5 text-xs text-muted-foreground">
              📅 {echeanceLabel}
            </span>
          )}
          {late && (
            <span className="flex items-center gap-1 rounded-full border border-orange-200 bg-orange-50 px-2 py-0.5 text-xs font-medium text-orange-700">
              <AlertTriangle className="h-3 w-3" /> En retard
            </span>
          )}
          {goal.completed_date && (
            <span className="text-xs text-emerald-600">✓ {fmtDate(goal.completed_date)}</span>
          )}
        </div>

        {measure != null && (
          <div className="space-y-1">
            <div className="flex justify-between text-xs text-muted-foreground">
              <span>
                {fmtNum(goal.valeur_actuelle)} / {fmtNum(goal.valeur_cible)} {goal.unite ?? ""}
              </span>
              <span className="font-medium text-foreground">{formatPercent(measure)}</span>
            </div>
            <Progress value={measure} className="h-1.5" />
          </div>
        )}

        {(goal.status === "echoue" || goal.status === "abandonne") && goal.motif && (
          <p className="rounded-md bg-muted/50 px-2 py-1 text-xs text-muted-foreground">
            <span className="font-medium text-foreground">Motif : </span>
            {goal.motif}
          </p>
        )}

        {goal.comment && <p className="text-xs italic text-muted-foreground">{goal.comment}</p>}

        <button
          type="button"
          onClick={onToggleExpand}
          className="flex w-full items-center gap-2 pt-1 text-xs text-muted-foreground hover:text-foreground"
        >
          <ListChecks className="h-3.5 w-3.5" />
          {steps.length === 0
            ? "Ajouter des jalons"
            : `Jalons ${steps.filter((m) => m.fait).length}/${steps.length}`}
          {stepsPct != null && <Progress value={stepsPct} className="h-1 flex-1" />}
          <span className="ml-auto">{expanded ? "Masquer" : "Afficher"}</span>
        </button>

        {expanded && (
          <div className="space-y-1.5 border-t border-border pt-2">
            {steps.map((m) => (
              <div key={m.id} className="group/step flex items-center gap-2 text-sm">
                <Checkbox checked={m.fait} onCheckedChange={() => onToggleStep(m)} />
                <span className={m.fait ? "flex-1 text-muted-foreground line-through" : "flex-1"}>
                  {m.libelle}
                </span>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6 text-rose-600 opacity-100 sm:opacity-0 sm:group-hover/step:opacity-100"
                  onClick={() => onDeleteStep(m)}
                  aria-label="Supprimer le jalon"
                >
                  <Trash2 className="h-3 w-3" />
                </Button>
              </div>
            ))}
            <div className="flex gap-2 pt-1">
              <Input
                className="h-8 text-sm"
                placeholder="Nouveau jalon…"
                value={newStepValue}
                onChange={(e) => onNewStepChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    onAddStep();
                  }
                }}
              />
              <Button size="sm" variant="outline" className="h-8" onClick={onAddStep}>
                Ajouter
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
