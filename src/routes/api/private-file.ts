import { Readable } from "node:stream";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Capability-based private download endpoint.
 * The opaque token is the authorization; filesystem paths are never accepted
 * from the request and are never returned to the browser.
 */
export const Route = createFileRoute("/api/private-file")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const token = new URL(request.url).searchParams.get("token") ?? "";
        if (!token) return new Response("Lien invalide", { status: 404 });

        try {
          const { resolvePrivateFileToken } = await import("@/lib/private-file-access.server");
          const { openPrivateObject } = await import("@/lib/private-storage.server");
          const capability = await resolvePrivateFileToken(token);
          const file = await openPrivateObject(capability.bucket, capability.object_path);
          const filename = capability.object_path.split("/").pop() ?? "document";
          const body = Readable.toWeb(file.stream) as ReadableStream<Uint8Array>;

          return new Response(body, {
            status: 200,
            headers: {
              "Content-Type": file.contentType ?? "application/octet-stream",
              "Content-Length": String(file.size),
              "Content-Disposition": `${file.contentType?.startsWith("image/") ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(filename)}`,
              "Cache-Control": "private, no-store, max-age=0",
              "X-Content-Type-Options": "nosniff",
              "Content-Security-Policy": "sandbox",
              "Referrer-Policy": "no-referrer",
            },
          });
        } catch {
          // Do not distinguish unknown, expired, revoked or missing-file tokens.
          return new Response("Lien invalide ou expiré", { status: 404 });
        }
      },
    },
  },
});
