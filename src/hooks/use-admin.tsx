import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { apercuRoleOverride } from "@/lib/apercu";

/**
 * Administrateur, ou super_lecteur (qui voit l'administration en lecture seule).
 * isAdmin inclut super_lecteur pour l'affichage ; l'édition est bloquée par useRole().canEdit
 * et par le verrou lecture seule (lib/lecture-seule.ts) et les politiques de la base.
 */
export function useIsAdmin() {
  const { user } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["is-admin", user?.id],
    enabled: !!user,
    queryFn: async () => {
      const [admin, superLecteur] = await Promise.all([
        supabase.rpc("has_role", { _user_id: user!.id, _role: "admin" }),
        supabase.rpc("has_role", { _user_id: user!.id, _role: "super_lecteur" as never }),
      ]);
      if (admin.error) throw admin.error;
      if (superLecteur.error) throw superLecteur.error;
      return { admin: !!admin.data, superLecteur: !!superLecteur.data };
    },
  });
  // Aperçu « vue prestataire » : pas de droits administrateur affichés (le hook reste appelé à chaque rendu).
  if (apercuRoleOverride() === "prestataire")
    return { isAdmin: false, isSuperLecteur: false, isLoading: false };
  return {
    isAdmin: !!data?.admin || !!data?.superLecteur,
    isSuperLecteur: !!data?.superLecteur && !data?.admin,
    isLoading,
  };
}
