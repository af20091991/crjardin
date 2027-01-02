import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/ejumpy-trajectoire")({
  head: () => ({ meta: [{ title: "E-Jumpy — Trajectoire — De la graine au jardin" }] }),
  component: lazyRouteComponent(
    () => import("@/route-components/_authenticated/ejumpy-trajectoire"),
    "EjumpyTrajectoirePage",
  ),
});
