import {
  type KeyboardEvent,
  type ReactNode,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { Link, useNavigate, useRouterState } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isOfflineSimulationOn, setOfflineSimulation } from "@/lib/offline-simulation";
import { clearOfflineIdentity } from "@/lib/offline-identity";
import { useAuth } from "@/hooks/use-auth";
import { useIsAdmin } from "@/hooks/use-admin";
import { useRole } from "@/hooks/use-role";
import { isPrestatairePathAllowed } from "@/lib/prestataire-access";
import { NotificationBell } from "@/components/NotificationBell";
import { InstallPrompt } from "@/components/InstallPrompt";
import { NativeAppLayer } from "@/components/NativeAppLayer";
import { MobileUpdatePrompt } from "@/components/MobileUpdatePrompt";
import { MobileQuickBar } from "@/components/MobileQuickBar";
import { GlobalSearch } from "@/components/pilot/GlobalSearch";
import {
  LayoutDashboard,
  Users,
  LogOut,
  Wifi,
  WifiOff,
  Settings,
  Menu,
  Plus,
  FileText,
  ChevronDown,
  Database,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  HardHat,
  Euro,
  CalendarDays,
  Receipt,
  LineChart,
  Clock,
  Globe2,
  FileBarChart,
  Wrench,
  MapPin,
  PackageSearch,
  Leaf,
  Truck,
  Calculator,
  Crown,
  BatteryCharging,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
  SheetClose,
} from "@/components/ui/sheet";
import logo from "@/assets/logo.png";
import { useQueryClient } from "@tanstack/react-query";
import { nativePlugin } from "@/lib/native-app";
import { APP_NAME, APP_VERSION } from "@/lib/app-meta";
import { DevTimeCounter } from "@/components/DevTimeCounter";
import { useAppearance } from "@/lib/appearance";
import { usePilotPeriod, usePilotYear, usePilotYearScope } from "@/lib/pilot-mode";
import { PERIOD_LABELS, type PeriodMode } from "@/lib/pilot-realized";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";

type NavItem = {
  to: string;
  label: string;
  short: string;
  icon: typeof LayoutDashboard;
  exact: boolean;
  primary: boolean;
  section?: string;
};
type NavGroup = { label: string; items: NavItem[]; emptyLabel?: string };

export const DEFAULT_OPEN_GROUP = "Entreprise";
let navGroupState: Record<string, boolean> = { [DEFAULT_OPEN_GROUP]: true };

export const NAV_GROUP_LABELS = [
  "Entreprise",
  "Financier",
  "Client",
  "Activité",
  "E-Jumpy",
  "Configuration",
] as const;

/**
 * Ordre des rubriques selon le profil. Aucune page n'est retirée : l'administrateur (direction)
 * voit toutes les pages ; le prestataire retrouve en premier l'activité terrain.
 */
export function orderGroupsForRole<T extends { label: string }>(groups: T[], role: string): T[] {
  if (role !== "prestataire") return groups;
  const order: string[] = [
    "Activité",
    "E-Jumpy",
    "Client",
    "Entreprise",
    "Financier",
    "Configuration",
  ];
  const rank = (label: string) => {
    const i = order.indexOf(label);
    return i === -1 ? order.length : i;
  };
  return [...groups].sort((a, b) => rank(a.label) - rank(b.label));
}

export function filterNavItems<T extends { label: string; short: string; to: string }>(
  items: T[],
  query: string,
): T[] {
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  const q = norm(query.trim());
  if (!q) return items;
  return items.filter((i) => norm(`${i.label} ${i.short} ${i.to}`).includes(q));
}

/**
 * Titre de page sur une seule ligne : la police se réduit (32 px → 14 px minimum)
 * tant que le texte déborde, l'espacement avec les éléments voisins reste inchangé.
 */
function FitTitle({ text, max = 32, min = 14 }: { text: string; max?: number; min?: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fit = () => {
      let size = max;
      el.style.fontSize = `${size}px`;
      while (size > min && el.scrollWidth > el.clientWidth) {
        size -= 1;
        el.style.fontSize = `${size}px`;
      }
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, [text, max, min]);
  return (
    <span
      ref={ref}
      style={{ fontSize: max }}
      className="min-w-0 flex-1 truncate px-2 text-center font-serif font-normal leading-tight text-muted-foreground"
    >
      {text}
    </span>
  );
}

/**
 * Tirer vers le bas en haut de page : recharge les données affichées (appli mobile).
 * Seuil de 70 px ; pas de rechargement complet de la page.
 */
function usePullToRefresh(enabled: boolean) {
  const queryClient = useQueryClient();
  const [pulling, setPulling] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    let startY: number | null = null;
    let dy = 0;
    const onStart = (e: TouchEvent) => {
      if (window.scrollY > 0 || refreshing) return;
      startY = e.touches[0].clientY;
      dy = 0;
    };
    const onMove = (e: TouchEvent) => {
      if (startY === null) return;
      dy = e.touches[0].clientY - startY;
      if (dy > 0 && window.scrollY === 0) {
        setPulling(Math.min(dy, 120));
      }
    };
    const onEnd = () => {
      if (startY === null) return;
      startY = null;
      if (dy >= 70) {
        setRefreshing(true);
        setPulling(0);
        void queryClient.invalidateQueries().finally(() => setRefreshing(false));
      } else {
        setPulling(0);
      }
    };
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd, { passive: true });
    return () => {
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, [enabled, queryClient, refreshing]);

  return { pulling, refreshing };
}

/**
 * Numéro de version affiché sous le logo : celui de l'APK installée (plugin App),
 * sinon celui publié dans mobile-version.json (PWA / navigateur).
 */
function useAppVersion(): string {
  const [version, setVersion] = useState("");
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const info = await nativePlugin<{ getInfo?: () => Promise<{ version?: string }> }>(
          "App",
        )?.getInfo?.();
        if (info?.version) {
          if (!cancelled) setVersion(info.version);
          return;
        }
      } catch {
        /* pas de plugin natif : on passe au fichier publié */
      }
      try {
        const res = await fetch("/mobile-version.json", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { versionName?: string };
        if (!cancelled && data.versionName) setVersion(data.versionName);
      } catch {
        /* version indisponible : rien d'affiché */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return version;
}

/** Pages Pilot Pro affichant l'onglet de période (date + « à date » / « exercice »). */
const PERIOD_TAB_EXACT = new Set<string>([
  "/pilot/dashboard",
  "/pilot/ca",
  "/pilot/pilotage",
  "/pilot/ceev",
  "/pilot/ceev-live",
  "/pilot/charges",
  "/pilot/temps",
  "/pilot/stock",
  "/pilot/empreinte",
  "/pilot/assistant-ap",
  "/pilot/ceev-contrats",
  "/statistiques",
  "/interventions",
  "/fiches",
  "/clients",
  "/admin",
  "/sst",
]);
const PERIOD_TAB_PREFIXES = ["/pilot/ceev-contrats/", "/pilot/focus/"];

/** Pages Pilot Pro où « Toutes les années » (cumul depuis la création) a un sens. */
const ALL_YEARS_PAGES = new Set<string>([
  "/pilot/ca",
  "/pilot/pilotage",
  "/pilot/charges",
  "/pilot/temps",
  "/pilot/ceev",
]);

export function AppShell({ children, title }: { children: ReactNode; title?: string }) {
  const appVersion = useAppVersion();
  const { pulling, refreshing } = usePullToRefresh(true);
  const navigate = useNavigate();
  const { user } = useAuth();
  const { isAdmin } = useIsAdmin();
  const { canEdit, canView, role } = useRole();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const vueOnglet = useRouterState({
    select: (s) => String((s.location.search as Record<string, unknown>).vue ?? ""),
  });
  const { appearance, setAppearance } = useAppearance();
  // Sélecteurs « Périmètre » (à date / exercice complet) et « Exercice » : affichés sur
  // toutes les pages qui se réfèrent à une date, un mois ou une année. Le calendrier SST
  // garde son propre libellé de mois.
  // Pages qui affichent déjà leur propre contrôle de période ou d'année : pas de doublon.
  const PERIOD_SELECTOR_OWN_PAGES = new Set<string>([
    "/pilot/ceev-live",
    "/fiches",
    "/interventions",
  ]);
  // Les objectifs sont annuels : « Toutes les années » n'est jamais proposé sur leur onglet.
  const allowAllYears = ALL_YEARS_PAGES.has(pathname) && vueOnglet !== "objectifs";
  const showPilotPeriod =
    !PERIOD_SELECTOR_OWN_PAGES.has(pathname) &&
    (PERIOD_TAB_EXACT.has(pathname) || PERIOD_TAB_PREFIXES.some((p) => pathname.startsWith(p)));

  const [collapsed, setCollapsed] = useState<boolean>(appearance.sidebarCollapsed);

  useEffect(() => {
    setCollapsed(appearance.sidebarCollapsed);
  }, [appearance.sidebarCollapsed]);

  const toggleCollapsed = () => {
    const next = !collapsed;
    setCollapsed(next);
    setAppearance({ sidebarCollapsed: next });
  };

  const [paletteOpen, setPaletteOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() === "k" && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        e.stopPropagation();
        setPaletteOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  async function signOut() {
    clearOfflineIdentity();
    try {
      await supabase.auth.signOut();
    } catch {
      // Hors connexion, la déconnexion locale suffit.
    }
    navigate({ to: "/auth", replace: true });
  }

  const isActive = (to: string, exact: boolean) => {
    if (exact) return pathname === to;
    if (to === "/clients") {
      // /clients/premium is a distinct menu entry: it must not also activate
      // the parent "Fiches client" item.
      return (
        pathname === "/clients" ||
        (pathname.startsWith("/clients/") && !pathname.startsWith("/clients/premium"))
      );
    }
    return pathname.startsWith(to);
  };

  const groups: NavGroup[] = [
    {
      label: "Entreprise",
      items: [
        {
          to: "/pilot/dashboard",
          label: "Dashboard",
          short: "Dashboard",
          icon: LayoutDashboard,
          exact: true,
          primary: true,
        },
        ...(canView
          ? [
              {
                to: "/pilot/ca",
                label: "Chiffre d'affaires",
                short: "CA",
                icon: Euro,
                exact: false,
                primary: true,
              },
            ]
          : []),
        {
          to: "/pilot/site-web",
          label: "Site web",
          short: "Site web",
          icon: Globe2,
          exact: false,
          primary: false,
        },
        ...(isAdmin
          ? [
              {
                to: "/pilot/stock",
                label: "Stock",
                short: "Stock",
                icon: PackageSearch,
                exact: false,
                primary: false,
              },
            ]
          : []),
        {
          to: "/parc-materiel",
          label: "Parc matériel",
          short: "Parc",
          icon: Wrench,
          exact: false,
          primary: false,
        },
      ],
    },
    {
      label: "Financier",
      items: canView
        ? [
            {
              to: "/pilot/pilotage",
              label: "Pilotage",
              short: "Pilotage",
              icon: FileBarChart,
              exact: false,
              primary: false,
            },
            {
              to: "/pilot/temps",
              label: "Temps & rentabilité",
              short: "Temps",
              icon: Clock,
              exact: false,
              primary: false,
            },
            {
              to: "/pilot/ceev",
              label: "CEEV",
              short: "CEEV",
              icon: FileBarChart,
              exact: false,
              primary: false,
            },
            {
              to: "/pilot/charges",
              label: "Charges",
              short: "Charges",
              icon: Receipt,
              exact: false,
              primary: false,
            },
          ]
        : [],
      emptyLabel: undefined,
    },
    {
      label: "Client",
      items: [
        {
          to: "/clients",
          label: "Fiches client",
          short: "Clients",
          icon: Users,
          exact: true,
          primary: true,
        },
        {
          to: "/pilot/mapping",
          label: "Mapping",
          short: "Mapping",
          icon: MapPin,
          exact: false,
          primary: false,
        },
        ...(isAdmin
          ? [
              {
                to: "/clients/premium",
                label: "Comptes Premium",
                short: "Premium",
                icon: Crown,
                exact: true,
                primary: false,
              },
            ]
          : []),
        ...(canView
          ? [
              {
                to: "/pilot/rentabilite",
                label: "Rentabilité clients",
                short: "Rentab.",
                icon: LineChart,
                exact: false,
                primary: false,
              },
            ]
          : []),
      ],
    },
    {
      label: "Activité",
      items: [
        ...(canView ? [] : []),
        {
          to: "/interventions",
          label: "CR Chantier",
          short: "CR",
          icon: FileText,
          exact: false,
          primary: false,
        },
        {
          to: "/pilot/assistant-ap",
          label: "Assistant AP",
          short: "AP",
          icon: Truck,
          exact: false,
          primary: false,
        },
        ...(isAdmin || role === "prestataire"
          ? [
              {
                to: "/pilot/empreinte",
                label: "Empreinte",
                short: "Empreinte",
                icon: Leaf,
                exact: false,
                primary: false,
              },
            ]
          : []),
        ...(isAdmin
          ? [
              {
                to: "/pilot/predevis",
                label: "Pré-devis",
                short: "PD",
                icon: Calculator,
                exact: false,
                primary: false,
              },
            ]
          : []),
        ...(canView
          ? [
              {
                to: "/sst",
                label: "SST",
                short: "SST",
                icon: HardHat,
                exact: false,
                primary: false,
              },
            ]
          : []),
        {
          to: "/pilot/calendrier",
          label: "Calendrier SST",
          short: "SST",
          icon: CalendarDays,
          exact: false,
          primary: true,
        },
      ],
    },
    {
      label: "E-Jumpy",
      items: [
        {
          to: "/ejumpy-autonomie",
          label: "Autonomie",
          short: "Autonomie",
          icon: BatteryCharging,
          exact: false,
          primary: false,
        },
        {
          to: "/ejumpy-transport",
          label: "Transport",
          short: "Transport",
          icon: BatteryCharging,
          exact: false,
          primary: false,
        },
        {
          to: "/ejumpy-trajectoire",
          label: "Trajectoire",
          short: "Trajectoire",
          icon: BatteryCharging,
          exact: false,
          primary: false,
        },
        {
          to: "/ejumpy-maintenance",
          label: "Maintenance",
          short: "Maintenance",
          icon: BatteryCharging,
          exact: false,
          primary: false,
        },
      ],
    },
    {
      label: "Configuration",
      items: [
        ...(canView
          ? [
              {
                to: "/pilot/donnees",
                label: "Centre de données",
                short: "Données",
                icon: Database,
                exact: false,
                primary: false,
              },
            ]
          : []),
        {
          to: "/settings",
          label: "Paramètres",
          short: "Réglages",
          icon: Settings,
          exact: false,
          primary: false,
        },
        ...(isAdmin
          ? [
              {
                to: "/emails",
                label: "Gestion et suivi des e-mails clients",
                short: "E-mails",
                icon: FileText,
                exact: false,
                primary: false,
              },
            ]
          : []),
        {
          to: "/personnalisation",
          label: "Personnalisation",
          short: "Apparence",
          icon: Palette,
          exact: false,
          primary: false,
        },
        ...(isAdmin
          ? [
              {
                to: "/backend",
                label: "Administration",
                short: "Admin",
                icon: Database,
                exact: false,
                primary: false,
              },
            ]
          : []),
      ],
    },
  ];

  const visibleGroups = orderGroupsForRole(groups, role)
    .filter((g) => !appearance.hiddenGroups.includes(g.label))
    .map((g) =>
      role === "prestataire"
        ? { ...g, items: g.items.filter((i) => isPrestatairePathAllowed(i.to)) }
        : g,
    )
    .filter((g) => g.items.length > 0 || g.emptyLabel);
  const navItems = visibleGroups.flatMap((g) => g.items);
  const groupsMenu = (
    <>
      {visibleGroups.map((group) => (
        <div key={group.label} className="space-y-2">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
            {group.label}
          </p>
          <div className="grid grid-cols-2 gap-2">
            {group.items.map((item) => (
              <SheetClose asChild key={item.to}>
                <Link
                  to={item.to}
                  className={`flex items-center gap-3 rounded-xl border border-border p-3 text-sm font-medium ${
                    isActive(item.to, item.exact) ? "bg-primary/10 text-primary" : "text-foreground"
                  }`}
                >
                  <item.icon className="h-5 w-5 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </Link>
              </SheetClose>
            ))}
          </div>
        </div>
      ))}
    </>
  );
  const activeGroup = visibleGroups.find((g) =>
    g.items.some((i) => isActive(i.to, i.exact)),
  )?.label;
  const activeNavItem = navItems.find((i) => isActive(i.to, i.exact));
  // Les pages Pilot passent « Pilot Pro » comme titre : doublon avec la marque, on affiche la rubrique.
  const headerTitle =
    title && title.replace(/\s/g, "").toLowerCase() === "pilotpro"
      ? (activeNavItem?.label ?? "")
      : (title ?? "");
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() => navGroupState);

  useEffect(() => {
    if (!activeGroup) return;
    if (typeof navGroupState[activeGroup] === "boolean") return;
    navGroupState = { ...navGroupState, [activeGroup]: true };
    setOpenGroups(navGroupState);
  }, [activeGroup]);

  const defaultOpenGroup = role === "prestataire" ? "Activité" : appearance.defaultOpenGroup;
  useEffect(() => {
    if (!defaultOpenGroup) return;
    if (typeof navGroupState[defaultOpenGroup] === "boolean") return;
    navGroupState = { ...navGroupState, [defaultOpenGroup]: true };
    setOpenGroups(navGroupState);
  }, [defaultOpenGroup]);

  const isGroupOpen = (label: string) => openGroups[label] ?? false;
  const toggleGroup = (label: string) => {
    navGroupState = {
      ...navGroupState,
      [label]: !(navGroupState[label] ?? false),
    };
    setOpenGroups(navGroupState);
  };

  const expandedSidebarClass = {
    narrow: "w-52",
    standard: "w-60",
    wide: "w-72",
  }[appearance.sidebarWidth];
  const expandedContentClass = {
    narrow: "md:pl-52",
    standard: "md:pl-60",
    wide: "md:pl-72",
  }[appearance.sidebarWidth];

  return (
    <div data-shell="root" className="min-h-dvh bg-secondary/30">
      <TooltipProvider delayDuration={150}>
        <aside
          data-shell="sidebar"
          className={`fixed inset-y-0 left-0 z-30 hidden flex-col border-r border-border bg-card/95 shadow-sm backdrop-blur transition-[width] duration-200 md:flex ${
            collapsed ? "w-16" : expandedSidebarClass
          }`}
        >
          <div
            className={`flex items-center gap-2 py-5 ${collapsed ? "flex-col px-2" : "justify-between px-4"}`}
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <img
                src={logo}
                alt="De la graine au jardin"
                className="h-10 w-10 shrink-0 object-contain"
              />
              {!collapsed && (
                <div className="min-w-0 leading-tight">
                  <p className="font-serif text-base font-semibold leading-tight text-primary">
                    {APP_NAME}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    Version {APP_VERSION}
                  </p>
                  <p className="truncate text-[11px] text-muted-foreground">
                    <DevTimeCounter />
                  </p>
                </div>
              )}
            </div>
            {!collapsed && <NotificationBell />}
          </div>
          <div className={collapsed ? "px-2 pb-2" : "px-3 pb-2"}>
            <GlobalSearch collapsed={collapsed} />
          </div>
          <nav
            data-shell="nav"
            className={`flex-1 space-y-4 overflow-y-auto pb-3 ${collapsed ? "px-2" : "px-3"}`}
          >
            {visibleGroups.map((group) => (
              <div key={group.label} data-nav-group={group.label} className="space-y-1">
                {collapsed ? (
                  <div className="mx-2 my-1 border-t border-border/60" />
                ) : (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.label)}
                    data-shell="nav-group-title"
                    className="flex w-full items-center justify-between rounded-md px-3 py-1.5 text-[11px] font-semibold uppercase text-muted-foreground/70 transition-colors hover:text-foreground"
                  >
                    <span>{group.label}</span>
                    <ChevronDown
                      className={`h-4 w-4 transition-transform ${isGroupOpen(group.label) ? "" : "-rotate-90"}`}
                    />
                  </button>
                )}
                {(collapsed || isGroupOpen(group.label)) && (
                  <div className="space-y-1">
                    {group.items.map((item) =>
                      collapsed ? (
                        <Tooltip key={item.to}>
                          <TooltipTrigger asChild>
                            <Link
                              to={item.to}
                              className={`flex items-center justify-center rounded-lg p-2.5 transition-colors ${
                                isActive(item.to, item.exact)
                                  ? "bg-primary/10 text-primary"
                                  : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                              }`}
                            >
                              <item.icon className="nav-link-icon h-5 w-5" />
                            </Link>
                          </TooltipTrigger>
                          <TooltipContent side="right">{item.label}</TooltipContent>
                        </Tooltip>
                      ) : (
                        <Link
                          key={item.to}
                          to={item.to}
                          data-active={isActive(item.to, item.exact) ? "true" : undefined}
                          className={`flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                            isActive(item.to, item.exact)
                              ? "bg-primary/10 text-primary"
                              : "text-muted-foreground hover:bg-accent/40 hover:text-foreground"
                          }`}
                        >
                          <item.icon className="nav-link-icon h-5 w-5" />
                          <span className="nav-text">{item.label}</span>
                        </Link>
                      ),
                    )}
                    {!collapsed && group.items.length === 0 && group.emptyLabel && (
                      <p className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-muted-foreground/60">
                        {group.emptyLabel}
                      </p>
                    )}
                  </div>
                )}
              </div>
            ))}
          </nav>
          <div className="border-t border-border p-3">
            <button
              onClick={toggleCollapsed}
              className={`mb-2 flex w-full items-center gap-2 rounded-lg px-2 py-2 text-sm text-muted-foreground transition-colors hover:bg-accent/40 hover:text-foreground ${
                collapsed ? "justify-center" : ""
              }`}
              title={collapsed ? "Déplier le menu" : "Replier le menu"}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-5 w-5" />
              ) : (
                <PanelLeftClose className="h-5 w-5" />
              )}
              {!collapsed && <span>Replier</span>}
            </button>
            {!collapsed ? (
              <div className="flex items-center justify-between gap-2 px-1">
                <span className="truncate text-xs text-muted-foreground">{user?.email}</span>
                <button
                  onClick={() => setOfflineSimulation(!isOfflineSimulationOn())}
                  className="shrink-0 text-muted-foreground hover:text-primary"
                  title={
                    isOfflineSimulationOn()
                      ? "Revenir en ligne (test)"
                      : "Tester le mode hors ligne"
                  }
                  aria-label={
                    isOfflineSimulationOn() ? "Revenir en ligne" : "Tester le mode hors ligne"
                  }
                >
                  {isOfflineSimulationOn() ? (
                    <Wifi className="h-4 w-4" />
                  ) : (
                    <WifiOff className="h-4 w-4" />
                  )}
                </button>
                <button
                  onClick={signOut}
                  className="shrink-0 text-muted-foreground hover:text-destructive"
                  title="Déconnexion"
                >
                  <LogOut className="h-4 w-4" />
                </button>
              </div>
            ) : (
              <button
                onClick={signOut}
                className="flex w-full justify-center rounded-lg p-2 text-muted-foreground hover:text-destructive"
                title="Déconnexion"
              >
                <LogOut className="h-5 w-5" />
              </button>
            )}
          </div>
        </aside>
      </TooltipProvider>

      <div
        data-shell="content"
        className={`transition-[padding] duration-200 ${collapsed ? "md:pl-16" : expandedContentClass}`}
      >
        <header className="sticky top-0 z-20 flex items-center gap-2 border-b border-border bg-card/90 px-4 pb-2 pt-[max(env(safe-area-inset-top),0.875rem)] backdrop-blur md:hidden">
          <Sheet>
            <div className="-ml-1 flex h-[76px] shrink-0 flex-col items-center justify-between">
              <SheetTrigger asChild>
                <button
                  className="grid h-16 w-16 place-items-center rounded-lg text-foreground active:bg-accent/40"
                  aria-label="Ouvrir le menu des modules"
                  title="Menu des modules"
                >
                  <Menu className="h-14 w-14" />
                </button>
              </SheetTrigger>
              <p className="text-[11px] leading-none text-muted-foreground">
                <DevTimeCounter />
              </p>
            </div>
            <SheetContent
              side="left"
              className="flex h-dvh w-[88vw] max-w-sm flex-col overflow-hidden bg-card p-0 pt-[calc(env(safe-area-inset-top)+1rem)] opacity-100 text-foreground"
            >
              <SheetHeader className="shrink-0 px-6 text-left">
                <SheetTitle className="font-serif">Modules</SheetTitle>
              </SheetHeader>
              {/* Zone défilante séparée : tous les modules restent atteignables, y compris en bas (barre de gestes). */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-6 pb-[calc(env(safe-area-inset-bottom)+6rem)]">
                <div className="mt-3 space-y-4">
                  <div className="space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground/70">
                      Actions rapides
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <SheetClose asChild>
                        <Link
                          to="/interventions/new"
                          className="flex items-center gap-3 rounded-xl bg-primary p-3 text-sm font-medium text-primary-foreground"
                        >
                          <Plus className="h-5 w-5 shrink-0" />
                          <span className="truncate">Nouvelle intervention</span>
                        </Link>
                      </SheetClose>
                      <SheetClose asChild>
                        <Link
                          to="/fiches/new"
                          className="flex items-center gap-3 rounded-xl bg-primary p-3 text-sm font-medium text-primary-foreground"
                        >
                          <Plus className="h-5 w-5 shrink-0" />
                          <span className="truncate">Nouveau compte-rendu</span>
                        </Link>
                      </SheetClose>
                    </div>
                  </div>
                  {groupsMenu}
                </div>
              </div>
            </SheetContent>
          </Sheet>
          <FitTitle text={headerTitle} />
          <div className="flex h-[76px] shrink-0 flex-col items-end justify-between">
            <div className="flex items-center gap-2">
              <div className="flex flex-col items-end gap-0.5 text-[11px] leading-none">
                <span className="font-serif font-semibold text-primary">PilotPro</span>
                <span data-shell="app-version" className="text-muted-foreground">
                  {appVersion ? `v${appVersion}` : ""}
                </span>
              </div>
              <img
                src="/pilotpro-splash.svg"
                alt="PilotPro"
                className="h-12 w-12 shrink-0 object-contain"
              />
            </div>
            <div className="flex items-center gap-3">
              <GlobalSearch collapsed />
              <NotificationBell />
              <button onClick={signOut} className="text-muted-foreground" title="Déconnexion">
                <LogOut className="h-5 w-5" />
              </button>
            </div>
          </div>
        </header>

        {showPilotPeriod && (
          <div className="flex items-center gap-2 border-b border-border bg-card px-4 py-2 md:hidden">
            <PilotPeriodSwitcher compact />
            <PilotYearSwitcher compact allowAll={allowAllYears} />
          </div>
        )}

        {title && (
          <div
            data-shell="page-header"
            className="hidden px-6 pt-6 md:flex md:items-start md:justify-between md:gap-4"
          >
            <div className="min-w-0">
              {activeGroup && activeNavItem ? (
                <nav aria-label="Fil d'Ariane" className="mb-1 text-xs text-muted-foreground">
                  {activeGroup} <span aria-hidden>›</span> {activeNavItem.label}
                </nav>
              ) : null}
              <h1 className="font-serif text-2xl font-semibold">{title}</h1>
            </div>
            {showPilotPeriod && (
              <div className="flex items-center gap-2">
                <PilotPeriodSwitcher />
                <PilotYearSwitcher allowAll={allowAllYears} />
              </div>
            )}
          </div>
        )}

        {(pulling > 0 || refreshing) && (
          <div
            data-shell="pull-refresh"
            className="pointer-events-none fixed left-0 right-0 top-[calc(env(safe-area-inset-top)+4.5rem)] z-30 flex justify-center md:hidden"
            style={{ transform: `translateY(${refreshing ? 0 : pulling / 2}px)` }}
          >
            <span className="rounded-full bg-card px-3 py-1 text-xs text-muted-foreground shadow">
              {refreshing
                ? "Actualisation…"
                : pulling >= 70
                  ? "Relâcher pour actualiser"
                  : "Tirer pour actualiser"}
            </span>
          </div>
        )}

        <NativeAppLayer />
        <MobileUpdatePrompt />
        <MobileQuickBar />

        <main
          data-shell="main"
          className="px-4 pb-[calc(env(safe-area-inset-bottom)+6rem)] pt-4 md:px-6 md:pb-10"
        >
          {children}
        </main>
      </div>

      <NavCommandPalette
        items={navItems}
        open={paletteOpen}
        onOpenChange={setPaletteOpen}
        onNavigate={(to) => navigate({ to } as never)}
      />
      <InstallPrompt />
    </div>
  );
}

export function NavCommandPalette({
  items,
  open,
  onOpenChange,
  onNavigate,
}: {
  items: { to: string; label: string; short: string }[];
  open: boolean;
  onOpenChange: (o: boolean) => void;
  onNavigate: (to: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = filterNavItems(items, query);

  useEffect(() => {
    setIndex(0);
  }, [query]);
  useEffect(() => {
    if (!open) setQuery("");
  }, [open]);

  if (!open) return null;

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Escape") {
      e.preventDefault();
      onOpenChange(false);
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setIndex((i) => (results.length ? (i + 1) % results.length : 0));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setIndex((i) => (results.length ? (i - 1 + results.length) % results.length : 0));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const target = results[index];
      if (target) {
        onOpenChange(false);
        onNavigate(target.to);
      }
    }
  };

  return (
    <div
      data-nav-palette="root"
      role="dialog"
      aria-label="Palette de commande"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/40 p-4 pt-24"
      onClick={() => onOpenChange(false)}
      onKeyDown={onKeyDown}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-xl border border-border bg-card shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <input
          autoFocus
          type="text"
          aria-label="Rechercher un écran"
          placeholder="Aller à…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          className="w-full border-b border-border bg-transparent px-4 py-3 text-sm outline-none"
        />
        <ul role="listbox" className="max-h-80 overflow-y-auto py-1">
          {results.length === 0 && (
            <li className="px-4 py-3 text-sm text-muted-foreground">Aucun écran.</li>
          )}
          {results.map((item, i) => (
            <li key={item.to}>
              <button
                type="button"
                role="option"
                aria-selected={i === index}
                data-nav-palette-item={item.to}
                onMouseEnter={() => setIndex(i)}
                onClick={() => {
                  onOpenChange(false);
                  onNavigate(item.to);
                }}
                className={`flex w-full items-center justify-between px-4 py-2 text-left text-sm ${
                  i === index ? "bg-accent/50 text-foreground" : "text-muted-foreground"
                }`}
              >
                <span className="truncate">{item.label}</span>
                <span className="ml-3 shrink-0 text-xs text-muted-foreground/70">{item.to}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function PilotYearSwitcher({
  compact = false,
  allowAll = false,
}: {
  compact?: boolean;
  allowAll?: boolean;
}) {
  const { year, setYear, all, setAll } = usePilotYearScope();
  const now = new Date().getFullYear();
  const years = Array.from({ length: now - 2019 + 1 }, (_, i) => now + 1 - i);
  const value = allowAll && all ? "all" : String(year);
  const width = allowAll
    ? compact
      ? "h-8 w-[150px] text-xs"
      : "h-9 w-[178px]"
    : compact
      ? "h-8 w-[76px] text-xs"
      : "h-9 w-[104px]";
  return (
    <Select
      value={value}
      onValueChange={(v) => {
        if (v === "all") {
          setAll(true);
          return;
        }
        setAll(false);
        setYear(Number(v));
      }}
    >
      <SelectTrigger className={width} title="Exercice affiché dans tout Pilot Pro">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {allowAll && <SelectItem value="all">Toutes les années</SelectItem>}
        {years.map((y) => (
          <SelectItem key={y} value={String(y)}>
            {y}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PilotPeriodSwitcher({ compact = false }: { compact?: boolean }) {
  const { period, setPeriod } = usePilotPeriod();
  return (
    <Select value={period} onValueChange={(v) => setPeriod(v as PeriodMode)}>
      <SelectTrigger
        className={compact ? "h-8 w-[104px] text-xs" : "h-9 w-[164px]"}
        title="Périmètre de lecture : arrêté à aujourd'hui ou exercice complet"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="a_date">{PERIOD_LABELS.a_date}</SelectItem>
        <SelectItem value="exercice_complet">{PERIOD_LABELS.exercice_complet}</SelectItem>
      </SelectContent>
    </Select>
  );
}
