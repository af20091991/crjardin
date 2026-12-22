import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";

export const Route = createFileRoute("/_authenticated/pilot/empreinte")({
  head: () => ({
    meta: [
      { title: "Empreinte eau + carbone — Pilot Pro" },
      {
        name: "description",
        content:
          "Empreinte eau et carbone estimée par chantier, à partir des données déjà saisies.",
      },
    ],
  }),
  component: lazyRouteComponent(
    () => import("@/route-components/_authenticated/pilot.empreinte"),
    "EmpreintePage",
  ),
});
