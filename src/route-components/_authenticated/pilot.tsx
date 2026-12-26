import { createFileRoute, Outlet, useRouterState } from "@tanstack/react-router";
import { AppShell } from "@/components/AppShell";

/**
 * Largeur du module : 6xl (72rem) partout ; page Chiffre d'affaires élargie
 * pour occuper 80 % de l'espace libre de part et d'autre (marges réduites à 10 %).
 */
function pageWidthClass(pathname: string): string {
  if (pathname === "/pilot/calendrier") return "w-full";
  if (pathname === "/pilot/ca") return "mx-auto max-w-[calc(72rem+0.8*(100vw-72rem))]";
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
