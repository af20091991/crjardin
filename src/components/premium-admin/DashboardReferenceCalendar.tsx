import { CalendarDays, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useReferenceCalendarFlow } from "@/components/premium-admin/ReferenceCalendarFlow";
import { listPremiumDocuments, type PremiumDocument } from "@/lib/client-premium";
import { toast } from "sonner";

type Candidate = Pick<PremiumDocument, "id" | "title" | "filename">;

/**
 * Bouton « Utiliser comme calendrier de travaux » pour un PDF (ou Word / texte) du dashboard Premium.
 * Réservé à l'administrateur : le parent ne le rend que si canEdit est vrai.
 */
export function DashboardReferenceButton({
  clientId,
  premiumKey,
  doc,
  referenceDocumentId,
  referenceTitle,
}: {
  clientId: string;
  premiumKey: readonly unknown[];
  doc: Candidate;
  referenceDocumentId: string | null;
  referenceTitle: string | null;
}) {
  const flow = useReferenceCalendarFlow({
    clientId,
    referenceDocumentId,
    referenceTitle,
    invalidateKeys: [
      [...premiumKey],
      ["client-premium-work-calendar", clientId],
      ["client-premium", clientId],
    ],
  });

  if (doc.id === referenceDocumentId) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 shrink-0 px-2 text-xs"
        disabled={flow.busy}
        onClick={async () => {
          // Le dashboard ne connaît pas le chemin de stockage : on relit le document côté admin.
          const fresh = (await listPremiumDocuments(clientId)).find((d) => d.id === doc.id);
          if (fresh) await flow.start(fresh);
          else toast.error("Document introuvable.");
        }}
      >
        {flow.busy ? (
          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
        ) : (
          <CalendarDays className="mr-1 h-3.5 w-3.5" />
        )}
        {flow.busy ? "Lecture…" : "Utiliser comme calendrier de travaux"}
      </Button>
      {flow.dialog}
    </>
  );
}
