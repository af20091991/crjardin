import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { setWeekStartDay } from "@/lib/date-utils";
import { supabase } from "@/integrations/supabase/client";
import { loadUiPreferenceRemote, saveUiPreferenceRemote } from "@/lib/ui-preference-sync";
import { useAuth } from "@/hooks/use-auth";
import { useRole } from "@/hooks/use-role";

export type ThemeMode = "light" | "dark" | "auto";
export type Density = "comfortable" | "compact";
/** Couche d'apparence réversible : "classic" = existant, "modern" = alternative épurée. */
export type Skin = "classic" | "modern";
/**
 * Jeu de tokens visuels : "legacy" = existant, "next" = nouvelle interface
 * (accent vert mousse, sérif Newsreader sur les valeurs, respiration accrue).
 * Bascule uniquement via data-theme sur <html> : aucune page n'a de logique dédiée.
 */
export type UiTheme = "legacy" | "next";

/**
 * Catalogue fermé de 25 familles chargées par src/routes/__root.tsx
 * (1 à 2 graisses chacune) + "auto" (rendu du thème actif) et "system".
 * Aucune police hors de cette liste ne doit être proposée ni importée.
 */
export type FontChoice =
  | "auto"
  | "system"
  // Sans-serif
  | "jakarta"
  | "inter"
  | "worksans"
  | "manrope"
  | "outfit"
  | "sora"
  | "spacegrotesk"
  | "dmsans"
  | "poppins"
  | "nunito"
  | "quicksand"
  | "roboto"
  | "opensans"
  | "lato"
  | "montserrat"
  | "raleway"
  | "rubik"
  | "figtree"
  | "karla"
  // Serif
  | "newsreader"
  | "fraunces"
  | "lora"
  | "sourceserif"
  | "playfair"
  | "cormorant"
  | "baskerville"
  | "spectral"
  | "ptserif"
  | "robotoslab"
  | "merriweather"
  | "bitter"
  // Display
  | "syne"
  | "oswald"
  | "bebas"
  // Monospace
  | "jetbrains"
  | "ibmplexmono"
  | "spacemono";

const SANS_FALLBACK = "ui-sans-serif, system-ui, sans-serif";
const SERIF_FALLBACK = '"Iowan Old Style", Georgia, serif';
const MONO_FALLBACK = "ui-monospace, SFMono-Regular, Menlo, monospace";

export const FONT_STACKS: Record<Exclude<FontChoice, "auto">, string> = {
  system: SANS_FALLBACK,
  jakarta: `"Plus Jakarta Sans", ${SANS_FALLBACK}`,
  inter: `"Inter", ${SANS_FALLBACK}`,
  worksans: `"Work Sans", ${SANS_FALLBACK}`,
  manrope: `"Manrope", ${SANS_FALLBACK}`,
  outfit: `"Outfit", ${SANS_FALLBACK}`,
  sora: `"Sora", ${SANS_FALLBACK}`,
  spacegrotesk: `"Space Grotesk", ${SANS_FALLBACK}`,
  dmsans: `"DM Sans", ${SANS_FALLBACK}`,
  poppins: `"Poppins", ${SANS_FALLBACK}`,
  nunito: `"Nunito", ${SANS_FALLBACK}`,
  quicksand: `"Quicksand", ${SANS_FALLBACK}`,
  roboto: `"Roboto", ${SANS_FALLBACK}`,
  opensans: `"Open Sans", ${SANS_FALLBACK}`,
  lato: `"Lato", ${SANS_FALLBACK}`,
  montserrat: `"Montserrat", ${SANS_FALLBACK}`,
  raleway: `"Raleway", ${SANS_FALLBACK}`,
  rubik: `"Rubik", ${SANS_FALLBACK}`,
  figtree: `"Figtree", ${SANS_FALLBACK}`,
  karla: `"Karla", ${SANS_FALLBACK}`,
  newsreader: `"Newsreader", ${SERIF_FALLBACK}`,
  fraunces: `"Fraunces", ${SERIF_FALLBACK}`,
  lora: `"Lora", ${SERIF_FALLBACK}`,
  sourceserif: `"Source Serif 4", ${SERIF_FALLBACK}`,
  playfair: `"Playfair Display", ${SERIF_FALLBACK}`,
  cormorant: `"Cormorant Garamond", ${SERIF_FALLBACK}`,
  baskerville: `"Libre Baskerville", ${SERIF_FALLBACK}`,
  spectral: `"Spectral", ${SERIF_FALLBACK}`,
  ptserif: `"PT Serif", ${SERIF_FALLBACK}`,
  robotoslab: `"Roboto Slab", ${SERIF_FALLBACK}`,
  merriweather: `"Merriweather", ${SERIF_FALLBACK}`,
  bitter: `"Bitter", ${SERIF_FALLBACK}`,
  syne: `"Syne", ${SANS_FALLBACK}`,
  oswald: `"Oswald", ${SANS_FALLBACK}`,
  bebas: `"Bebas Neue", ${SANS_FALLBACK}`,
  jetbrains: `"JetBrains Mono", ${MONO_FALLBACK}`,
  ibmplexmono: `"IBM Plex Mono", ${MONO_FALLBACK}`,
  spacemono: `"Space Mono", ${MONO_FALLBACK}`,
};

export const FONT_GROUPS: { label: string; options: { value: FontChoice; label: string }[] }[] = [
  {
    label: "Par défaut",
    options: [
      { value: "auto", label: "Par défaut du thème" },
      { value: "system", label: "Système" },
    ],
  },
  {
    label: "Sans-serif",
    options: [
      { value: "jakarta", label: "Plus Jakarta Sans" },
      { value: "inter", label: "Inter" },
      { value: "worksans", label: "Work Sans" },
      { value: "manrope", label: "Manrope" },
      { value: "outfit", label: "Outfit" },
      { value: "sora", label: "Sora" },
      { value: "spacegrotesk", label: "Space Grotesk" },
      { value: "dmsans", label: "DM Sans" },
      { value: "poppins", label: "Poppins" },
      { value: "nunito", label: "Nunito" },
      { value: "quicksand", label: "Quicksand" },
      { value: "roboto", label: "Roboto" },
      { value: "opensans", label: "Open Sans" },
      { value: "lato", label: "Lato" },
      { value: "montserrat", label: "Montserrat" },
      { value: "raleway", label: "Raleway" },
      { value: "rubik", label: "Rubik" },
      { value: "figtree", label: "Figtree" },
      { value: "karla", label: "Karla" },
    ],
  },
  {
    label: "Serif",
    options: [
      { value: "newsreader", label: "Newsreader" },
      { value: "fraunces", label: "Fraunces" },
      { value: "lora", label: "Lora" },
      { value: "sourceserif", label: "Source Serif 4" },
      { value: "playfair", label: "Playfair Display" },
      { value: "cormorant", label: "Cormorant Garamond" },
      { value: "baskerville", label: "Libre Baskerville" },
      { value: "spectral", label: "Spectral" },
      { value: "ptserif", label: "PT Serif" },
      { value: "robotoslab", label: "Roboto Slab" },
      { value: "merriweather", label: "Merriweather" },
      { value: "bitter", label: "Bitter" },
    ],
  },
  {
    label: "Display",
    options: [
      { value: "syne", label: "Syne" },
      { value: "oswald", label: "Oswald" },
      { value: "bebas", label: "Bebas Neue" },
    ],
  },
  {
    label: "Monospace",
    options: [
      { value: "jetbrains", label: "JetBrains Mono" },
      { value: "ibmplexmono", label: "IBM Plex Mono" },
      { value: "spacemono", label: "Space Mono" },
    ],
  },
];

/** Liste plate (compatibilité) : identique à l'ancien FONT_OPTIONS, catalogue étendu. */
export const FONT_OPTIONS: { value: FontChoice; label: string }[] = FONT_GROUPS.flatMap(
  (g) => g.options,
);

/* ---------- 15 réglages visuels supplémentaires (valeurs par défaut = rendu actuel) ---------- */

export type BorderWidth = "thin" | "normal" | "strong";
export type TextScale = "small" | "normal" | "large";
export type TableDensity = "auto" | "comfortable" | "compact";
/** Densité des listes en cartes (clients, etc.), indépendante des tableaux. */
export type ListDensity = "auto" | "comfortable" | "compact";
export type ContentWidth = "comfortable" | "full";
export type NavIndicator = "auto" | "dot" | "bar";
export type AccentSaturation = "normal" | "soft" | "vivid";
export type DarkTint = "colored" | "neutral";
export type WeekStart = "auto" | "monday" | "sunday";
export type SurfaceTone = "white" | "soft";
export type CardElevation = "flat" | "soft" | "raised";
export type SidebarWidth = "narrow" | "standard" | "wide";
export type NavSpacing = "compact" | "comfortable";
export type ActiveIndicator = "subtle" | "strong";

/* ---------- Lecture des cartes (présentation seule) ---------- */
export type CardReading = "synthetic" | "standard" | "detailed";
export type CardStyle =
  | "auto"
  | "minimal"
  | "epure"
  | "pilotage"
  | "editorial"
  | "contour"
  | "accent";
export type VisualProfile = "classique" | "pilotage" | "epure";
export type ValueAlign = "auto" | "left" | "right";
export type LabelLevel = "full" | "short";
export type EuroFormat = "normal" | "compact";
export type HoursFormat = "decimal" | "integer";
export type PercentFormat = "decimal" | "integer";

export const CARD_STYLES: { value: Exclude<CardStyle, "auto">; label: string; hint: string }[] = [
  { value: "minimal", label: "Minimal", hint: "Très peu de bordures, valeur dominante." },
  { value: "epure", label: "Épuré", hint: "Respiration importante, fond discret." },
  { value: "pilotage", label: "Pilotage", hint: "Valeur dominante, voyant et comparaison nets." },
  {
    value: "editorial",
    label: "Éditorial",
    hint: "Hiérarchie typographique forte, espaces généreux.",
  },
  {
    value: "contour",
    label: "Contour",
    hint: "Carte définie par une bordure fine, intérieur sobre.",
  },
  { value: "accent", label: "Accent", hint: "Filet d'accent discret sur le côté." },
];

/** Style effectif : « Éditorial » est le style privilégié de la nouvelle apparence. */
export function effectiveCardStyle(a: Appearance): Exclude<CardStyle, "auto"> | null {
  if (a.cardStyle !== "auto") return a.cardStyle;
  return a.ui === "next" ? "editorial" : null;
}

/** Alignement effectif : à droite par défaut dans la nouvelle apparence. */
export function effectiveValueAlign(a: Appearance): "left" | "right" {
  if (a.valueAlign !== "auto") return a.valueAlign;
  return a.ui === "next" ? "right" : "left";
}

export type Appearance = {
  theme: ThemeMode;
  skin: Skin;
  ui: UiTheme;
  primary: string;
  accent: string;
  density: Density;
  radius: number; // rem
  /** Groupes de menu masqués (par label). */
  hiddenGroups: string[];
  /** Police des titres (h1/h2/h3). */
  fontHeading: FontChoice;
  /** Police du texte courant / interface. */
  fontBody: FontChoice;
  /** Police des valeurs numériques (KPI, montants). */
  fontNumeric: FontChoice;
  // 1 — Épaisseur des bordures
  borderWidth: BorderWidth;
  // 2 — Ombre au survol des cartes
  cardHoverShadow: boolean;
  // 3 — Rayon des boutons, indépendant des cartes ("auto" = suit les cartes)
  buttonRadius: number | "auto";
  // 4 — Contraste renforcé
  highContrast: boolean;
  // 5 — Échelle de texte globale
  textScale: TextScale;
  // 6 — Réduction des animations
  reducedMotion: boolean;
  // 7 — Densité des tableaux, indépendante de la densité générale
  tableDensity: TableDensity;
  // 7 bis — Densité des listes en cartes
  listDensity: ListDensity;
  // 8 — Largeur maximale du contenu
  contentWidth: ContentWidth;
  // 9 — Icônes décoratives
  decorativeIcons: boolean;
  // 10 — Indicateur du lien actif de la sidebar
  navIndicator: NavIndicator;
  // 11 — Saturation des couleurs d'accent
  accentSaturation: AccentSaturation;
  // 12 — Teinte du mode sombre
  darkTint: DarkTint;
  // 13 — Groupe de sidebar ouvert par défaut ("" = comportement actuel)
  defaultOpenGroup: string;
  // 14 — Sidebar repliée par défaut
  sidebarCollapsedDefault: boolean;
  // 15 — Premier jour de la semaine
  weekStart: WeekStart;
  /** Ton général des surfaces de travail. */
  surfaceTone: SurfaceTone;
  /** Élévation permanente des cartes. */
  cardElevation: CardElevation;
  /** Largeur du menu latéral déplié. */
  sidebarWidth: SidebarWidth;
  /** Espacement vertical des liens du menu. */
  navSpacing: NavSpacing;
  /** Intensité visuelle de la page active. */
  activeIndicator: ActiveIndicator;

  /* ---------- Lecture des cartes (présentation seule) ---------- */
  // Niveau de lecture des cartes
  cardReading: CardReading;
  // Comparaisons affichées sur les cartes (N-1, objectif, période, moyenne existantes)
  cardComparisons: boolean;
  // Format d'affichage des valeurs
  euroFormat: EuroFormat;
  hoursFormat: HoursFormat;
  percentFormat: PercentFormat;
  // Style des cartes ("auto" = style privilégié du thème actif)
  cardStyle: CardStyle;
  // Preset visuel global
  visualProfile: VisualProfile;
  // Mode lecture propre
  cleanReading: boolean;
  // Alignement des valeurs numériques ("auto" = droite en nouvelle apparence)
  valueAlign: ValueAlign;
  // Niveau des libellés
  labelLevel: LabelLevel;
  /** Etat réel de la barre latérale, partagé avec tous les utilisateurs. */
  sidebarCollapsed: boolean;
};

export const DEFAULT_APPEARANCE: Appearance = {
  theme: "light",
  skin: "classic",
  ui: "legacy",
  primary: "#4F8E33",
  accent: "#EE8627",
  density: "comfortable",
  radius: 0.9,
  hiddenGroups: [],
  fontHeading: "auto",
  fontBody: "auto",
  fontNumeric: "auto",
  borderWidth: "normal",
  cardHoverShadow: false,
  buttonRadius: "auto",
  highContrast: false,
  textScale: "normal",
  reducedMotion: false,
  tableDensity: "auto",
  listDensity: "auto",
  contentWidth: "comfortable",
  decorativeIcons: true,
  navIndicator: "auto",
  accentSaturation: "normal",
  darkTint: "colored",
  defaultOpenGroup: "",
  sidebarCollapsedDefault: false,
  weekStart: "auto",
  surfaceTone: "soft",
  cardElevation: "soft",
  sidebarWidth: "standard",
  navSpacing: "comfortable",
  activeIndicator: "subtle",
  cardReading: "standard",
  cardComparisons: true,
  euroFormat: "normal",
  hoursFormat: "decimal",
  percentFormat: "decimal",
  cardStyle: "auto",
  visualProfile: "classique",
  cleanReading: false,
  valueAlign: "auto",
  labelLevel: "full",
  sidebarCollapsed: false,
};

export const PRIMARY_PRESETS = ["#4F8E33", "#1F3D2B", "#3E7D44", "#2E8CCC", "#825A41", "#0F766E"];
export const ACCENT_PRESETS = ["#EE8627", "#D98A3D", "#E0A21B", "#C97B4A", "#B4531F", "#DC2626"];

/**
 * Réglages d'apparence exposés à l'utilisateur (base minimale).
 * Les autres réglages cosmétiques sont conservés en base mais ramenés à leur valeur par défaut
 * tant que `ADVANCED_APPEARANCE_VISIBLE` n'est pas réactivé dans la page Personnalisation.
 */
export const EXPOSED_APPEARANCE_KEYS: readonly (keyof Appearance)[] = [
  "theme",
  "primary",
  "textScale",
  "density",
];

/**
 * Réglages déplacés hors de Personnalisation (Paramètres › Navigation et Paramètres › Pilotage) :
 * ils restent appliqués tels qu'enregistrés, car ils pilotent un comportement et non un style.
 */
const RELOCATED_APPEARANCE_KEYS: readonly (keyof Appearance)[] = [
  "hiddenGroups",
  "defaultOpenGroup",
  "sidebarCollapsed",
  "sidebarCollapsedDefault",
  "navIndicator",
  "weekStart",
  "euroFormat",
  "hoursFormat",
  "percentFormat",
];

/**
 * Vue effective des réglages : les valeurs enregistrées restent intactes (réversibilité),
 * mais seules les clés exposées et de navigation sont appliquées ; le reste revient à la valeur par défaut.
 */
export function simplifyAppearance(raw: Appearance): Appearance {
  // `ui` (Design 2.0) doit traverser la simplification, sinon le réglage est écarté
  // avant d'être appliqué à <html data-theme>.
  const keep = new Set<keyof Appearance>([
    ...EXPOSED_APPEARANCE_KEYS,
    ...RELOCATED_APPEARANCE_KEYS,
    "ui",
  ]);
  const out: Record<string, unknown> = { ...DEFAULT_APPEARANCE };
  const source = raw as unknown as Record<string, unknown>;
  for (const key of Object.keys(DEFAULT_APPEARANCE) as (keyof Appearance)[]) {
    if (keep.has(key)) out[key] = source[key];
  }
  return out as unknown as Appearance;
}

const FONT_CSS_LINK_ID = "pp-google-fonts";
const GOOGLE_FONT_FAMILY: Record<Exclude<FontChoice, "auto" | "system">, string> = {
  jakarta: "Plus Jakarta Sans:wght@400;500;600;700",
  inter: "Inter:wght@400;500;600;700",
  worksans: "Work Sans:wght@400;500;600;700",
  manrope: "Manrope:wght@400;500;600;700",
  outfit: "Outfit:wght@400;500;600;700",
  sora: "Sora:wght@400;500;600;700",
  spacegrotesk: "Space Grotesk:wght@400;500;600;700",
  dmsans: "DM Sans:wght@400;500;600;700",
  poppins: "Poppins:wght@400;500;600;700",
  nunito: "Nunito:wght@400;500;600;700",
  quicksand: "Quicksand:wght@400;500;600;700",
  roboto: "Roboto:wght@400;500;600;700",
  opensans: "Open Sans:wght@400;500;600;700",
  lato: "Lato:wght@400;700",
  montserrat: "Montserrat:wght@400;500;600;700",
  raleway: "Raleway:wght@400;500;600;700",
  rubik: "Rubik:wght@400;500;600;700",
  figtree: "Figtree:wght@400;500;600;700",
  karla: "Karla:wght@400;500;600;700",
  newsreader: "Newsreader:wght@400;500;600;700",
  fraunces: "Fraunces:wght@400;500;600;700",
  lora: "Lora:wght@400;500;600;700",
  sourceserif: "Source Serif 4:wght@400;500;600;700",
  playfair: "Playfair Display:wght@400;500;600;700",
  cormorant: "Cormorant Garamond:wght@400;500;600;700",
  baskerville: "Libre Baskerville:wght@400;700",
  spectral: "Spectral:wght@400;500;600;700",
  ptserif: "PT Serif:wght@400;700",
  robotoslab: "Roboto Slab:wght@400;500;600;700",
  merriweather: "Merriweather:wght@400;500;600;700",
  bitter: "Bitter:wght@400;500;600;700",
  syne: "Syne:wght@400;500;600;700;800",
  oswald: "Oswald:wght@400;500;600;700",
  bebas: "Bebas Neue:wght@400",
  jetbrains: "JetBrains Mono:wght@400;500;600;700",
  ibmplexmono: "IBM Plex Mono:wght@400;500;600;700",
  spacemono: "Space Mono:wght@400;700",
};

function ensureGoogleFonts(a: Appearance) {
  if (typeof document === "undefined") return;
  const head = document.head;
  if (!head?.querySelector || !head.appendChild || !document.createElement) return;
  const families = new Set<string>();
  if (a.fontBody === "auto") families.add("Plus Jakarta Sans:wght@400;500;600;700");
  if (typeof window !== "undefined" && window.location?.pathname?.startsWith("/partage/")) {
    families.add("Cormorant Garamond:wght@400;500;600;700");
  }
  if (a.fontHeading === "auto") families.add("Syne:wght@400;500;600;700;800");
  if (a.fontNumeric === "auto" && a.ui === "next") {
    families.add("Newsreader:wght@400;500;600;700");
  }
  for (const choice of [a.fontHeading, a.fontBody, a.fontNumeric]) {
    if (choice && choice !== "auto" && choice !== "system") {
      families.add(GOOGLE_FONT_FAMILY[choice]);
    }
  }
  const href =
    "https://fonts.googleapis.com/css2?" +
    [...families].map((family) => `family=${encodeURIComponent(family)}`).join("&") +
    "&display=swap";
  let link = head.querySelector<HTMLLinkElement>(`#${FONT_CSS_LINK_ID}`);
  if (!link) {
    link = document.createElement("link");
    link.id = FONT_CSS_LINK_ID;
    link.rel = "stylesheet";
    head.appendChild(link);
  }
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);
}

const STORAGE_KEY = "cr-appearance";

function load(): Appearance {
  if (typeof window === "undefined") return DEFAULT_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_APPEARANCE;
    return { ...DEFAULT_APPEARANCE, ...(JSON.parse(raw) as Partial<Appearance>) };
  } catch {
    return DEFAULT_APPEARANCE;
  }
}

/** Pose l'attribut uniquement hors valeur par défaut : sans action utilisateur, aucun sélecteur ne matche. */
function setFlag(root: HTMLElement, name: string, value: string | null) {
  if (value === null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

export function applyAppearance(a: Appearance) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;
  ensureGoogleFonts(a);
  const prefersDark =
    typeof window !== "undefined" && window.matchMedia?.("(prefers-color-scheme: dark)").matches;
  const dark = a.theme === "dark" || (a.theme === "auto" && prefersDark);
  root.classList.toggle("dark", dark);

  root.style.setProperty("--primary", a.primary);
  root.style.setProperty("--ring", a.primary);
  root.style.setProperty("--sidebar-primary", a.primary);
  root.style.setProperty("--sidebar-ring", a.primary);
  // Nouvelle interface : l'accent vert mousse vient des tokens, pas d'un style inline.
  if (a.ui === "next") root.style.removeProperty("--accent");
  else root.style.setProperty("--accent", a.accent);
  // Le skin moderne resserre nettement les rayons pour une hiérarchie plus franche.
  root.style.setProperty(
    "--radius",
    `${a.skin === "modern" ? Math.min(a.radius, 0.375) : a.radius}rem`,
  );
  // Typographie : le choix utilisateur prime sur le thème actif (next comme legacy).
  const heading = a.fontHeading ?? "auto";
  const body = a.fontBody ?? "auto";
  const numeric = a.fontNumeric ?? "auto";
  if (heading === "auto") {
    root.style.removeProperty("--font-heading");
    root.style.removeProperty("--font-serif");
    root.removeAttribute("data-font-heading");
  } else {
    root.style.setProperty("--font-heading", FONT_STACKS[heading]);
    // --font-serif alimente les titres de base et toutes les classes .font-serif :
    // sans cette surcharge, la plupart des titres de l'app ignoraient le choix.
    root.style.setProperty("--font-serif", FONT_STACKS[heading]);
    root.setAttribute("data-font-heading", "custom");
  }
  if (body === "auto") {
    root.style.removeProperty("--font-sans");
    root.removeAttribute("data-font-body");
  } else {
    root.style.setProperty("--font-sans", FONT_STACKS[body]);
    root.setAttribute("data-font-body", "custom");
  }
  if (numeric === "auto") {
    root.style.removeProperty("--font-numeric");
    root.removeAttribute("data-font-numeric");
  } else {
    root.style.setProperty("--font-numeric", FONT_STACKS[numeric]);
    root.setAttribute("data-font-numeric", "custom");
  }

  root.setAttribute("data-density", a.density);
  root.setAttribute("data-skin", a.skin);
  root.setAttribute("data-theme", a.ui);

  // 1 — Épaisseur des bordures
  setFlag(root, "data-border-width", a.borderWidth === "normal" ? null : a.borderWidth);
  // 2 — Ombre au survol des cartes
  setFlag(root, "data-card-hover", a.cardHoverShadow ? "shadow" : null);
  // 3 — Rayon des boutons
  if (a.buttonRadius === "auto" || typeof a.buttonRadius !== "number") {
    root.style.removeProperty("--radius-button");
    root.removeAttribute("data-button-radius");
  } else {
    root.style.setProperty("--radius-button", `${a.buttonRadius}rem`);
    root.setAttribute("data-button-radius", "custom");
  }
  // 4 — Contraste renforcé
  setFlag(root, "data-contrast", a.highContrast ? "high" : null);
  // 5 — Échelle de texte
  if (a.textScale === "normal") root.style.removeProperty("--text-scale");
  else root.style.setProperty("--text-scale", a.textScale === "small" ? "0.94" : "1.06");
  setFlag(root, "data-text-scale", a.textScale === "normal" ? null : a.textScale);
  // 6 — Réduction des animations
  setFlag(root, "data-motion", a.reducedMotion ? "reduced" : null);
  // 7 — Densité des tableaux
  setFlag(root, "data-table-density", a.tableDensity === "auto" ? null : a.tableDensity);
  // 7 bis — Densité des listes en cartes
  setFlag(root, "data-list-density", a.listDensity === "auto" ? null : a.listDensity);
  // 8 — Largeur du contenu
  setFlag(root, "data-content-width", a.contentWidth === "comfortable" ? null : a.contentWidth);
  // 9 — Icônes décoratives
  setFlag(root, "data-deco-icons", a.decorativeIcons ? null : "off");
  // 10 — Indicateur de lien actif
  setFlag(root, "data-nav-indicator", a.navIndicator === "auto" ? null : a.navIndicator);
  // 11 — Saturation d'accent
  setFlag(root, "data-accent-sat", a.accentSaturation === "normal" ? null : a.accentSaturation);
  // 12 — Teinte du mode sombre
  setFlag(root, "data-dark-tint", a.darkTint === "colored" ? null : a.darkTint);
  // 15 — Premier jour de la semaine (lundi = comportement actuel des helpers)
  setWeekStartDay(a.weekStart === "sunday" ? 0 : 1);
  setFlag(root, "data-surface-tone", a.surfaceTone === "soft" ? null : a.surfaceTone);
  setFlag(root, "data-card-elevation", a.cardElevation === "soft" ? null : a.cardElevation);
  setFlag(root, "data-sidebar-width", a.sidebarWidth === "standard" ? null : a.sidebarWidth);
  setFlag(root, "data-nav-spacing", a.navSpacing === "comfortable" ? null : a.navSpacing);
  setFlag(root, "data-active-indicator", a.activeIndicator === "subtle" ? null : a.activeIndicator);

  /* ---------- Lecture des cartes : présentation seule, jamais de calcul ---------- */
  setFlag(root, "data-card-reading", a.cardReading === "standard" ? null : a.cardReading);
  setFlag(root, "data-card-compare", a.cardComparisons ? null : "off");
  setFlag(root, "data-card-style", effectiveCardStyle(a));
  setFlag(root, "data-visual-profile", a.visualProfile === "classique" ? null : a.visualProfile);
  setFlag(root, "data-clean-reading", a.cleanReading ? "on" : null);
  setFlag(root, "data-value-align", effectiveValueAlign(a) === "left" ? null : "right");
  setFlag(root, "data-label-level", a.labelLevel === "full" ? null : "short");
}

// Design 2.0 est une préférence personnelle : chaque utilisateur choisit pour lui-même,
// sur cet appareil. Elle n'est jamais écrite dans le réglage commun (app_appearance).
const UI_PREF_KEY = (userId: string) => `pp-ui-theme:${userId}`;

export function readUiPref(userId: string): UiTheme {
  try {
    return window.localStorage.getItem(UI_PREF_KEY(userId)) === "next" ? "next" : "legacy";
  } catch {
    return "legacy";
  }
}

function writeUiPref(userId: string, ui: UiTheme) {
  try {
    window.localStorage.setItem(UI_PREF_KEY(userId), ui);
  } catch {
    /* ignore */
  }
}

type Ctx = {
  appearance: Appearance;
  setAppearance: (patch: Partial<Appearance>) => void;
  reset: () => void;
};

const AppearanceContext = createContext<Ctx>({
  appearance: DEFAULT_APPEARANCE,
  setAppearance: () => {},
  reset: () => {},
});

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const { isAdmin, isLoading: roleLoading } = useRole();
  // `raw` contient tous les réglages enregistrés (y compris ceux masqués) ;
  // `appearance` est la vue effective, simplifiée pour la base minimale.
  const [raw, setRaw] = useState<Appearance>(DEFAULT_APPEARANCE);
  // Préférence personnelle de Design 2.0 : propre à l'utilisateur connecté.
  const [uiPref, setUiPref] = useState<UiTheme>("legacy");
  useEffect(() => {
    if (!user?.id) {
      setUiPref("legacy");
      return;
    }
    const userId = user.id;
    setUiPref(readUiPref(userId));
    let cancelled = false;
    void (async () => {
      const remote = await loadUiPreferenceRemote(userId);
      if (cancelled) return;
      if (remote) {
        setUiPref(remote);
        writeUiPref(userId, remote);
      } else {
        // Première synchronisation : on publie le choix local existant.
        await saveUiPreferenceRemote(userId, readUiPref(userId));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [user?.id]);
  const appearance = useMemo(() => ({ ...simplifyAppearance(raw), ui: uiPref }), [raw, uiPref]);
  const [hydrated, setHydrated] = useState(false);

  // L'apparence est désormais globale. Le premier administrateur qui initialise PP
  // publie son réglage local existant ; ensuite ce réglage devient la référence commune.
  useEffect(() => {
    let cancelled = false;
    if (!user || roleLoading) return;

    const hydrate = async () => {
      const { data, error } = await supabase
        .from("app_appearance")
        .select("settings")
        .eq("id", true)
        .maybeSingle();

      if (cancelled) return;

      let loaded: Appearance;
      if (
        !error &&
        data?.settings &&
        typeof data.settings === "object" &&
        !Array.isArray(data.settings)
      ) {
        loaded = { ...DEFAULT_APPEARANCE, ...(data.settings as Partial<Appearance>) };
      } else if (isAdmin) {
        const local = load();
        let sidebarCollapsed = local.sidebarCollapsed;
        try {
          sidebarCollapsed = window.localStorage.getItem("cr-sidebar-collapsed") === "1";
        } catch {
          /* ignore */
        }
        loaded = { ...local, sidebarCollapsed };
        const { error: seedError } = await supabase
          .from("app_appearance")
          .upsert({ id: true, settings: loaded, updated_by: user.id }, { onConflict: "id" });
        if (seedError)
          console.error("[Appearance] Impossible de publier l'apparence globale.", seedError);
      } else {
        loaded = DEFAULT_APPEARANCE;
      }

      setRaw(loaded);
      applyAppearance(simplifyAppearance(loaded));
      setHydrated(true);
    };

    void hydrate();
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, roleLoading]);

  useEffect(() => {
    applyAppearance(appearance);
  }, [appearance]);

  useEffect(() => {
    if (appearance.theme !== "auto" || typeof window === "undefined") return;
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const handler = () => applyAppearance(appearance);
    mq.addEventListener("change", handler);
    return () => mq.removeEventListener("change", handler);
  }, [appearance]);

  // Seul l'administrateur peut modifier l'apparence globale. Les observateurs
  // reçoivent la configuration publiée mais ne peuvent pas l'écraser.
  useEffect(() => {
    if (!hydrated || !isAdmin || !user) return;
    const timer = window.setTimeout(() => {
      void supabase
        .from("app_appearance")
        .upsert({ id: true, settings: raw, updated_by: user.id }, { onConflict: "id" })
        .then(({ error }) => {
          if (error) console.error("[Appearance] Enregistrement global impossible.", error);
        });
    }, 250);
    return () => window.clearTimeout(timer);
  }, [raw, hydrated, isAdmin, user]);

  const setAppearance = useCallback(
    (patch: Partial<Appearance>) => {
      if (patch.ui !== undefined) {
        if (user?.id) {
          writeUiPref(user.id, patch.ui);
          void saveUiPreferenceRemote(user.id, patch.ui);
        }
        setUiPref(patch.ui);
      }
      const globalPatch: Partial<Appearance> = { ...patch };
      delete globalPatch.ui;
      if (!isAdmin || Object.keys(globalPatch).length === 0) return;
      setRaw((prev) => {
        const next = { ...prev, ...globalPatch };
        try {
          window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
        } catch {
          /* ignore */
        }
        return next;
      });
    },
    [isAdmin, user],
  );

  const reset = useCallback(() => {
    if (!isAdmin) return;
    try {
      window.localStorage.removeItem(STORAGE_KEY);
      window.localStorage.setItem("cr-sidebar-collapsed", "0");
    } catch {
      /* ignore */
    }
    setRaw(DEFAULT_APPEARANCE);
    applyAppearance(simplifyAppearance(DEFAULT_APPEARANCE));
  }, [isAdmin]);

  const value = useMemo(
    () => ({ appearance, setAppearance, reset }),
    [appearance, setAppearance, reset],
  );

  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance() {
  return useContext(AppearanceContext);
}
