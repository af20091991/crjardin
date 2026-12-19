// Sous-composants et helpers d'affichage du module SEO local (extraits de SiteWebLocalView, lot 5).
import { LoadingState as SharedLoadingState } from "@/components/pilot/LoadingState";
import { AlertCircle, Search } from "lucide-react";
import { Card } from "@/components/ui/card";
import { friendlyConnectionError } from "@/components/pilot/SiteWebGoogleConnection";
import { Metric } from "@/components/pilot/SiteWebMetric";

export function Header({
  icon: Icon,
  title,
  description,
}: {
  icon: typeof Search;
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

export function MetricCard({
  label,
  value,
  description,
}: {
  label: string;
  value: string;
  description?: string;
}) {
  return (
    <Card className="p-5">
      <Metric label={label} value={value} description={description} />
    </Card>
  );
}

export function SourceError({
  title,
  code,
  compact = false,
}: {
  title: string;
  code: string;
  compact?: boolean;
}) {
  const knownMessages: Record<string, string> = {
    no_business_account: "Aucun compte Google Business Profile accessible avec ce compte Google.",
    no_business_location: "Aucune fiche établissement Google Business Profile trouvée.",
  };
  const message = knownMessages[code] ?? friendlyConnectionError(code) ?? code;
  return (
    <div
      className={`flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 text-destructive ${
        compact ? "mt-4 p-3" : "p-4"
      }`}
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
      <div>
        <p className="text-sm font-medium">{title} indisponible</p>
        <p className="mt-1 text-xs text-muted-foreground">{message}</p>
      </div>
    </div>
  );
}

export function LoadingState() {
  return <SharedLoadingState label="Chargement des données Google…" />;
}

export function truncateLabel(value: string, maxLength = 28) {
  return value.length > maxLength ? `${value.slice(0, maxLength - 1)}…` : value;
}

export function formatPosition(value: number | undefined) {
  if (value === undefined || !Number.isFinite(Number(value)) || Number(value) <= 0) return "—";
  return Number(value).toFixed(1).replace(".", ",");
}

export function formatDateLabel(value: string) {
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR").format(parsed);
}

export function formatShortDate(value: string) {
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR", { day: "2-digit", month: "2-digit" }).format(parsed);
}

export function yearStart() {
  return `${new Date().getFullYear()}-01-01`;
}

export function yesterday() {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  return date.toISOString().slice(0, 10);
}
