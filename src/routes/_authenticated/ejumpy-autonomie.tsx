import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ejumpy-autonomie")({
  head: () => ({ meta: [{ title: "E-Jumpy — Autonomie — De la graine au jardin" }] }),
  component: lazyRouteComponent(
    () => import("@/route-components/_authenticated/ejumpy-autonomie"),
    "EjumpyAutonomiePage",
  ),
});
