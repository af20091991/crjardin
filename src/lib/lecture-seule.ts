import { supabase } from "@/integrations/supabase/client";

/**
 * Mode « lecture seule » (rôle super_lecteur).
 * Verrou côté navigateur : toute requête d'écriture vers l'API (REST, fonctions, Storage) est bloquée.
 * Le verrou principal reste côté base (politiques RESTRICTIVE du rôle super_lecteur).
 */
const READ_RPC = /^(get_|has_|is_|list_|can_|check_|log_viewer_access$)/;
const LECTURE_SEULE_HEADER = "x-lecture-seule";

let readOnly = false;
let installed = false;

export function setLectureSeule(on: boolean) {
  readOnly = on;
}

export function isLectureSeule(): boolean {
  return readOnly;
}

function requestUrl(input: RequestInfo | URL): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  return input.url;
}

function requestMethod(input: RequestInfo | URL, init?: RequestInit): string {
  if (init?.method) return init.method.toUpperCase();
  if (input instanceof Request) return input.method.toUpperCase();
  return "GET";
}

function blockedResponse(): Response {
  return new Response(
    JSON.stringify({
      message: "Mode lecture seule : aucune modification n'est enregistrée.",
      code: "LECTURE_SEULE",
    }),
    { status: 403, headers: { "content-type": "application/json" } },
  );
}

/** À appeler une fois au démarrage. Sans effet tant que le mode lecture seule n'est pas activé. */
export function installLectureSeuleGuard() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const originalFetch = window.fetch.bind(window);

  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    if (!readOnly) return originalFetch(input, init);

    const url = requestUrl(input);
    const method = requestMethod(input, init);
    const isWrite = method !== "GET" && method !== "HEAD";

    if (url.includes("/rest/v1/") && isWrite) {
      const rpc = url.match(/\/rest\/v1\/rpc\/([a-zA-Z0-9_]+)/);
      if (!(rpc && READ_RPC.test(rpc[1]))) return Promise.resolve(blockedResponse());
    }
    // Les fonctions Edge utilisent la clé de service (elles contournent la RLS) : appels bloqués.
    if (url.includes("/functions/v1/")) return Promise.resolve(blockedResponse());
    if (url.includes("/storage/v1/") && isWrite) return Promise.resolve(blockedResponse());

    const headers = new Headers(
      init?.headers ?? (input instanceof Request ? input.headers : undefined),
    );
    headers.set(LECTURE_SEULE_HEADER, "1");
    return originalFetch(input, { ...init, headers });
  };
}

/** Journalise une consultation (appelé à chaque changement de page). Erreurs ignorées : jamais bloquant. */
export async function logViewerAccess(surface: string, entityType?: string, entityId?: string) {
  try {
    // La fonction log_viewer_access est récente : le type généré ne la connaît pas encore.
    await supabase.rpc(
      "log_viewer_access" as never,
      {
        p_surface: surface,
        p_entity_type: entityType ?? null,
        p_entity_id: entityId ?? null,
      } as never,
    );
  } catch {
    // Journal indisponible : la consultation reste possible.
  }
}
