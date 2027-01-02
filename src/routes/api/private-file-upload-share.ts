import { Readable } from "node:stream";
import { createFileRoute } from "@tanstack/react-router";

/** Public share-token upload bridge for client Premium documents and photos. */
export const Route = createFileRoute("/api/private-file-upload-share")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        let form: FormData;
        try {
          form = await request.formData();
        } catch {
          return Response.json({ error: "invalid_multipart" }, { status: 400 });
        }
        const token = String(form.get("token") ?? "");
        const bucket = String(form.get("bucket") ?? "");
        const objectPath = String(form.get("path") ?? "");
        const file = form.get("file");
        if (
          !/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(token) ||
          !["chantier-photos", "client-premium"].includes(bucket) ||
          !(file instanceof File)
        ) {
          return Response.json({ error: "invalid_upload" }, { status: 400 });
        }
        if (file.size <= 0 || file.size > 15 * 1024 * 1024) {
          return Response.json({ error: "file_size_invalid" }, { status: 413 });
        }
        if (bucket === "chantier-photos" && file.type && !file.type.startsWith("image/") && file.type !== "application/octet-stream") {
          return Response.json({ error: "photo_type_invalid" }, { status: 415 });
        }

        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: client, error: clientError } = await supabaseAdmin
          .from("clients")
          .select("id,espace_client_suspendu")
          .eq("share_token", token)
          .maybeSingle();
        if (clientError || !client) return Response.json({ error: "invalid_share" }, { status: 404 });
        if (client.espace_client_suspendu) return Response.json({ error: "share_suspended" }, { status: 403 });

        const parts = objectPath.split("/");
        if (parts.length !== 2 || parts[0] !== client.id || !/^client-[a-z0-9-]+\.[a-z0-9]{2,8}$/i.test(parts[1])) {
          return Response.json({ error: "invalid_path" }, { status: 400 });
        }
        if (bucket === "client-premium") {
          const { data: premium } = await supabaseAdmin
            .from("client_premium")
            .select("enabled")
            .eq("client_id", client.id)
            .maybeSingle();
          if (!premium?.enabled) return Response.json({ error: "premium_disabled" }, { status: 403 });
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
        let input: { token?: string; bucket?: string; path?: string };
        try {
          input = (await request.json()) as { token?: string; bucket?: string; path?: string };
        } catch {
          return Response.json({ error: "invalid_json" }, { status: 400 });
        }
        const token = input.token ?? "";
        const bucket = input.bucket ?? "";
        const objectPath = input.path ?? "";
        if (!/^(?:[0-9a-f]{32}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i.test(token) || !["chantier-photos", "client-premium"].includes(bucket)) {
          return Response.json({ error: "invalid_share" }, { status: 404 });
        }
        const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
        const { data: client, error: clientError } = await supabaseAdmin
          .from("clients")
          .select("id,espace_client_suspendu")
          .eq("share_token", token)
          .maybeSingle();
        if (clientError || !client) return Response.json({ error: "invalid_share" }, { status: 404 });
        if (client.espace_client_suspendu) return Response.json({ error: "share_suspended" }, { status: 403 });
        const parts = objectPath.split("/");
        if (parts.length !== 2 || parts[0] !== client.id || !/^client-[a-z0-9-]+\.[a-z0-9]{2,8}$/i.test(parts[1])) {
          return Response.json({ error: "invalid_path" }, { status: 400 });
        }
        let referenceChecks: Array<{ data: unknown | null; error: unknown }>;
        if (bucket === "client-premium") {
          const messageDb = supabaseAdmin as unknown as {
            from: (table: string) => {
              select: (columns: string) => {
                eq: (column: string, value: string) => {
                  limit: (count: number) => {
                    maybeSingle: () => PromiseLike<{ data: unknown | null; error: unknown }>;
                  };
                };
              };
            };
          };
          const [documentRef, messageRef] = await Promise.all([
            supabaseAdmin.from("client_premium_documents").select("id").eq("storage_path", objectPath).limit(1).maybeSingle(),
            messageDb.from("client_messages").select("id").eq("attachment_path", objectPath).limit(1).maybeSingle(),
          ]);
          referenceChecks = [documentRef, messageRef];
        } else {
          referenceChecks = await Promise.all([
            supabaseAdmin.from("intervention_photos").select("id").eq("storage_path", objectPath).limit(1).maybeSingle(),
            supabaseAdmin.from("worksite_sheets").select("id").contains("photos", [objectPath]).limit(1).maybeSingle(),
          ]);
        }
        if (referenceChecks.some((check) => check.error)) {
          return Response.json({ error: "reference_check_failed" }, { status: 503 });
        }
        if (referenceChecks.some((check) => check.data)) {
          return Response.json({ error: "file_already_referenced" }, { status: 409 });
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
