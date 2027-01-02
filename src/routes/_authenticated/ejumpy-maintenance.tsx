import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ejumpy-maintenance")({
  head: () => ({ meta: [{ title: "E-Jumpy — Maintenance — De la graine au jardin" }] }),
  component: lazyRouteComponent(
    () => import("@/route-components/_authenticated/ejumpy-maintenance"),
    "EjumpyMaintenancePage",
  ),
});
