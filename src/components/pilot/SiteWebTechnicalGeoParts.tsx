// Sous-composants et helpers d'affichage du module Technique & GEO (extraits de SiteWebTechnicalGeo, lot 5).
import { formatCount as formatNumber } from "@/lib/format-utils";
import { AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { Card } from "@/components/ui/card";

export function Score({ label, value }: { label: string; value: number | null }) {
  return (
    <div className="rounded-lg border border-border/70 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-xl font-semibold tabular-nums">
        {value == null ? "—" : `${value}/100`}
      </p>
    </div>
  );
}

export function Vital({
  label,
  value,
  unit,
  good,
  poor,
  decimals = 0,
}: {
  label: string;
  value: number | null;
  unit: string;
  good: number;
  poor: number;
  decimals?: number;
}) {
  const state =
    value == null ? "unavailable" : value <= good ? "good" : value <= poor ? "needs-work" : "poor";
  const statusLabel =
    state === "good"
      ? "Bon"
      : state === "needs-work"
        ? "À améliorer"
        : state === "poor"
          ? "Insuffisant"
          : "Indisponible";
  const formatted =
    value == null
      ? "—"
      : decimals
        ? value.toFixed(decimals).replace(".", ",")
        : formatNumber(Math.round(value));
  return (
    <div className="rounded-lg border border-border/70 p-3">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-lg font-semibold tabular-nums">
        {formatted}
        {value == null || unit === "" ? "" : ` ${unit}`}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">{statusLabel}</p>
    </div>
  );
}

export function LabValue({
  label,
  value,
  unit,
  decimals = 0,
}: {
  label: string;
  value: number | null;
  unit: string;
  decimals?: number;
}) {
  const formatted =
    value == null
      ? "—"
      : decimals
        ? value.toFixed(decimals).replace(".", ",")
        : formatNumber(Math.round(value));
  return (
    <div>
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm font-medium tabular-nums">
        {formatted}
        {value == null || unit === "" ? "" : ` ${unit}`}
      </p>
    </div>
  );
}

export function CheckRow({
  label,
  value,
  good,
}: {
  label: string;
  value: string | null;
  good: boolean | null;
}) {
  const icon =
    value == null ? (
      <Info className="h-4 w-4 text-muted-foreground" />
    ) : good ? (
      <CheckCircle2 className="h-4 w-4 text-primary" />
    ) : (
      <AlertTriangle className="h-4 w-4 text-muted-foreground" />
    );
  return (
    <div className="flex min-w-0 items-start gap-2 rounded-lg border border-border/60 p-3">
      <span className="mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-1 break-words text-sm">{value ?? "Indisponible"}</p>
      </div>
    </div>
  );
}

export function ErrorNotice({ message }: { message: string }) {
  return <Card className="border-destructive/30 p-4 text-sm text-destructive">{message}</Card>;
}

export function EmptyMessage({ message }: { message: string }) {
  return <p className="py-5 text-sm text-muted-foreground">{message}</p>;
}

export function safeHttpUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export function translateFieldCategory(value: string | null) {
  if (value === "FAST") return "Bonne";
  if (value === "AVERAGE") return "À améliorer";
  if (value === "SLOW") return "Mauvaise";
  return value ?? "Non fournie";
}

export function daysAgo(days: number) {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - days);
  return date.toISOString().slice(0, 10);
}

export function yesterday() {
  const date = new Date();
  date.setUTCDate(date.getUTCDate() - 1);
  return date.toISOString().slice(0, 10);
}

export function formatDateTime(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short" }).format(date);
}
