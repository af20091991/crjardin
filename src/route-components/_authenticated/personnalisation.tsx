import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";
import { SegRow, SwitchRow } from "@/components/settings/SettingRows";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useRole } from "@/hooks/use-role";
import { Slider } from "@/components/ui/slider";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  useAppearance,
  PRIMARY_PRESETS,
  ACCENT_PRESETS,
  type ThemeMode,
  type Density,
  type Skin,
  type UiTheme,
  type FontChoice,
  type BorderWidth,
  type TextScale,
  type TableDensity,
  type ListDensity,
  type ContentWidth,
  type NavIndicator,
  type AccentSaturation,
  type DarkTint,
  type WeekStart,
  type CardReading,
  type CardStyle,
  type VisualProfile,
  type ValueAlign,
  type LabelLevel,
  type EuroFormat,
  type HoursFormat,
  type PercentFormat,
  type SurfaceTone,
  type CardElevation,
  type SidebarWidth,
  type NavSpacing,
  type ActiveIndicator,
  CARD_STYLES,
  effectiveCardStyle,
  effectiveValueAlign,
  FONT_GROUPS,
  FONT_STACKS,
  DEFAULT_APPEARANCE,
} from "@/lib/appearance";

import {
  Palette,
  Sun,
  Moon,
  Monitor,
  RotateCcw,
  Check,
  Sparkles,
  Type,
  Layers3,
  LayoutPanelLeft,
  BarChart3,
} from "lucide-react";

function Swatch({
  color,
  active,
  onClick,
}: {
  color: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{ backgroundColor: color }}
      className={`grid h-9 w-9 place-items-center rounded-full ring-offset-2 ring-offset-background transition-transform hover:scale-105 ${
        active ? "ring-2 ring-foreground" : "ring-1 ring-border"
      }`}
      aria-label={color}
    >
      {active && <Check className="h-4 w-4 text-primary-foreground" />}
    </button>
  );
}

/** Titre + description courte introduisant un groupe de cartes de réglages. */
function SectionHeading({ title, description }: { title: string; description: string }) {
  return (
    <div className="pt-2 first:pt-0 lg:col-span-2">
      <h3 className="font-serif text-base font-semibold">{title}</h3>
      <p className="text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

/** Réglages exposés : seuls ceux-ci sont modifiables tant que le mode avancé est masqué. */
const PERSONALIZATION_KEYS = ["theme", "primary", "textScale", "density"] as const;

const THEME_LABELS: Record<ThemeMode, string> = {
  light: "Clair",
  dark: "Sombre",
  auto: "Automatique",
};
const TEXT_LABELS: Record<TextScale, string> = {
  small: "Petite",
  normal: "Normale",
  large: "Grande",
};
const DENSITY_LABELS: Record<Density, string> = { comfortable: "Confortable", compact: "Compacte" };

function toOptions<T extends string>(labels: Record<T, string>): { value: T; label: string }[] {
  return (Object.keys(labels) as T[]).map((value) => ({ value, label: labels[value] }));
}

/** Aperçu en direct : utilise les mêmes jetons CSS que l'application, il se met à jour à chaque clic. */
function PersonalizationPreview() {
  const { appearance } = useAppearance();
  return (
    <Card className="lg:sticky lg:top-4" data-personalization="preview">
      <CardHeader className="border-b border-border/70 pb-4">
        <CardTitle className="font-serif text-base">Aperçu en direct</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4 pt-5">
        <div className="space-y-4 rounded-xl border border-border bg-background p-4">
          <div className="flex items-center justify-between gap-3">
            <p className="font-serif text-base font-semibold">Tableau de bord</p>
            <span className="rounded-full bg-primary px-2.5 py-0.5 text-xs font-medium text-primary-foreground">
              En cours
            </span>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-lg border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">Chiffre d'affaires</p>
              <p className="font-semibold">12 400 €</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-3">
              <p className="text-xs text-muted-foreground">Heures</p>
              <p className="font-semibold">86 h</p>
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Avancement</p>
            <div className="h-2 rounded-full bg-muted">
              <div className="h-2 w-2/3 rounded-full bg-primary" />
            </div>
          </div>
          <div className="flex gap-2">
            <Button size="sm">Action principale</Button>
            <Button size="sm" variant="outline">
              Secondaire
            </Button>
          </div>
        </div>
        <p className="text-xs text-muted-foreground">
          Exemple fictif, uniquement pour visualiser les réglages.
        </p>
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <dt className="text-muted-foreground">Thème</dt>
          <dd>{THEME_LABELS[appearance.theme]}</dd>
          <dt className="text-muted-foreground">Texte</dt>
          <dd>{TEXT_LABELS[appearance.textScale]}</dd>
          <dt className="text-muted-foreground">Densité</dt>
          <dd>{DENSITY_LABELS[appearance.density]}</dd>
        </dl>
      </CardContent>
    </Card>
  );
}

/** Remet la base neutre sur les seuls réglages visibles ; les réglages masqués gardent leur valeur. */
function ResetPersonalizationButton() {
  const { appearance, setAppearance } = useAppearance();
  const { isAdmin } = useRole();
  const changed = PERSONALIZATION_KEYS.some((k) => appearance[k] !== DEFAULT_APPEARANCE[k]);
  return (
    <Button
      variant="outline"
      size="sm"
      disabled={!isAdmin || !changed}
      onClick={() =>
        setAppearance({
          theme: DEFAULT_APPEARANCE.theme,
          primary: DEFAULT_APPEARANCE.primary,
          textScale: DEFAULT_APPEARANCE.textScale,
          density: DEFAULT_APPEARANCE.density,
        })
      }
    >
      <RotateCcw className="mr-1.5 h-4 w-4" /> Base neutre
    </Button>
  );
}

/** Quatre blocs maximum : thème, couleur, texte et densité, aperçu. */
function PersonalizationEssentials() {
  const { appearance, setAppearance } = useAppearance();
  const { isAdmin } = useRole();
  const readOnly = !isAdmin;

  return (
    <>
      <fieldset disabled={readOnly} className="contents disabled:opacity-60">
        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-base">Thème</CardTitle>
          </CardHeader>
          <CardContent>
            <SegRow<ThemeMode>
              label="Affichage"
              value={appearance.theme}
              onChange={(v) => setAppearance({ theme: v })}
              options={toOptions(THEME_LABELS)}
            />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-base">Couleur principale</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-2">
              {PRIMARY_PRESETS.map((c) => (
                <Swatch
                  key={c}
                  color={c}
                  active={appearance.primary.toLowerCase() === c.toLowerCase()}
                  onClick={() => setAppearance({ primary: c })}
                />
              ))}
              <input
                type="color"
                value={appearance.primary}
                onChange={(e) => setAppearance({ primary: e.target.value })}
                className="h-9 w-9 cursor-pointer rounded-full border border-border bg-transparent p-0.5"
                aria-label="Couleur principale personnalisée"
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="font-serif text-base">Texte et densité</CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <SegRow<TextScale>
              label="Taille du texte"
              value={appearance.textScale}
              onChange={(v) => setAppearance({ textScale: v })}
              options={toOptions(TEXT_LABELS)}
            />
            <SegRow<Density>
              label="Densité"
              value={appearance.density}
              onChange={(v) => setAppearance({ density: v })}
              options={toOptions(DENSITY_LABELS)}
            />
          </CardContent>
        </Card>
      </fieldset>

      <PersonalizationPreview />
    </>
  );
}

/**
 * Réglages avancés (typographie, cartes, formats, bordures…) : masqués de l'interface,
 * le code et les valeurs enregistrées sont conservés. Passer à `true` pour les réafficher.
 */
const ADVANCED_APPEARANCE_VISIBLE = false;

function PersonnalisationPage() {
  const { appearance, setAppearance } = useAppearance();
  const { isAdmin } = useRole();
  const themeOptions: { value: ThemeMode; label: string; icon: typeof Sun }[] = [
    { value: "light", label: "Clair", icon: Sun },
    { value: "dark", label: "Sombre", icon: Moon },
    { value: "auto", label: "Auto", icon: Monitor },
  ];
  const densityOptions: { value: Density; label: string }[] = [
    { value: "comfortable", label: "Confortable" },
    { value: "compact", label: "Compact" },
  ];
  const skinOptions: { value: Skin; label: string; hint: string }[] = [
    {
      value: "classic",
      label: "Apparence actuelle",
      hint: "Identité végétale, surfaces chaleureuses et arrondies.",
    },
    {
      value: "modern",
      label: "Apparence moderne",
      hint: "Surfaces sobres, contraste renforcé, tableaux plus respirants.",
    },
  ];

  return (
    <AppShell title="Personnalisation">
      <div data-personalization="root" className="mx-auto grid max-w-5xl gap-5 lg:grid-cols-2">
        <div className="flex flex-wrap items-center justify-between gap-3 lg:col-span-2">
          <div className="flex items-center gap-3">
            <div className="grid h-11 w-11 place-items-center rounded-xl bg-primary/10 text-primary">
              <Palette className="h-6 w-6" />
            </div>
            <div>
              <h2 className="font-serif text-lg font-semibold">Personnalisation</h2>
              <p className="text-sm text-muted-foreground">
                Chaque changement s'affiche dans l'aperçu et s'applique à toute l'application.
                {!isAdmin && " Lecture seule : seul un administrateur peut modifier l'apparence."}
              </p>
            </div>
          </div>
          <ResetPersonalizationButton />
        </div>

        <PersonalizationEssentials />

        {ADVANCED_APPEARANCE_VISIBLE && (
          <>
            <div className="flex flex-wrap gap-2 lg:col-span-2" aria-label="Familles de réglages">
              {[
                { label: "Apparence", icon: Sparkles },
                { label: "Typographie", icon: Type },
                { label: "Cartes", icon: Layers3 },
                { label: "Mise en page", icon: LayoutPanelLeft },
              ].map(({ label, icon: Icon }) => (
                <span
                  key={label}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs font-medium text-muted-foreground"
                >
                  <Icon className="h-4 w-4 text-primary" /> {label}
                </span>
              ))}
            </div>

            <AppearanceEssentials />

            <Card data-personalization="preview" className="overflow-hidden">
              <CardHeader className="border-b border-border/70 pb-4">
                <CardTitle className="font-serif text-base">Aperçu immédiat</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-5">
                <div className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
                  <div className="grid h-9 w-9 place-items-center rounded-lg bg-primary/10 text-primary">
                    <BarChart3 className="h-4 w-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold">Exemple de carte</p>
                    <p className="text-xs text-muted-foreground">Résultat de la période</p>
                  </div>
                  <p className="font-serif text-xl font-semibold tabular-nums">12 480 €</p>
                </div>
                <div className="rounded-lg border border-border bg-card p-2">
                  <div className="rounded-md bg-primary/10 px-3 py-2 text-sm font-medium text-primary">
                    Page active
                  </div>
                  <div className="px-3 py-2 text-sm text-muted-foreground">Autre destination</div>
                </div>
              </CardContent>
            </Card>

            <SectionHeading
              title="Typographie"
              description="Titres, textes courants et valeurs numériques."
            />

            {/* Typographie : 3 rôles indépendants, polices déjà chargées */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Typographie</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm text-muted-foreground">
                  25 familles disponibles (sans-serif, serif, display, monospace). « Par défaut du
                  thème » conserve le rendu actuel.
                </p>
                {[
                  { key: "fontHeading" as const, label: "Titres (h1/h2/h3)" },
                  { key: "fontBody" as const, label: "Texte courant (interface, libellés)" },
                  { key: "fontNumeric" as const, label: "Valeurs numériques (montants, KPI)" },
                ].map((role) => (
                  <div key={role.key} className="space-y-2">
                    <Label htmlFor={role.key}>{role.label}</Label>
                    <select
                      id={role.key}
                      value={appearance[role.key]}
                      onChange={(e) => setAppearance({ [role.key]: e.target.value as FontChoice })}
                      className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                      style={
                        appearance[role.key] === "auto"
                          ? undefined
                          : {
                              fontFamily:
                                FONT_STACKS[appearance[role.key] as Exclude<FontChoice, "auto">],
                            }
                      }
                    >
                      {FONT_GROUPS.map((g) => (
                        <optgroup key={g.label} label={g.label}>
                          {g.options.map((o) => (
                            <option key={o.value} value={o.value}>
                              {o.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </div>
                ))}
              </CardContent>
            </Card>

            <SectionHeading title="Apparence" description="Couleurs, thème et style général." />

            {/* Nouvelle interface : bascule de jeu de tokens (data-theme) */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Nouvelle interface</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">Activer la nouvelle interface</p>
                    <p className="text-xs text-muted-foreground">
                      Accent vert mousse, valeurs chiffrées en sérif et espacements plus aérés.
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={appearance.ui === "next"}
                    aria-label="Nouvelle interface"
                    onClick={() =>
                      setAppearance({
                        ui: (appearance.ui === "next" ? "legacy" : "next") as UiTheme,
                      })
                    }
                    className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${
                      appearance.ui === "next" ? "bg-primary" : "bg-muted"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-5 w-5 rounded-full bg-card shadow transition-all ${
                        appearance.ui === "next" ? "left-[1.375rem]" : "left-0.5"
                      }`}
                    />
                  </button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Réversible à tout moment et conservé sur cet appareil : seuls les tokens visuels
                  changent, aucune donnée ni aucun calcul n'est modifié.
                </p>
              </CardContent>
            </Card>

            {/* Apparence globale (skin) */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Apparence générale</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  {skinOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      aria-pressed={appearance.skin === opt.value}
                      onClick={() => setAppearance({ skin: opt.value })}
                      className={`rounded-xl border p-3 text-left text-sm transition-colors ${
                        appearance.skin === opt.value
                          ? "border-primary bg-primary/10"
                          : "border-border hover:bg-accent/30"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-medium">
                        {appearance.skin === opt.value && (
                          <Check className="h-4 w-4 text-primary" />
                        )}
                        {opt.label}
                      </span>
                      <span className="mt-1 block text-xs text-muted-foreground">{opt.hint}</span>
                    </button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">
                  Le changement est immédiat et réversible : aucune donnée, aucun calcul ni aucun
                  statut de fiabilité n'est modifié.
                </p>
              </CardContent>
            </Card>

            {/* Thème */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Thème</CardTitle>
              </CardHeader>
              <CardContent>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                  {themeOptions.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setAppearance({ theme: opt.value })}
                      className={`flex flex-col items-center gap-1.5 rounded-xl border p-3 text-sm transition-colors ${
                        appearance.theme === opt.value
                          ? "border-primary bg-primary/10 text-primary"
                          : "border-border hover:bg-accent/30"
                      }`}
                    >
                      <opt.icon className="h-5 w-5" />
                      {opt.label}
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            {/* Couleurs */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Couleurs</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <Label>Couleur principale</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {PRIMARY_PRESETS.map((c) => (
                      <Swatch
                        key={c}
                        color={c}
                        active={appearance.primary.toLowerCase() === c.toLowerCase()}
                        onClick={() => setAppearance({ primary: c })}
                      />
                    ))}
                    <input
                      type="color"
                      value={appearance.primary}
                      onChange={(e) => setAppearance({ primary: e.target.value })}
                      className="h-9 w-9 cursor-pointer rounded-full border border-border bg-transparent p-0.5"
                      aria-label="Couleur principale personnalisée"
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  <Label>Couleur d'accent</Label>
                  <div className="flex flex-wrap items-center gap-2">
                    {ACCENT_PRESETS.map((c) => (
                      <Swatch
                        key={c}
                        color={c}
                        active={appearance.accent.toLowerCase() === c.toLowerCase()}
                        onClick={() => setAppearance({ accent: c })}
                      />
                    ))}
                    <input
                      type="color"
                      value={appearance.accent}
                      onChange={(e) => setAppearance({ accent: e.target.value })}
                      className="h-9 w-9 cursor-pointer rounded-full border border-border bg-transparent p-0.5"
                      aria-label="Couleur d'accent personnalisée"
                    />
                  </div>
                </div>
              </CardContent>
            </Card>

            <SectionHeading
              title="Mise en page"
              description="Densité, arrondis et largeur du contenu."
            />

            {/* Densité & arrondis */}
            <Card>
              <CardHeader>
                <CardTitle className="font-serif text-base">Mise en page</CardTitle>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="space-y-2">
                  <Label>Densité</Label>
                  <div className="grid grid-cols-2 gap-2">
                    {densityOptions.map((opt) => (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setAppearance({ density: opt.value })}
                        className={`rounded-xl border p-3 text-sm transition-colors ${
                          appearance.density === opt.value
                            ? "border-primary bg-primary/10 text-primary"
                            : "border-border hover:bg-accent/30"
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <Label>Arrondis des coins</Label>
                    <span className="text-sm text-muted-foreground">
                      {appearance.radius.toFixed(2)} rem
                    </span>
                  </div>
                  <Slider
                    min={0}
                    max={1.6}
                    step={0.1}
                    value={[appearance.radius]}
                    onValueChange={([v]) => setAppearance({ radius: v })}
                  />
                </div>
                <SegRow<TableDensity>
                  label="Densité des tableaux"
                  hint="Indépendante de la densité générale."
                  value={appearance.tableDensity}
                  onChange={(v) => setAppearance({ tableDensity: v })}
                  options={[
                    { value: "auto", label: "Suivre la densité générale" },
                    { value: "comfortable", label: "Confortable" },
                    { value: "compact", label: "Compact" },
                  ]}
                />
                <SegRow<ListDensity>
                  label="Densité des listes"
                  hint="Cartes des listes (clients, etc.), indépendante des tableaux. Revenir à « Suivre » annule le changement."
                  value={appearance.listDensity}
                  onChange={(v) => setAppearance({ listDensity: v })}
                  options={[
                    { value: "auto", label: "Suivre la densité générale" },
                    { value: "comfortable", label: "Confortable" },
                    { value: "compact", label: "Compact" },
                  ]}
                />
                <SegRow<ContentWidth>
                  label="Largeur maximale du contenu"
                  value={appearance.contentWidth}
                  onChange={(v) => setAppearance({ contentWidth: v })}
                  options={[
                    { value: "comfortable", label: "Confortable" },
                    { value: "full", label: "Pleine largeur" },
                  ]}
                />
              </CardContent>
            </Card>

            <SectionHeading
              title="Accessibilité"
              description="Contraste, taille du texte et animations."
            />
            <Card>
              <CardContent className="space-y-4 pt-6">
                <SwitchRow
                  label="Contraste renforcé"
                  hint="Texte secondaire et bordures accentués."
                  checked={appearance.highContrast}
                  onChange={(v) => setAppearance({ highContrast: v })}
                />
                <SegRow<TextScale>
                  label="Échelle de texte globale"
                  value={appearance.textScale}
                  onChange={(v) => setAppearance({ textScale: v })}
                  options={[
                    { value: "small", label: "Petit" },
                    { value: "normal", label: "Normal" },
                    { value: "large", label: "Grand" },
                  ]}
                />
                <SwitchRow
                  label="Réduire les animations"
                  checked={appearance.reducedMotion}
                  onChange={(v) => setAppearance({ reducedMotion: v })}
                />
              </CardContent>
            </Card>

            <div className="lg:col-span-2">
              <SectionHeading
                title="Cartes"
                description="Hiérarchie, formats et détails visuels avancés."
              />
            </div>
            <Collapsible className="lg:col-span-2">
              <CollapsibleTrigger asChild>
                <button
                  type="button"
                  className="flex w-full items-center justify-between rounded-xl border border-border px-4 py-3 text-left text-sm font-medium text-muted-foreground transition-colors hover:bg-accent/30 hover:text-foreground"
                >
                  <span>Réglages avancés</span>
                  <span className="text-xs text-muted-foreground">
                    Bordures, couleurs fines, lecture des cartes, régional…
                  </span>
                </button>
              </CollapsibleTrigger>
              <CollapsibleContent className="space-y-5 pt-3">
                <CardReadingSettings />
                <VisualSettingsCard />
              </CollapsibleContent>
            </Collapsible>

            <Card className="lg:col-span-2" data-personalization="design-2-0">
              <CardHeader>
                <CardTitle className="font-serif text-base">Design 2.0</CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-border px-4 py-3">
                  <div>
                    <p className="text-sm font-medium">
                      {appearance.ui === "next" ? "Design 2.0 activé" : "Design 2.0 désactivé"}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      Nouvelle présentation visuelle. Réversible à tout moment ; aucune donnée ni
                      aucun calcul n'est modifié.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant={appearance.ui === "next" ? "outline" : "default"}
                    aria-pressed={appearance.ui === "next"}
                    onClick={() =>
                      setAppearance({
                        ui: (appearance.ui === "next" ? "legacy" : "next") as UiTheme,
                      })
                    }
                  >
                    {appearance.ui === "next" ? "Désactiver Design 2.0" : "Activer Design 2.0"}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </>
        )}
      </div>
    </AppShell>
  );
}

/* ------------------------------------------------------------------
   15 réglages visuels supplémentaires.
   Chaque réglage n'agit que sur son propre rôle et sa valeur par défaut
   reproduit exactement le rendu actuel de l'application.
   ------------------------------------------------------------------ */

function AppearanceEssentials() {
  const { appearance, setAppearance } = useAppearance();

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-base">Confort visuel</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <SegRow<SurfaceTone>
          label="Ton des surfaces"
          value={appearance.surfaceTone}
          onChange={(surfaceTone) => setAppearance({ surfaceTone })}
          options={[
            { value: "soft", label: "Doux" },
            { value: "white", label: "Blanc" },
          ]}
        />
        <SegRow<CardElevation>
          label="Élévation des cartes"
          value={appearance.cardElevation}
          onChange={(cardElevation) => setAppearance({ cardElevation })}
          options={[
            { value: "flat", label: "Plate" },
            { value: "soft", label: "Douce" },
            { value: "raised", label: "Marquée" },
          ]}
        />
        <SegRow<SidebarWidth>
          label="Largeur du menu"
          value={appearance.sidebarWidth}
          onChange={(sidebarWidth) => setAppearance({ sidebarWidth })}
          options={[
            { value: "narrow", label: "Étroit" },
            { value: "standard", label: "Standard" },
            { value: "wide", label: "Large" },
          ]}
        />
        <SegRow<NavSpacing>
          label="Espacement des liens"
          value={appearance.navSpacing}
          onChange={(navSpacing) => setAppearance({ navSpacing })}
          options={[
            { value: "compact", label: "Compact" },
            { value: "comfortable", label: "Confortable" },
          ]}
        />
        <SegRow<ActiveIndicator>
          label="Indicateur de page active"
          value={appearance.activeIndicator}
          onChange={(activeIndicator) => setAppearance({ activeIndicator })}
          options={[
            { value: "subtle", label: "Discret" },
            { value: "strong", label: "Renforcé" },
          ]}
        />
      </CardContent>
    </Card>
  );
}

function VisualSettingsCard() {
  const { appearance, setAppearance } = useAppearance();
  const a = appearance;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-base">Réglages visuels avancés</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">
          Chaque réglage est indépendant et réversible. Les valeurs par défaut reproduisent
          exactement l'affichage actuel.
        </p>

        {/* Cartes & bordures */}
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Cartes & bordures
          </p>
          <SegRow<BorderWidth>
            label="Épaisseur des bordures"
            value={a.borderWidth}
            onChange={(v) => setAppearance({ borderWidth: v })}
            options={[
              { value: "thin", label: "Fin" },
              { value: "normal", label: "Normal" },
              { value: "strong", label: "Marqué" },
            ]}
          />
          <SwitchRow
            label="Ombre au survol des cartes"
            checked={a.cardHoverShadow}
            onChange={(v) => setAppearance({ cardHoverShadow: v })}
          />
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Rayon des boutons</Label>
              <span className="text-sm text-muted-foreground">
                {a.buttonRadius === "auto"
                  ? "Comme les cartes"
                  : `${Number(a.buttonRadius).toFixed(2)} rem`}
              </span>
            </div>
            <Slider
              min={0}
              max={1.6}
              step={0.1}
              value={[a.buttonRadius === "auto" ? a.radius : Number(a.buttonRadius)]}
              onValueChange={([v]) => setAppearance({ buttonRadius: v })}
            />
            {a.buttonRadius !== "auto" && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setAppearance({ buttonRadius: "auto" })}
              >
                Revenir au rayon des cartes
              </Button>
            )}
          </div>
        </div>

        {/* Icônes & indicateurs */}
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Icônes & indicateurs
          </p>
          <SwitchRow
            label="Icônes décoratives"
            hint="Icônes illustratives des cartes et KPI."
            checked={a.decorativeIcons}
            onChange={(v) => setAppearance({ decorativeIcons: v })}
          />
        </div>

        {/* Couleurs */}
        <div className="space-y-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Couleurs
          </p>
          <SegRow<AccentSaturation>
            label="Saturation de l'accent"
            value={a.accentSaturation}
            onChange={(v) => setAppearance({ accentSaturation: v })}
            options={[
              { value: "soft", label: "Doux" },
              { value: "normal", label: "Normal" },
              { value: "vivid", label: "Vif" },
            ]}
          />
          <SegRow<DarkTint>
            label="Teinte du mode sombre"
            value={a.darkTint}
            onChange={(v) => setAppearance({ darkTint: v })}
            options={[
              { value: "colored", label: "Accent coloré conservé" },
              { value: "neutral", label: "Gris neutre" },
            ]}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------
   Lecture des cartes : présentation uniquement.
   Aucun de ces réglages ne touche une donnée, un calcul ou un KPI.
   ------------------------------------------------------------------ */

function CardReadingSettings() {
  const { appearance, setAppearance } = useAppearance();
  const a = appearance;
  const currentStyle = effectiveCardStyle(a);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-base">Lecture des cartes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <p className="text-sm text-muted-foreground">
          Ces réglages ne changent que la présentation : hiérarchie, format d'affichage et
          composition. Les valeurs, calculs et sources restent identiques.
        </p>

        <SegRow<VisualProfile>
          label="Profil visuel"
          hint="Preset global : applique une hiérarchie d'ensemble."
          value={a.visualProfile}
          onChange={(v) => setAppearance({ visualProfile: v })}
          options={[
            { value: "classique", label: "Classique" },
            { value: "pilotage", label: "Pilotage" },
            { value: "epure", label: "Épuré" },
          ]}
        />

        <SegRow<CardReading>
          label="Niveau de lecture des cartes"
          value={a.cardReading}
          onChange={(v) => setAppearance({ cardReading: v })}
          options={[
            { value: "synthetic", label: "Synthétique" },
            { value: "standard", label: "Standard" },
            { value: "detailed", label: "Détaillée" },
          ]}
        />

        <SegRow<"show" | "hide">
          label="Comparaisons sur les cartes"
          hint="N-1, objectif, période précédente ou moyenne, selon ce qui existe déjà pour chaque indicateur."
          value={a.cardComparisons ? "show" : "hide"}
          onChange={(v) => setAppearance({ cardComparisons: v === "show" })}
          options={[
            { value: "show", label: "Afficher" },
            { value: "hide", label: "Masquer" },
          ]}
        />

        <SegRow<"left" | "right">
          label="Alignement des valeurs"
          hint="Concerne les valeurs numériques des cartes."
          value={effectiveValueAlign(a)}
          onChange={(v) => setAppearance({ valueAlign: v as ValueAlign })}
          options={[
            { value: "left", label: "Gauche" },
            { value: "right", label: "Droite" },
          ]}
        />

        <SegRow<LabelLevel>
          label="Niveau des libellés"
          hint="« Court » n'est utilisé que lorsqu'un raccourci sans ambiguïté est défini."
          value={a.labelLevel}
          onChange={(v) => setAppearance({ labelLevel: v })}
          options={[
            { value: "full", label: "Complets" },
            { value: "short", label: "Courts" },
          ]}
        />

        <div className="space-y-2">
          <Label>Style des cartes</Label>
          <div className="grid gap-2 sm:grid-cols-2">
            {CARD_STYLES.map((s) => (
              <button
                key={s.value}
                type="button"
                aria-pressed={currentStyle === s.value}
                onClick={() => setAppearance({ cardStyle: s.value as CardStyle })}
                className={`rounded-xl border p-3 text-left text-sm transition-colors ${
                  currentStyle === s.value
                    ? "border-primary bg-primary/10"
                    : "border-border hover:bg-accent/30"
                }`}
              >
                <span className="flex items-center gap-2 font-medium">
                  {currentStyle === s.value && <Check className="h-4 w-4 text-primary" />}
                  {s.label}
                </span>
                <span className="mt-1 block text-xs text-muted-foreground">{s.hint}</span>
              </button>
            ))}
          </div>
          {a.cardStyle !== "auto" && (
            <Button variant="ghost" size="sm" onClick={() => setAppearance({ cardStyle: "auto" })}>
              Revenir au style du thème
            </Button>
          )}
        </div>

        <SwitchRow
          label="Mode lecture propre"
          hint="Moins de bordures et d'éléments décoratifs, actions secondaires discrètes, davantage de respiration. Aucune information métier n'est supprimée."
          checked={a.cleanReading}
          onChange={(v) => setAppearance({ cleanReading: v })}
        />

        <p className="text-xs text-muted-foreground">
          L'importance visuelle d'une carte (Normal · Important · Prioritaire) se règle directement
          sur la carte, via son menu d'affichage. Le choix est conservé sur cet appareil.
        </p>
      </CardContent>
    </Card>
  );
}

export { PersonnalisationPage };
export default PersonnalisationPage;
