import { createFileRoute } from "@tanstack/react-router";

// Point de contrôle de santé de PP — lecture seule, sans donnée métier.
//   GET /api/public/health
// Réponse : { status: "ok" | "degraded", app: "ok", database: "ok" | "error" | "timeout", checkedAt }
// Aucune clé, aucune URL de base et aucun message d'erreur interne n'est renvoyé.

const DB_TIMEOUT_MS = 3000;

async function checkDatabase(): Promise<"ok" | "error" | "timeout"> {
  const timeout = new Promise<"timeout">((resolve) =>
    setTimeout(() => resolve("timeout"), DB_TIMEOUT_MS),
  );
  const probe = (async (): Promise<"ok" | "error"> => {
    try {
      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      const { error } = await supabaseAdmin.from("app_dev_time").select("id").limit(1);
      return error ? "error" : "ok";
    } catch {
      return "error";
    }
  })();
  return Promise.race([probe, timeout]);
}

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: async () => {
        const database = await checkDatabase();
        const status = database === "ok" ? "ok" : "degraded";
        return Response.json(
          { status, app: "ok", database, checkedAt: new Date().toISOString() },
          {
            status: status === "ok" ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
          },
        );
      },
    },
  },
});
