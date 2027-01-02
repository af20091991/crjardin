import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ejumpy-transport")({
  head: () => ({ meta: [{ title: "E-Jumpy — Transport — De la graine au jardin" }] }),
  component: lazyRouteComponent(
    () => import("@/route-components/_authenticated/ejumpy-transport"),
    "EjumpyTransportPage",
  ),
});
