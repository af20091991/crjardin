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
          !["chantier-photos", "client-premium", "intervention-reports", "client-plannings"].includes(bucket) ||
          !objectPath
        ) {
          return Response.json({ error: "invalid_upload" }, { status: 400 });
        }

        const maxBytes = 25 * 1024 * 1024;
        if (file.size <= 0 || file.size > maxBytes) {
          return Response.json({ error: "file_size_invalid" }, { status: 413 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (bucket === "chantier-photos") {
          if (!objectPath.startsWith(`${userId}/`)) {
            return Response.json({ error: "path_not_owned" }, { status: 403 });
          }
        } else if (bucket === "client-premium") {
          const parts = objectPath.split("/");
          const { data: client } = await supabaseAdmin
            .from("clients")
            .select("id,user_id")
            .eq("id", parts[0])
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
          if (parts.length !== 2) return Response.json({ error: "invalid_path" }, { status: 400 });
        } else if (bucket === "client-plannings") {
          const parts = objectPath.split("/");
          if (parts.length !== 2 || !/^planning-\d+\.pdf$/i.test(parts[1])) {
            return Response.json({ error: "invalid_path" }, { status: 400 });
          }
          const { data: client } = await supabaseAdmin
            .from("clients")
            .select("id,user_id")
            .eq("id", parts[0])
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
        } else {
          const parts = objectPath.split("/");
          if (parts.length !== 3 || parts[0] !== userId || !/^[0-9a-f-]{36}$/i.test(parts[1]) || !parts[2].toLowerCase().endsWith(".pdf")) {
            return Response.json({ error: "invalid_path" }, { status: 400 });
          }
          const { data: intervention } = await supabaseAdmin
            .from("interventions")
            .select("id,user_id")
            .eq("id", parts[1])
            .maybeSingle();
          if (!intervention || intervention.user_id !== userId) {
            return Response.json({ error: "intervention_not_owned" }, { status: 403 });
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
            file.type && file.type !== "application/octet-stream" ? file.type : undefined,
          );
          return Response.json(
            { path: stored.path, size: stored.size, sha256: stored.sha256 },
            { status: 201, headers: { "Cache-Control": "no-store" } },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "private_storage_error";
          if (message.includes("PP_PRIVATE_STORAGE_ROOT") || message.includes("PP_PRIVATE_STORAGE_WRITES_DISABLED")) {
            return Response.json({ error: "private_storage_unavailable" }, { status: 503 });
          }
          if (message.includes("Unsupported file extension")) {
            return Response.json({ error: "unsupported_file_type" }, { status: 415 });
          }
          if (message.includes("EEXIST")) {
            return Response.json({ error: "object_already_exists" }, { status: 409 });
          }
          return Response.json({ error: "upload_rejected" }, { status: 400 });
        }
      },
      DELETE: async ({ request }) => {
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

        let input: { bucket?: string; path?: string };
        try {
          input = (await request.json()) as { bucket?: string; path?: string };
        } catch {
          return Response.json({ error: "invalid_json" }, { status: 400 });
        }
        const bucket = input.bucket ?? "";
        const objectPath = input.path ?? "";
        if (!["chantier-photos", "client-premium", "intervention-reports", "client-plannings"].includes(bucket) || !objectPath) {
          return Response.json({ error: "invalid_path" }, { status: 400 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        if (bucket === "chantier-photos") {
          if (!objectPath.startsWith(`${userId}/`)) {
            return Response.json({ error: "path_not_owned" }, { status: 403 });
          }
        } else if (bucket === "client-premium") {
          const parts = objectPath.split("/");
          if (parts.length !== 2) return Response.json({ error: "invalid_path" }, { status: 400 });
          const { data: client } = await supabaseAdmin
            .from("clients")
            .select("id,user_id")
            .eq("id", parts[0])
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
        } else if (bucket === "client-plannings") {
          const parts = objectPath.split("/");
          if (parts.length !== 2 || !/^planning-\d+\.pdf$/i.test(parts[1])) {
            return Response.json({ error: "invalid_path" }, { status: 400 });
          }
          const { data: client } = await supabaseAdmin
            .from("clients")
            .select("id,user_id")
            .eq("id", parts[0])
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
        } else {
          const parts = objectPath.split("/");
          if (parts.length !== 3 || parts[0] !== userId || !/^[0-9a-f-]{36}$/i.test(parts[1])) {
            return Response.json({ error: "invalid_path" }, { status: 400 });
          }
          const { data: intervention } = await supabaseAdmin
            .from("interventions")
            .select("id,user_id")
            .eq("id", parts[1])
            .maybeSingle();
          if (!intervention || intervention.user_id !== userId) {
            return Response.json({ error: "intervention_not_owned" }, { status: 403 });
          }
        }

        try {
          const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
          await revokePrivateFileTokensForObject(bucket, objectPath).catch(() => undefined);
          const { removePrivateObject } = await import("@/lib/private-storage.server");
          await removePrivateObject(bucket, objectPath);
          const { error: legacyRemoveError } = await supabaseAdmin.storage.from(bucket).remove([objectPath]);
          if (legacyRemoveError) {
            console.warn("[private-storage] Legacy Supabase object cleanup deferred", {
              bucket,
              path: objectPath,
              message: legacyRemoveError.message,
            });
          }
          return Response.json({ ok: true }, { status: 200, headers: { "Cache-Control": "no-store" } });
        } catch (error) {
          const code = error && typeof error === "object" && "code" in error
            ? String((error as { code: unknown }).code)
            : "";
          const message = error instanceof Error ? error.message : "";
          if (code === "ENOENT") return Response.json({ error: "not_found" }, { status: 404 });
          if (message.includes("PP_PRIVATE_STORAGE_ROOT")) {
            return Response.json({ error: "private_storage_unavailable" }, { status: 503 });
          }
          return Response.json({ error: "delete_rejected" }, { status: 400 });
        }
      },
    },
  },
});
