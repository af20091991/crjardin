import { useMemo } from "react";
import { usePilotData } from "@/components/pilot/usePilotData";
import { useQuery } from "@tanstack/react-query";
import {
  computeKpis,
  monthlySeries,
  clientStatsWithHours,
  fetchConfirmedHoursByClient,
  MONTHS,
  formatEuro,
  DEFAULT_SETTINGS,
} from "@/lib/pilot";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { FileDown, FileSpreadsheet } from "lucide-react";
import { toast } from "sonner";
import { entriesForMode } from "@/lib/pilot-realized";
import { listChargeRows } from "@/lib/pilot-charges";
import { usePilotMode, usePilotPeriod } from "@/lib/pilot-mode";
import { formatPercent } from "@/lib/format-utils";

/** Exports dirigeant (PDF / Excel) — intégrés aux Paramètres PP. */
export function ReportsCard() {
  const { entries, charges, settings } = usePilotData();
  const { mode } = usePilotMode();
  const { period } = usePilotPeriod();
  const year = new Date().getFullYear();
  const set = settings.data ?? { user_id: "", ...DEFAULT_SETTINGS };
  const realEntries = useMemo(
    () => entriesForMode(entries.data ?? [], mode, undefined, period),
    [entries.data, mode, period],
  );
  const confirmed = useQuery({
    queryKey: ["confirmed-hours-by-client", year],
    queryFn: () => fetchConfirmedHoursByClient(year),
  });
  const caChargeRows = useQuery({
    queryKey: ["pilot-charge-rows"],
    queryFn: listChargeRows,
  });
  const k = useMemo(
    () =>
      computeKpis({
        entries: entries.data ?? [],
        charges: charges.data ?? [],
        caCharges: caChargeRows.data ?? [],
        settings: set,
        year,
        month: new Date().getMonth(),
        confirmedHoursByClient: confirmed.data,
        mode,
        period,
      }),
    [entries.data, charges.data, caChargeRows.data, set, year, confirmed.data, mode, period],
  );
  const series = useMemo(
    () => monthlySeries(entries.data ?? [], year, { mode, period }),
    [entries.data, year, mode, period],
  );
  const cstats = useMemo(
    () => clientStatsWithHours(realEntries, year, confirmed.data),
    [realEntries, year, confirmed.data],
  );

  async function exportPdf() {
    try {
      const { jsPDF } = await import("jspdf");
      const doc = new jsPDF();
      doc.setFontSize(18);
      doc.text(`Rapport dirigeant — ${year}`, 14, 20);
      doc.setFontSize(11);
      const lines = [
        `CA annuel HT : ${formatEuro(k.caYear)}`,
        `Benefice estime : ${formatEuro(k.benefice)} (marge ${formatPercent(k.marge)})`,
        `Charges annuelles : ${formatEuro(k.chargesYear)}`,
        `Projection fin d'annee : ${formatEuro(k.projection)}`,
        `Objectif : ${k.target > 0 ? `${formatEuro(k.target)} (${formatPercent(k.objectifPct)})` : "non defini"}`,
        `TJM reel : ${formatEuro(k.tjm)}`,
        `Taux horaire vendu : ${k.tauxHoraireVendu > 0 ? `${formatEuro(k.tauxHoraireVendu)}/h` : "n/a"}`,
        `Taux horaire reel : ${k.tauxHoraireReel > 0 ? `${formatEuro(k.tauxHoraireReel)}/h` : "n/a"}`,
        `Panier moyen : ${formatEuro(k.panierMoyen)} - ${k.nbEntries} interventions`,
      ];
      let yy = 34;
      lines.forEach((l) => {
        doc.text(l, 14, yy);
        yy += 8;
      });
      yy += 4;
      doc.setFontSize(13);
      doc.text("CA mensuel", 14, yy);
      yy += 8;
      doc.setFontSize(10);
      series.forEach((s, i) => {
        if (s.current) {
          doc.text(`${MONTHS[i]} : ${formatEuro(s.current)}`, 14, yy);
          yy += 6;
        }
      });
      doc.save(`rapport-pilot-${year}.pdf`);
    } catch {
      toast.error("Erreur PDF");
    }
  }

  async function exportXlsx() {
    try {
      const XLSX = await import("xlsx");
      const wb = XLSX.utils.book_new();
      const kpi = [
        { Indicateur: "CA annuel HT", Valeur: k.caYear },
        { Indicateur: "Charges", Valeur: k.chargesYear },
        { Indicateur: "Benefice", Valeur: k.benefice },
        { Indicateur: "Marge %", Valeur: Math.round(k.marge) },
        { Indicateur: "Projection", Valeur: Math.round(k.projection) },
      ];
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(kpi), "Synthese");
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          series.map((s, i) => ({
            Mois: MONTHS[i],
            [`${year}`]: s.current,
            [`${year - 1}`]: s.previous,
          })),
        ),
        "CA mensuel",
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(
          cstats.map((c) => ({
            Client: c.name,
            CA: Math.round(c.ca),
            "Part %": Math.round(c.share),
            Categorie: c.abc,
          })),
        ),
        "Clients",
      );
      XLSX.writeFile(wb, `rapport-pilot-${year}.xlsx`);
    } catch {
      toast.error("Erreur Excel");
    }
  }

  return (
    <div className="space-y-4">
      <h3 className="font-serif text-lg font-semibold">Rapports</h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card>
          <CardContent className="space-y-3 pt-6">
            <h4 className="font-medium">Rapport dirigeant (PDF)</h4>
            <p className="text-sm text-muted-foreground">
              Synthese des indicateurs cles et du CA mensuel pour {year}.
            </p>
            <Button onClick={exportPdf}>
              <FileDown className="mr-1.5 h-4 w-4" />
              Generer le PDF
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="space-y-3 pt-6">
            <h4 className="font-medium">Export Excel</h4>
            <p className="text-sm text-muted-foreground">
              Synthese, CA mensuel et rentabilite clients en tableur.
            </p>
            <Button variant="outline" onClick={exportXlsx}>
              <FileSpreadsheet className="mr-1.5 h-4 w-4" />
              Generer l'Excel
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
