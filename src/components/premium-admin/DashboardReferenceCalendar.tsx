import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CalendarDays, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { listPremiumDocuments } from "@/lib/client-premium";
import { designateReferenceCalendar } from "@/lib/premium-calendar-detect";

export interface ReferenceCandidate {
  id: string;
  title: string;
  filename: string;
}

/**
 * Bouton « Utiliser comme calendrier de travaux » pour un PDF du dashboard Premium.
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
  doc: ReferenceCandidate;
  referenceDocumentId: string | null;
  referenceTitle: string | null;
}) {
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const isPdf = /\.pdf$/i.test(doc.filename);
  const visible = isPdf && doc.id !== referenceDocumentId;

  const designate = useMutation({
    mutationFn: async () => {
      // Le fichier est relu depuis la base admin (le dashboard ne connaît pas son chemin de stockage).
      const fresh = (await listPremiumDocuments(clientId)).find((d) => d.id === doc.id);
      if (!fresh) throw new Error("Document introuvable.");
      return designateReferenceCalendar(clientId, fresh, referenceDocumentId);
    },
    onSuccess: (count) => {
      toast.success(`Calendrier de travaux mis à jour : ${count} interventions repérées.`);
      setConfirmOpen(false);
      void qc.invalidateQueries({ queryKey: [...premiumKey] });
      void qc.invalidateQueries({ queryKey: ["client-premium-work-calendar", clientId] });
      void qc.invalidateQueries({ queryKey: ["client-premium", clientId] });
    },
    onError: (e) => {
      setConfirmOpen(false);
      toast.error(e instanceof Error ? e.message : "Analyse impossible");
    },
  });

  const onClick = () => {
    if (referenceDocumentId) setConfirmOpen(true);
    else designate.mutate();
  };

  if (!visible) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-8 shrink-0 px-2 text-xs"
        disabled={designate.isPending}
        onClick={onClick}
      >
        {designate.isPending ? (
          <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" />
        ) : (
          <CalendarDays className="mr-1 h-3.5 w-3.5" />
        )}
        Utiliser comme calendrier de travaux
      </Button>
      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remplacer le calendrier de référence ?</AlertDialogTitle>
            <AlertDialogDescription>
              Les interventions issues de « {referenceTitle ?? "l'ancienne référence"} » seront
              remplacées par celles de « {doc.title} ». Les interventions saisies à la main sont
              conservées.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={designate.isPending}>Annuler</AlertDialogCancel>
            <AlertDialogAction
              disabled={designate.isPending}
              onClick={(e) => {
                e.preventDefault();
                designate.mutate();
              }}
            >
              {designate.isPending && <Loader2 className="mr-2 size-4 animate-spin" />}
              Remplacer
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
