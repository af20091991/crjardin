import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { apercuRoleOverride } from "@/lib/apercu";

export type AppRole = "admin" | "prestataire" | "observateur";

/** Returns the current user's highest-privilege role and whether they can edit data. */
export function useRole() {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["my-roles", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_roles")
        .select("role")
        .eq("user_id", user!.id);
      if (error) throw error;
      return (data ?? []).map((r) => r.role as AppRole);
    },
  });
  const roles = (data ?? []) as string[];
  // Aperçu « vue prestataire » : affichage avec les droits du prestataire (écritures bloquées par ailleurs).
  if (apercuRoleOverride() === "prestataire") {
    return {
      role: "prestataire" as AppRole,
      isAdmin: false,
      canEdit: true,
      canView: true,
      isLoading,
    };
  }
  const isAdminRole = roles.includes("admin");
  const isSuperLecteur = roles.includes("super_lecteur") && !isAdminRole;
  const isAdmin = isAdminRole || isSuperLecteur;
  const isPrestataire = roles.includes("prestataire");
  const role: AppRole = isAdmin ? "admin" : isPrestataire ? "prestataire" : "observateur";
  // Le super_lecteur voit l'administration mais ne peut jamais éditer.
  const canEdit = (isAdminRole || isPrestataire) && !isSuperLecteur;
  // Les observateurs disposent d’un accès de lecture à l’application complète.
  // Les mutations restent protégées par canEdit et les policies RLS.
  const canView = true;
  return { role, isAdmin, isSuperLecteur, canEdit, canView, isLoading };
}
