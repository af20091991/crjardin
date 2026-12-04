import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  useAppearance,
  type EuroFormat,
  type HoursFormat,
  type PercentFormat,
  type WeekStart,
} from "@/lib/appearance";
import { SegRow } from "@/components/settings/SettingRows";

/** Formats d'affichage : premier jour de la semaine, montants, heures et pourcentages. */
export function FormatsSettingsCard() {
  const { appearance: a, setAppearance } = useAppearance();
  return (
    <Card>
      <CardHeader>
        <CardTitle className="font-serif text-base">Formats d'affichage</CardTitle>
      </CardHeader>
      <CardContent className="space-y-6">
        <SegRow<WeekStart>
          label="Premier jour de la semaine"
          hint="Vues calendrier et planning."
          value={a.weekStart}
          onChange={(v) => setAppearance({ weekStart: v })}
          options={[
            { value: "auto", label: "Par défaut" },
            { value: "monday", label: "Lundi" },
            { value: "sunday", label: "Dimanche" },
          ]}
        />
        <SegRow<EuroFormat>
          label="Montants"
          hint="Exemple : 80 400 € ou 80,4 k€."
          value={a.euroFormat}
          onChange={(v) => setAppearance({ euroFormat: v })}
          options={[
            { value: "normal", label: "Normal" },
            { value: "compact", label: "Compact" },
          ]}
        />
        <SegRow<HoursFormat>
          label="Heures"
          hint="Exemple : 533,3 h ou 533 h."
          value={a.hoursFormat}
          onChange={(v) => setAppearance({ hoursFormat: v })}
          options={[
            { value: "decimal", label: "Décimales" },
            { value: "integer", label: "Entières" },
          ]}
        />
        <SegRow<PercentFormat>
          label="Pourcentages"
          hint="Exemple : 34,2 % ou 34 %."
          value={a.percentFormat}
          onChange={(v) => setAppearance({ percentFormat: v })}
          options={[
            { value: "decimal", label: "Décimales" },
            { value: "integer", label: "Entiers" },
          ]}
        />
      </CardContent>
    </Card>
  );
}
