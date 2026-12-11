import { jsPDF } from "jspdf";
import {
  MISSION_STATUS_META,
  type MissionStatus,
  type SubcontractorMission,
} from "@/lib/subcontractors";

export interface SstMissionPdfContext {
  subcontractorName: string;
  supplementaryNames: string[];
  clientName: string | null;
  clientContact: string | null;
}

const GREEN: [number, number, number] = [76, 138, 47];
const DARK: [number, number, number] = [45, 55, 40];
const LIGHT: [number, number, number] = [240, 244, 236];

const dateFr = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString("fr-FR", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "—";
const money = (value: number | null | undefined) =>
  value == null
    ? "—"
    : `${Number(value).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;

/** Fiche complète d'une mission SST, générée dans le navigateur (aucun appel réseau). */
export function createSstMissionPdf(
  mission: SubcontractorMission,
  ctx: SstMissionPdfContext,
): Blob {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 16;
  const contentW = pageW - margin * 2;
  let y = margin;

  const ensureSpace = (height: number) => {
    if (y + height > pageH - margin - 8) {
      doc.addPage();
      y = margin;
    }
  };
  const section = (title: string) => {
    ensureSpace(14);
    doc.setFillColor(...LIGHT);
    doc.roundedRect(margin, y - 1, contentW, 9, 1.5, 1.5, "F");
    doc.setTextColor(...GREEN);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text(title, margin + 3, y + 5.5);
    y += 13;
    doc.setTextColor(...DARK);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10.5);
  };
  const line = (label: string, value: string | null | undefined) => {
    const text = value?.toString().trim() || "—";
    doc.setFont("helvetica", "bold");
    const labelText = `${label} : `;
    const labelW = doc.getTextWidth(labelText);
    doc.setFont("helvetica", "normal");
    const lines = doc.splitTextToSize(text, contentW - labelW) as string[];
    ensureSpace(Math.max(lines.length, 1) * 5.4 + 1);
    doc.setFont("helvetica", "bold");
    doc.text(labelText, margin, y);
    doc.setFont("helvetica", "normal");
    doc.text(lines, margin + labelW, y);
    y += Math.max(lines.length, 1) * 5.4 + 1;
  };
  const block = (value: string | null | undefined) => {
    const text = value?.trim();
    if (!text) return;
    const lines = doc.splitTextToSize(text, contentW) as string[];
    ensureSpace(lines.length * 5.4 + 2);
    doc.text(lines, margin, y);
    y += lines.length * 5.4 + 2;
  };

  // En-tête
  doc.setTextColor(...GREEN);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.text("Fiche mission SST", margin, y + 6);
  doc.setTextColor(...DARK);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text(`${mission.service_requested} · ${dateFr(mission.mission_date)}`, margin, y + 12);
  y += 20;

  const statusLabel = MISSION_STATUS_META[mission.status as MissionStatus]?.label ?? mission.status;

  section("Mission");
  line("Prestation demandée", mission.service_requested);
  line("Date", dateFr(mission.mission_date));
  line("Statut", statusLabel);
  line("Catégorie", mission.category);
  line("Prestation", mission.prestation);
  line("Type de sous-traitance", mission.sst_mode);
  line("Autonomie", mission.autonomy);
  y += 2;

  section("Intervenants");
  line("Prestataire principal", ctx.subcontractorName);
  line("Prestataires supplémentaires", ctx.supplementaryNames.join(", ") || null);
  y += 2;

  section("Client");
  line("Nom", ctx.clientName);
  line("Contact", ctx.clientContact);
  y += 2;

  section("Objectif et consignes");
  line("Objectif", mission.objective);
  line("Contexte", mission.context_notes);
  doc.setFont("helvetica", "bold");
  ensureSpace(7);
  doc.text("Consignes :", margin, y);
  y += 5.5;
  block(mission.instructions ?? "—");
  y += 2;

  section("Suivi et bilan");
  line("Heures déclarées", mission.hours_spent != null ? `${Number(mission.hours_spent)} h` : null);
  line(
    "Heures économisées",
    mission.hours_saved != null ? `${Number(mission.hours_saved)} h` : null,
  );
  line("Note interne", mission.internal_rating != null ? `${mission.internal_rating} / 5` : null);
  line("Parallèle à un autre chantier", mission.parallel_worksite);
  doc.setFont("helvetica", "bold");
  ensureSpace(7);
  doc.text("Compte rendu :", margin, y);
  y += 5.5;
  block(mission.report_notes ?? "—");
  doc.setFont("helvetica", "bold");
  ensureSpace(7);
  doc.text("Anomalies :", margin, y);
  y += 5.5;
  block(mission.anomalies ?? "—");
  doc.setFont("helvetica", "bold");
  ensureSpace(7);
  doc.text("Recommandations :", margin, y);
  y += 5.5;
  block(mission.recommendations ?? "—");
  y += 2;

  section("Montants");
  line("Prix client", money(mission.client_price));
  line("Prix convenu avec le prestataire", money(mission.agreed_price));
  line("Montant facturé", money(mission.invoiced_amount));
  line("Référence facture", mission.invoice_ref);
  line("Mode de paiement", mission.payment_method);

  return doc.output("blob") as Blob;
}

export function downloadSstMissionPdf(
  mission: SubcontractorMission,
  ctx: SstMissionPdfContext,
): void {
  const blob = createSstMissionPdf(mission, ctx);
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  const dateSafe = (mission.mission_date ?? "").slice(0, 10);
  const name = ["Fiche mission SST", ctx.clientName?.trim(), dateSafe].filter(Boolean).join(" ");
  link.download =
    name
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "Fiche mission SST";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
