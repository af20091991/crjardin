import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";

/**
 * Largeur du module : toute la largeur disponible (modèle de la page
 * Chiffre d'affaires), sur toutes les pages PP. Sur téléphone et tablette,
 * la largeur est déjà pleine : aucun effet sur la vue responsive.
 */
function pageWidthClass(_pathname: string): string {
  return "w-full";
}

function PilotLayout() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const title = pathname === "/pilot/calendrier" ? "Calendrier SST" : "Pilot Pro";

  return (
    <AppShell title={title}>
      <div className={pageWidthClass(pathname)}>
        <Outlet />
      </div>
    </AppShell>
  );
}

export { PilotLayout };
export default PilotLayout;
