import { supabase } from "@/integrations/supabase/client";

async function uid(): Promise<string> {
  const { data } = await supabase.auth.getUser();
  if (!data.user) throw new Error("Non authentifié");
  return data.user.id;
}

export type GoalTheme = "commercial" | "financier" | "operationnel" | "clients" | "personnel";
export type GoalPriority = "haute" | "moyenne" | "basse";
export type GoalStatus = "en_cours" | "termine" | "echoue" | "abandonne";

export const THEMES: GoalTheme[] = [
  "commercial",
  "financier",
  "operationnel",
  "clients",
  "personnel",
];

export const THEME_META: Record<
  GoalTheme,
  { label: string; short: string; icon: string; color: string }
> = {
  commercial: {
    label: "Commercial & Développement",
    short: "Commercial",
    icon: "🎯",
    color: "#4F8E33",
  },
  financier: { label: "Financier & Rentabilité", short: "Financier", icon: "💰", color: "#EE8627" },
  operationnel: {
    label: "Opérationnel & Organisation",
    short: "Opérationnel",
    icon: "⚙️",
    color: "#2E8CCC",
  },
  clients: { label: "Clients & Fidélisation", short: "Clients", icon: "👥", color: "#9333EA" },
  personnel: { label: "Personnel & Formation", short: "Personnel", icon: "📚", color: "#0891B2" },
};

export const PRIORITY_META: Record<GoalPriority, { label: string; tone: string }> = {
  haute: { label: "Haute", tone: "bg-rose-100 text-rose-700 border-rose-200" },
  moyenne: { label: "Moyenne", tone: "bg-amber-100 text-amber-700 border-amber-200" },
  basse: { label: "Basse", tone: "bg-slate-100 text-slate-600 border-slate-200" },
};

export const STATUS_META: Record<GoalStatus, { label: string; icon: string; tone: string }> = {
  en_cours: { label: "En cours", icon: "⏳", tone: "bg-blue-100 text-blue-700 border-blue-200" },
  termine: {
    label: "Réussi",
    icon: "✅",
    tone: "bg-emerald-100 text-emerald-700 border-emerald-200",
  },
  echoue: { label: "Échoué", icon: "💥", tone: "bg-orange-100 text-orange-700 border-orange-200" },
  abandonne: { label: "Abandonné", icon: "❌", tone: "bg-rose-100 text-rose-700 border-rose-200" },
};

export interface Goal {
  id: string;
  user_id: string;
  /** Exercice auquel l'objectif appartient (ex. 2026, 2027). */
  annee: number;
  theme: GoalTheme;
  title: string;
  deadline: string | null;
  priority: GoalPriority;
  status: GoalStatus;
  completed_date: string | null;
  comment: string | null;
  position: number;
  created_at: string;
  updated_at: string;
  /** Échéance réelle (date). L'ancien champ texte `deadline` reste affiché s'il n'y a pas de date. */
  echeance: string | null;
  /** Indicateur mesurable : valeur cible, valeur actuelle et unité. */
  valeur_cible: number | null;
  valeur_actuelle: number | null;
  unite: string | null;
  /** Motif renseigné pour un objectif échoué ou abandonné. */
  motif: string | null;
}

export interface GoalMilestone {
  id: string;
  user_id: string;
  goal_id: string;
  libelle: string;
  fait: boolean;
  position: number;
  created_at: string;
}

export type GoalInput = {
  annee?: number;
  theme: GoalTheme;
  title: string;
  deadline?: string | null;
  priority?: GoalPriority;
  status?: GoalStatus;
  completed_date?: string | null;
  comment?: string | null;
  position?: number;
  echeance?: string | null;
  valeur_cible?: number | null;
  valeur_actuelle?: number | null;
  unite?: string | null;
  motif?: string | null;
};

/** Avancement d'un objectif mesurable, en %, plafonné à 100. Null si non mesurable. */
export function goalProgress(g: Pick<Goal, "valeur_cible" | "valeur_actuelle">): number | null {
  if (g.valeur_cible == null || g.valeur_cible <= 0 || g.valeur_actuelle == null) return null;
  return Math.max(0, Math.min(100, (g.valeur_actuelle / g.valeur_cible) * 100));
}

/** Objectif en retard : en cours et échéance réelle dépassée. */
export function isGoalLate(g: Pick<Goal, "status" | "echeance">, today = new Date()): boolean {
  if (g.status !== "en_cours" || !g.echeance) return false;
  const limit = new Date(g.echeance).getTime();
  const todayStart = new Date(today).setHours(0, 0, 0, 0);
  return limit < todayStart;
}

export async function listGoals(annee: number): Promise<Goal[]> {
  const { data, error } = await supabase
    .from("pilot_goals")
    .select("*")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw error;
  // Filtre par exercice côté client : la colonne `annee` n'est pas dans les types générés.
  const rows = (data ?? []) as unknown as Goal[];
  return rows.filter((g) => g.annee === annee);
}

export async function createGoal(input: GoalInput): Promise<Goal> {
  const user_id = await uid();
  const { data, error } = await supabase
    .from("pilot_goals")
    .insert({ ...input, user_id } as never)
    .select()
    .single();
  if (error) throw error;
  return data as unknown as Goal;
}

export async function updateGoal(id: string, input: Partial<GoalInput>): Promise<void> {
  const { error } = await supabase
    .from("pilot_goals")
    .update(input as never)
    .eq("id", id);
  if (error) throw error;
}

export async function deleteGoal(id: string): Promise<void> {
  const { error } = await supabase.from("pilot_goals").delete().eq("id", id);
  if (error) throw error;
}

// ---------- Jalons (checklist par objectif) ----------
// Table absente des types générés : accès typé minimal, sans `any`.
type MilestoneQuery = {
  select: (cols: string) => MilestoneQuery;
  insert: (v: unknown) => MilestoneQuery;
  update: (v: unknown) => MilestoneQuery;
  delete: () => MilestoneQuery;
  eq: (col: string, v: unknown) => MilestoneQuery;
  order: (col: string, o: { ascending: boolean }) => MilestoneQuery;
  then: Promise<{ data: unknown; error: { message: string } | null }>["then"];
};
const milestonesTable = () =>
  (supabase as unknown as { from: (t: string) => MilestoneQuery }).from("pilot_goal_milestones");

export async function listMilestones(): Promise<GoalMilestone[]> {
  const { data, error } = await milestonesTable()
    .select("*")
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  return (data ?? []) as GoalMilestone[];
}

export async function createMilestone(
  goal_id: string,
  libelle: string,
  position: number,
): Promise<void> {
  const user_id = await uid();
  const { error } = await milestonesTable().insert({ goal_id, libelle, position, user_id });
  if (error) throw new Error(error.message);
}

export async function updateMilestone(
  id: string,
  input: { fait?: boolean; libelle?: string; position?: number },
): Promise<void> {
  const { error } = await milestonesTable().update(input).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function deleteMilestone(id: string): Promise<void> {
  const { error } = await milestonesTable().delete().eq("id", id);
  if (error) throw new Error(error.message);
}

/** Avancement d'un objectif par jalons, en %. Null s'il n'y a pas de jalon. */
export function milestoneProgress(milestones: GoalMilestone[]): number | null {
  if (milestones.length === 0) return null;
  return (milestones.filter((m) => m.fait).length / milestones.length) * 100;
}

// ---------- Statistiques ----------
export type GoalStats = {
  total: number;
  done: number;
  inProgress: number;
  failed: number;
  abandoned: number;
  completionRate: number; // %
  byStatus: { status: GoalStatus; count: number }[];
  byPriority: { priority: GoalPriority; count: number }[];
  byTheme: { theme: GoalTheme; total: number; done: number; rate: number }[];
};

export function computeGoalStats(goals: Goal[]): GoalStats {
  const total = goals.length;
  const done = goals.filter((g) => g.status === "termine").length;
  const inProgress = goals.filter((g) => g.status === "en_cours").length;
  const failed = goals.filter((g) => g.status === "echoue").length;
  const abandoned = goals.filter((g) => g.status === "abandonne").length;
  // Abandonnés exclus du calcul ; les échoués restent comptés comme engagements non atteints.
  const active = total - abandoned;
  return {
    total,
    done,
    inProgress,
    failed,
    abandoned,
    completionRate: active > 0 ? (done / active) * 100 : 0,
    byStatus: (["en_cours", "termine", "echoue", "abandonne"] as GoalStatus[]).map((status) => ({
      status,
      count: goals.filter((g) => g.status === status).length,
    })),
    byPriority: (["haute", "moyenne", "basse"] as GoalPriority[]).map((priority) => ({
      priority,
      count: goals.filter((g) => g.priority === priority).length,
    })),
    byTheme: THEMES.map((theme) => {
      const rows = goals.filter((g) => g.theme === theme);
      const tDone = rows.filter((g) => g.status === "termine").length;
      const tActive = rows.filter((g) => g.status !== "abandonne").length;
      return {
        theme,
        total: rows.length,
        done: tDone,
        rate: tActive > 0 ? (tDone / tActive) * 100 : 0,
      };
    }),
  };
}
