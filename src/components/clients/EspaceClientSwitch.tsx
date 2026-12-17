import { useMutation, useQueryClient } from "@tanstack/react-query";
import { PauseCircle } from "lucide-react";
import { toast } from "sonner";
import { setEspaceClientSuspendu } from "@/lib/client-espace";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";

export function EspaceClientSwitch({
  clientId,
  suspended,
  canEdit,
}: {
  clientId: string;
  suspended: boolean;
  canEdit: boolean;
}) {
  const qc = useQueryClient();
  const toggle = useMutation({
    mutationFn: (nextSuspended: boolean) => setEspaceClientSuspendu(clientId, nextSuspended),
    onSuccess: (_data, nextSuspended) => {
      toast.success(nextSuspended ? "Espace client suspendu" : "Espace client réactivé");
      qc.invalidateQueries({ queryKey: ["client", clientId] });
      qc.invalidateQueries({ queryKey: ["clients"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Erreur"),
  });

  function onChange(active: boolean) {
    if (!active) {
      const ok = window.confirm(
        "Le client ne pourra plus accéder à son espace (classique et Premium). Aucune donnée ne sera supprimée. Continuer ?",
      );
      if (!ok) return;
    }
    toggle.mutate(!active);
  }

  return (
    <Card className="mt-3">
      <CardContent className="flex items-center justify-between gap-3 pt-6">
        <div className="flex items-center gap-2">
          <PauseCircle className="h-5 w-5 text-muted-foreground" />
          <div>
            <p className="font-medium">Espace client</p>
            <p className="text-xs text-muted-foreground">
              {suspended
                ? "Suspendu : le lien affiche « Espace suspendu ». Réactivez pour consulter la vue client."
                : "Actif : le client accède à son espace avec le lien partagé."}
            </p>
          </div>
        </div>
        <Switch
          checked={!suspended}
          disabled={!canEdit || toggle.isPending}
          onCheckedChange={onChange}
          aria-label="Espace client actif"
        />
      </CardContent>
    </Card>
  );
}
