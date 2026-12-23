import { useState, type ReactNode } from "react";
import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { PremiumDocument } from "@/lib/client-premium";
import { commitReferenceCalendar, previewReferenceCalendar } from "@/lib/premium-calendar-detect";
import type { VerifiedCalendar } from "@/lib/premium-calendar-extract";

type Doc = Pick<PremiumDocument, "id" | "title" | "filename" | "storage_path">;

/**
 * Désignation d'un calendrier de référence en deux temps : lecture complète du document,
 * puis aperçu que l'administrateur valide. Rien n'est écrit avant cette validation.
 */
export function useReferenceCalendarFlow({
  clientId,
  referenceDocumentId,
  referenceTitle,
  invalidateKeys,
}: {
  clientId: string;
  referenceDocumentId: string | null;
  referenceTitle: string | null;
  invalidateKeys: QueryKey[];
}) {
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<{ doc: Doc; preview: VerifiedCalendar } | null>(null);
  const [saving, setSaving] = useState(false);

  const start = async (doc: Doc) => {
    if (busy) return;
    setBusy(true);
    try {
      const preview = await previewReferenceCalendar(doc);
      setPending({ doc, preview });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Lecture du document impossible");
    } finally {
      setBusy(false);
    }
  };

  const save = async () => {
    if (!pending) return;
    setSaving(true);
    try {
      const count = await commitReferenceCalendar(
        clientId,
        pending.doc,
        pending.preview.items,
        referenceDocumentId,
      );
      toast.success(`Calendrier de travaux enregistré : ${count} interventions.`);
      setPending(null);
      invalidateKeys.forEach((key) => void qc.invalidateQueries({ queryKey: key }));
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Enregistrement impossible");
    } finally {
      setSaving(false);
    }
  };

  const dialog: ReactNode = pending ? (
    <Dialog open onOpenChange={(open) => !open && !saving && setPending(null)}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Aperçu du calendrier de travaux</DialogTitle>
          <DialogDescription>
            Document : « {pending.doc.title} ».{" "}
            {referenceTitle ? `Remplacera les interventions issues de « ${referenceTitle} ». ` : ""}
            Les interventions saisies à la main sont conservées.
          </DialogDescription>
        </DialogHeader>
        {pending.preview.rejectedTasks.length > 0 && (
          <p className="rounded-md bg-accent/20 p-2 text-sm">
            {pending.preview.rejectedTasks.length} tâche(s) non retrouvée(s) dans le document ont
            été écartées.
          </p>
        )}
        <p className="text-sm text-muted-foreground">
          {pending.preview.items.length} intervention(s) détectée(s).
        </p>
        <div className="max-h-[55vh] space-y-2 overflow-y-auto pr-1">
          {pending.preview.items.map((item, index) => (
            <div key={index} className="rounded-lg border bg-background p-3 text-sm">
              <p className="font-medium">
                {item.period_label}
                {item.title && item.title !== "Intervention planifiée" ? ` · ${item.title}` : ""}
              </p>
              {item.details && <p className="mt-1 text-muted-foreground">{item.details}</p>}
            </div>
          ))}
        </div>
        <DialogFooter>
          <Button variant="outline" disabled={saving} onClick={() => setPending(null)}>
            Annuler
          </Button>
          <Button disabled={saving || pending.preview.items.length === 0} onClick={save}>
            {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
            Enregistrer ce calendrier
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  ) : null;

  return { start, busy, dialog };
}
