import { Readable } from "node:stream";
import { createClient } from "@supabase/supabase-js";
import { createFileRoute } from "@tanstack/react-router";

/**
 * Authenticated multipart upload bridge. Only user-owned photos and Premium
 * documents are accepted here; system buckets remain server-only.
 */
export const Route = createFileRoute("/api/private-file-upload")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const authorization = request.headers.get("authorization") ?? "";
        if (!authorization.startsWith("Bearer ")) {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        const supabaseUrl = process.env.SUPABASE_URL;
        const publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY;
        if (!supabaseUrl || !publishableKey) {
          return Response.json({ error: "auth_unavailable" }, { status: 503 });
        }

        const authClient = createClient(supabaseUrl, publishableKey, {
          auth: { persistSession: false, autoRefreshToken: false },
        });
        const accessToken = authorization.slice("Bearer ".length).trim();
        const { data: claims, error: claimsError } = await authClient.auth.getClaims(accessToken);
        const userId = claims?.claims?.sub;
        if (claimsError || typeof userId !== "string") {
          return Response.json({ error: "unauthorized" }, { status: 401 });
        }

        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "invalid_multipart" }, { status: 400 });
        }
        const bucket = String(form.get("bucket") ?? "");
        const objectPath = String(form.get("path") ?? "");
        const file = form.get("file");
        if (
          !(file instanceof File) ||
          !["chantier-photos", "client-premium"].includes(bucket) ||
          !objectPath
        ) {
          return Response.json({ error: "invalid_upload" }, { status: 400 });
        }

        const maxBytes = bucket === "client-premium" ? 25 * 1024 * 1024 : 25 * 1024 * 1024;
        if (file.size <= 0 || file.size > maxBytes) {
          return Response.json({ error: "file_size_invalid" }, { status: 413 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (bucket === "chantier-photos") {
          if (!objectPath.startsWith(`${userId}/`)) {
            return Response.json({ error: "path_not_owned" }, { status: 403 });
          }
        } else {
          const clientId = objectPath.split("/")[0];
          const { data: client } = await supabaseAdmin
            .from("clients")
            .select("id,user_id")
            .eq("id", clientId)
            .maybeSingle();
          const { data: adminRole } = await supabaseAdmin
            .from("user_roles")
            .select("role")
            .eq("user_id", userId)
            .eq("role", "admin")
            .maybeSingle();
          if (!client || (client.user_id !== userId && adminRole?.role !== "admin")) {
            return Response.json({ error: "client_not_owned" }, { status: 403 });
          }
          if (objectPath.split("/").length !== 2) {
            return Response.json({ error: "invalid_path" }, { status: 400 });
          }
        }

        const tokenDb = supabaseAdmin as unknown as {
          from: (table: string) => {
            select: (columns: string) => {
              limit: (count: number) => PromiseLike<{ error: unknown }>;
            };
          };
        };
        const { error: tokenTableError } = await tokenDb
          .from("private_file_access_tokens")
          .select("id")
          .limit(1);
        if (tokenTableError) {
          return Response.json({ error: "private_storage_unavailable" }, { status: 503 });
        }

        try {
          const { putPrivateObjectStream } = await import("@/lib/private-storage.server");
          const stream = Readable.fromWeb(file.stream() as never);
          const stored = await putPrivateObjectStream(
            bucket,
            objectPath,
            stream,
            file.type || undefined,
          );
          return Response.json(
            { path: stored.path, size: stored.size, sha256: stored.sha256 },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "private_storage_error";
          if (message.includes("PP_PRIVATE_STORAGE_ROOT")) {
            return Response.json({ error: "private_storage_unavailable" }, { status: 503 });
          }
          if (message.includes("EEXIST")) {
            return Response.json({ error: "object_already_exists" }, { status: 409 });
          }
          return Response.json({ error: "upload_rejected" }, { status: 400 });
        }
      },
    },
  },
});
