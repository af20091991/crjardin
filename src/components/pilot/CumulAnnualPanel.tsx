import { useMemo } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAnalytics } from "@/lib/pilot-analytics";
import { formatEuro } from "@/lib/pilot";
import { usePilotPeriod } from "@/lib/pilot-mode";
import { PERIOD_LABELS } from "@/lib/pilot-realized";

/**
 * Cumul « Toutes les années » : une ligne par exercice (du plus ancien au plus récent)
 * puis le total depuis la création. Les valeurs viennent du moteur analytique, qui
 * charge déjà tout l'historique et respecte le périmètre « à date » / « exercice complet ».
 */
export function CumulAnnualPanel({ note }: { note?: string }) {
  const { snapshot, isLoading } = useAnalytics();
  const { period } = usePilotPeriod();

  const rows = useMemo(
    () => [...(snapshot?.annual ?? [])].sort((a, b) => a.year - b.year),
    [snapshot],
  );

  const total = useMemo(
    () =>
      rows.reduce(
        (t, r) => ({
          caHt: t.caHt + r.caHt,
          charges: t.charges + r.charges,
          remuneration: t.remuneration + r.remuneration,
          beneficeBrut: t.beneficeBrut + r.beneficeBrut,
          investissements: t.investissements + r.investissements,
          resultatApresInvestissements:
            t.resultatApresInvestissements + r.resultatApresInvestissements,
          heuresVendues: t.heuresVendues + r.heuresVendues,
        }),
        {
          caHt: 0,
          charges: 0,
          remuneration: 0,
          beneficeBrut: 0,
          investissements: 0,
          resultatApresInvestissements: 0,
          heuresVendues: 0,
        },
      ),
    [rows],
  );

  // Marge non calculable sans charges enregistrées (sinon 100 % affiché à tort).
  const pct = (benefice: number, ca: number, charges: number) =>
    ca > 0 && charges > 0
      ? `${((benefice / ca) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`
      : "—";

  return (
    <Card>
      <CardHeader className="pb-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-base">Toutes les années — depuis la création</CardTitle>
          <Badge variant="outline">{PERIOD_LABELS[period]}</Badge>
        </div>
        {note && <p className="text-xs text-muted-foreground">{note}</p>}
      </CardHeader>
      <CardContent className="overflow-x-auto">
        {isLoading && !snapshot ? (
          <p className="text-sm text-muted-foreground">Chargement des exercices…</p>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">Aucune donnée enregistrée.</p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Exercice</TableHead>
                <TableHead className="text-right">CA HT</TableHead>
                <TableHead className="text-right">Charges</TableHead>
                <TableHead className="text-right">Rémunération</TableHead>
                <TableHead className="text-right">Bénéfice brut</TableHead>
                <TableHead className="text-right">Marge</TableHead>
                <TableHead className="text-right">Investissements</TableHead>
                <TableHead className="text-right">Après investissements</TableHead>
                <TableHead className="text-right">Heures vendues</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.year}>
                  <TableCell className="font-medium">{r.year}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatEuro(r.caHt)}</TableCell>
                  <TableCell className="text-right tabular-nums">{formatEuro(r.charges)}</TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatEuro(r.remuneration)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatEuro(r.beneficeBrut)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {pct(r.beneficeBrut, r.caHt, r.charges)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatEuro(r.investissements)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {formatEuro(r.resultatApresInvestissements)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {r.heuresVendues.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h
                  </TableCell>
                </TableRow>
              ))}
              <TableRow className="border-t-2 font-semibold">
                <TableCell>Total</TableCell>
                <TableCell className="text-right tabular-nums">{formatEuro(total.caHt)}</TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatEuro(total.charges)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatEuro(total.remuneration)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatEuro(total.beneficeBrut)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {pct(total.beneficeBrut, total.caHt, total.charges)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatEuro(total.investissements)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {formatEuro(total.resultatApresInvestissements)}
                </TableCell>
                <TableCell className="text-right tabular-nums">
                  {total.heuresVendues.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} h
                </TableCell>
              </TableRow>
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}
