import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { isPrestatairePathAllowed, PRESTATAIRE_HOME } from "@/lib/prestataire-access";
import { apercuRoleOverride } from "@/lib/apercu";
import { isNetworkFailure, readOfflineIdentity, saveOfflineIdentity } from "@/lib/offline-identity";
import type { User } from "@supabase/supabase-js";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Réseau pas encore prêt (démarrage de l'appli mobile) : on réessaie avant de conclure. */
async function getUserWithRetry() {
  let last = await supabase.auth.getUser();
  for (let i = 0; i < 3 && last.error && !last.data.user; i++) {
    // 401/403 = session réellement invalide : inutile de réessayer.
    if (last.error.status === 401 || last.error.status === 403) break;
    await wait(600 * (i + 1));
    last = await supabase.auth.getUser();
  }
  return last;
}

async function isApprovedWithRetry(userId: string): Promise<boolean> {
  for (let i = 0; i < 4; i++) {
    const { data, error } = await supabase.rpc("is_approved", { _user_id: userId });
    if (!error) return !!data;
    await wait(600 * (i + 1));
  }
  // Erreur persistante (réseau) : on n'envoie pas à tort vers « en attente ».
  throw new Error("Connexion au serveur impossible. Vérifiez votre réseau puis réessayez.");
}

async function listRoleNames(userId: string): Promise<string[]> {
  const { data, error } = await supabase.from("user_roles").select("role").eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((r: { role: string }) => r.role);
}

export const Route = createFileRoute("/_authenticated")({
  ssr: false,
  beforeLoad: async ({ location }) => {
    const { data, error } = await getUserWithRetry();
    const onlineId = data.user && !error ? data.user.id : null;

    // Accès en ligne : vérification complète, puis mémorisation pour le mode hors connexion.
    let who: { userId: string; email: string; approved: boolean; roles: string[] } | null = null;
    if (onlineId) {
      try {
        const approved = await isApprovedWithRetry(onlineId);
        const roles = approved ? await listRoleNames(onlineId) : [];
        who = { userId: onlineId, email: data.user?.email ?? "", approved, roles };
        saveOfflineIdentity(who);
      } catch {
        // Réseau défaillant pendant la vérification : repli sur l'identité locale ci-dessous.
        who = null;
      }
    }

    // Hors connexion : l'identité mémorisée (même compte) ouvre l'application.
    if (!who) {
      const local = readOfflineIdentity();
      const networkDown = !error || isNetworkFailure(error);
      const sameAccount = !onlineId || local?.userId === onlineId;
      if (!local || !networkDown || !sameAccount) throw redirect({ to: "/auth" });
      who = {
        userId: local.userId,
        email: local.email,
        approved: local.approved,
        roles: local.roles,
      };
    }

    if (!who.approved) throw redirect({ to: "/pending" });
    if (!isPrestatairePathAllowed(location.pathname)) {
      // Aperçu « vue prestataire » : l'administrateur voit les pages comme le prestataire.
      const previewAsPrestataire = apercuRoleOverride() === "prestataire";
      if (
        previewAsPrestataire ||
        (who.roles.includes("prestataire") && !who.roles.includes("admin"))
      ) {
        throw redirect({ to: PRESTATAIRE_HOME });
      }
    }
    return { user: { id: who.userId, email: who.email } as unknown as User };
  },
  component: () => <Outlet />,
});
