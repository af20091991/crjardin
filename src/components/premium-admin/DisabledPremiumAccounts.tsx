import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { PauseCircle } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { setClientPremiumEnabled } from "@/lib/client-premium";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

type DisabledPremiumRow = {
  client_id: string;
  updated_at: string | null;
  clients: { name: string } | null;
};

export function useDisabledPremiumAccounts(enabled: boolean) {
  return useQuery({
    queryKey: ["client-premium-disabled"],
    enabled,
    queryFn: async (): Promise<DisabledPremiumRow[]> => {
      const { data, error } = await supabase
        .from("client_premium")
        .select("client_id, updated_at, clients(name)")
        .eq("enabled", false)
        .order("updated_at", { ascending: false });
      if (error) throw new Error(`Impossible de charger les espaces désactivés : ${error.message}`);
      return (data ?? []) as unknown as DisabledPremiumRow[];
    },
  });
}

export function DisabledPremiumAccounts({ rows }: { rows: DisabledPremiumRow[] }) {
  const qc = useQueryClient();
  const reactivate = useMutation({
    mutationFn: (clientId: string) => setClientPremiumEnabled(clientId, true),
    onSuccess: () => {
      toast.success("Espace Premium réactivé");
      qc.invalidateQueries({ queryKey: ["client-premium-disabled"] });
      qc.invalidateQueries({ queryKey: ["client-premium-enabled"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Réactivation impossible"),
  });

  if (rows.length === 0) return null;

  return (
    <Card>
      <CardContent className="space-y-3 pt-6">
        <div className="flex items-center gap-2">
          <PauseCircle className="h-5 w-5 text-muted-foreground" />
          <h2 className="font-medium">Espaces Premium désactivés</h2>
          <Badge variant="secondary">{rows.length}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          L'accès client est suspendu. Les données sont conservées et la réactivation est immédiate.
        </p>
        <ul className="divide-y">
          {rows.map((row) => (
            <li
              key={row.client_id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div>
                <p className="font-medium">{row.clients?.name ?? "Client sans nom"}</p>
                <p className="text-xs text-muted-foreground">
                  Désactivé
                  {row.updated_at
                    ? ` le ${new Date(row.updated_at).toLocaleDateString("fr-FR")}`
                    : ""}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                disabled={reactivate.isPending}
                onClick={() => reactivate.mutate(row.client_id)}
              >
                Réactiver
              </Button>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
