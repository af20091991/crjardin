import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";

/**
 * Largeur du module : 6xl (72rem) partout ; page Chiffre d'affaires élargie
 * sur toute la largeur disponible.
 */
function pageWidthClass(pathname: string): string {
  if (pathname === "/pilot/calendrier") return "w-full";
  if (pathname === "/pilot/ca") return "w-full";
  return "mx-auto max-w-6xl";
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
