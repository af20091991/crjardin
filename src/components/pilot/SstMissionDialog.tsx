import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  MISSION_STATUS_META,
  type MissionStatus,
  type SubcontractorMission,
} from "@/lib/subcontractors";
import { downloadSstMissionPdf } from "@/lib/sst-mission-pdf";

interface Props {
  mission: SubcontractorMission | null;
  subcontractorName: string;
  supplementaryNames: string[];
  onClose: () => void;
}

const dateFr = (iso: string) =>
  new Date(iso).toLocaleDateString("fr-FR", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

function Row({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value || !value.trim()) return null;
  return (
    <div className="grid grid-cols-[9rem_1fr] gap-2 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="whitespace-pre-line">{value}</dd>
    </div>
  );
}

/** Fiche détaillée d'une mission SST, ouverte depuis le calendrier. */
export function SstMissionDialog({
  mission,
  subcontractorName,
  supplementaryNames,
  onClose,
}: Props) {
  const clientQuery = useQuery({
    queryKey: ["sst-mission-client", mission?.client_id ?? null],
    enabled: !!mission?.client_id,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("clients")
        .select("name, civility, phone, email, address")
        .eq("id", mission!.client_id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  if (!mission) return null;
  const client = clientQuery.data;
  const clientName = client
    ? [client.civility?.trim(), client.name?.trim()].filter(Boolean).join(" ")
    : null;
  const clientContact = client
    ? [client.address?.trim(), client.phone?.trim(), client.email?.trim()]
        .filter(Boolean)
        .join(" · ") || null
    : null;
  const status = MISSION_STATUS_META[mission.status as MissionStatus];
  const ctx = { subcontractorName, supplementaryNames, clientName, clientContact };

  const download = async () => {
    try {
      await downloadSstMissionPdf(mission, ctx);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Échec de la génération de la fiche");
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>{mission.service_requested}</span>
            {status && <Badge className={status.tone}>{status.label}</Badge>}
          </DialogTitle>
          <DialogDescription>
            {dateFr(mission.mission_date)} · {subcontractorName}
            {supplementaryNames.length > 0 ? ` + ${supplementaryNames.join(", ")}` : ""}
          </DialogDescription>
        </DialogHeader>

        <dl className="space-y-2">
          <Row label="Client" value={clientName} />
          <Row label="Contact client" value={clientContact} />
          <Row label="Catégorie" value={mission.category} />
          <Row label="Prestation" value={mission.prestation} />
          <Row label="Objectif" value={mission.objective} />
          <Row label="Contexte" value={mission.context_notes} />
          <Row label="Consignes" value={mission.instructions} />
          <Row label="Compte rendu" value={mission.report_notes} />
          <Row label="Anomalies" value={mission.anomalies} />
          <Row label="Recommandations" value={mission.recommendations} />
          <Row
            label="Heures déclarées"
            value={mission.hours_spent != null ? `${Number(mission.hours_spent)} h` : null}
          />
          <Row
            label="Prix client"
            value={mission.client_price != null ? `${Number(mission.client_price)} €` : null}
          />
        </dl>

        <div className="flex justify-end pt-2">
          <Button onClick={() => void download()} disabled={clientQuery.isLoading}>
            <Download className="mr-1.5 h-4 w-4" />
            Télécharger la fiche PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
