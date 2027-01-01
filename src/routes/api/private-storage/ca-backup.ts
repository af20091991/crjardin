import { createFileRoute } from "@tanstack/react-router";
import { createClient } from "@supabase/supabase-js";
import { Readable } from "node:stream";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import type { Database } from "@/integrations/supabase/types";
import { openPrivateObject } from "@/lib/private-storage.server";

const NAME_PATTERN = /^Backup_CA_\d{4}-S\d{2}\.xlsx$/;
const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const Route = createFileRoute("/api/private-storage/ca-backup")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const name = new URL(request.url).searchParams.get("name") ?? "";
        if (!NAME_PATTERN.test(name)) {
          return Response.json({ error: "invalid file name" }, { status: 400 });
        }

        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.startsWith("Bearer ")) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }
        const token = authorization.slice(7).trim();
        if (!token) return Response.json({ error: "unauthorized" }, { status: 401 });

        const url = process.env.SUPABASE_URL;
        const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
        if (!url || !publishableKey) {
          return Response.json({ error: "authentication unavailable" }, { status: 503 });
        }
        const authClient = createClient<Database>(url, publishableKey, {
          global: { headers: { Authorization: `Bearer ${token}` } },
          auth: { storage: undefined, persistSession: false, autoRefreshToken: false },
        });
        const { data: claims, error: claimsError } = await authClient.auth.getClaims(token);
        const userId = claims?.claims?.sub;
        if (claimsError || !userId) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        const { data: allowed, error: roleError } = await (
          supabaseAdmin as unknown as {
            rpc: (
              fn: string,
              args: Record<string, unknown>,
            ) => PromiseLike<{ data: unknown; error: unknown }>;
          }
        ).rpc("has_role", { _user_id: userId, _role: "admin" });
        if (roleError)
          return Response.json({ error: "authorization unavailable" }, { status: 503 });
        if (allowed !== true) return Response.json({ error: "forbidden" }, { status: 403 });

        if (!process.env.PP_PRIVATE_STORAGE_ROOT) {
          const { data, error } = await supabaseAdmin.storage
            .from("pp-backups")
            .createSignedUrl(`ca/${name}`, 60, { download: name });
          if (error || !data?.signedUrl) {
            return Response.json({ error: "file not found" }, { status: 404 });
          }
          return Response.redirect(data.signedUrl, 302);
        }

        try {
          const opened = await openPrivateObject("pp-backups", `ca/${name}`);
          const body = Readable.toWeb(opened.stream) as ReadableStream<Uint8Array>;
          return new Response(body, {
            headers: {
              "Content-Type": CONTENT_TYPE,
              "Content-Length": String(opened.size),
              "Content-Disposition": `attachment; filename="${name}"`,
              "Cache-Control": "private, no-store",
              "X-Content-Type-Options": "nosniff",
            },
          });
        } catch {
          // Compatibilité de lecture : pendant la transition, une copie absente localement
          // peut encore être servie depuis Supabase après la même vérification admin.
          const { data, error } = await supabaseAdmin.storage
            .from("pp-backups")
            .createSignedUrl(`ca/${name}`, 60, { download: name });
          if (error || !data?.signedUrl) {
            return Response.json({ error: "file not found" }, { status: 404 });
          }
          return Response.redirect(data.signedUrl, 302);
        }
      },
    },
  },
});
