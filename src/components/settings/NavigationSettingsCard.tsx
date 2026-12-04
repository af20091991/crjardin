import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { NAV_GROUP_LABELS } from "@/components/AppShell";
import { useAppearance, type NavIndicator } from "@/lib/appearance";
import { SegRow, SwitchRow } from "@/components/settings/SettingRows";

/** Menu latéral : groupes visibles, groupe ouvert par défaut, état replié. */
export function NavigationSettingsCard() {
  const { appearance, setAppearance } = useAppearance();

  const toggleGroup = (g: string) => {
    const hidden = appearance.hiddenGroups.includes(g)
      ? appearance.hiddenGroups.filter((x) => x !== g)
      : [...appearance.hiddenGroups, g];
    setAppearance({ hiddenGroups: hidden });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-base">Agencement du menu</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <div className="space-y-2">
          <p className="text-sm text-muted-foreground">
            Masquez les groupes que vous n'utilisez pas dans la barre latérale.
          </p>
          {NAV_GROUP_LABELS.map((g) => {
            const visible = !appearance.hiddenGroups.includes(g);
            return (
              <div
                key={g}
                className="flex items-center justify-between rounded-xl border border-border px-4 py-2.5"
              >
                <span className="text-sm font-medium">{g}</span>
                <button
                  type="button"
                  onClick={() => toggleGroup(g)}
                  className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                    visible ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                  }`}
                >
                  {visible ? "Affiché" : "Masqué"}
                </button>
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          <Label htmlFor="defaultOpenGroup">Groupe ouvert par défaut</Label>
          <select
            id="defaultOpenGroup"
            value={appearance.defaultOpenGroup}
            onChange={(e) => setAppearance({ defaultOpenGroup: e.target.value })}
            className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
          >
            <option value="">Comportement actuel</option>
            {NAV_GROUP_LABELS.map((g) => (
              <option key={g} value={g}>
                {g}
              </option>
            ))}
          </select>
        </div>
        <SwitchRow
          label="Barre latérale repliée par défaut"
          hint="S'applique tant que vous ne l'avez pas repliée/dépliée manuellement."
          checked={appearance.sidebarCollapsedDefault}
          onChange={(v) => setAppearance({ sidebarCollapsedDefault: v })}
        />
        <SegRow<NavIndicator>
          label="Indicateur du lien actif"
          value={appearance.navIndicator}
          onChange={(v) => setAppearance({ navIndicator: v })}
          options={[
            { value: "auto", label: "Actuel (fond coloré)" },
            { value: "dot", label: "Pastille pleine" },
            { value: "bar", label: "Trait fin" },
          ]}
        />
      </CardContent>
    </Card>
  );
}
