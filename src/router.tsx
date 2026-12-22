import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { RouteErrorBoundary } from "./components/RouteErrorBoundary";
import { RoutePending } from "./components/RoutePending";
import { attachOfflineCache } from "./lib/offline-cache";
import { startOutboxSync } from "./lib/offline-outbox";
import { installOfflineSimulation } from "./lib/offline-simulation";

export const getRouter = () => {
  // networkMode "always" : sur mobile, navigator.onLine peut être faux au démarrage de l'appli et
  // mettre toutes les requêtes en pause tant qu'elle n'est pas rouverte.
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: {
        networkMode: "always",
        retry: 2,
        retryDelay: (attempt) => Math.min(800 * 2 ** attempt, 4000),
        refetchOnReconnect: "always",
      },
      mutations: { networkMode: "always" },
    },
  });

  // Mode hors ligne simulé (test) : n'agit que si l'utilisateur l'a activé.
  installOfflineSimulation();

  // Cache de lecture hors ligne (asynchrone, non bloquant).
  void attachOfflineCache(queryClient);
  startOutboxSync();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreload: "intent",
    defaultPreloadStaleTime: 0,
    defaultPendingComponent: RoutePending,
    defaultErrorComponent: ({ error, reset }) => <RouteErrorBoundary error={error} reset={reset} />,
  });

  return router;
};
