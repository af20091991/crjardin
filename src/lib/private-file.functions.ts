import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const BUCKETS = new Set([
  "chantier-photos",
  "client-premium",
  "intervention-reports",
  "client-plannings",
  "ap-orders",
  "pp-backups",
]);

type DbQuery = {
  eq: (column: string, value: string) => DbQuery;
  contains: (column: string, value: unknown) => DbQuery;
  limit: (count: number) => DbQuery;
  maybeSingle: () => PromiseLike<{ data: Record<string, unknown> | null; error: unknown }>;
};
type AdminDb = {
  from: (table: string) => { select: (columns: string) => DbQuery };
  storage: {
    from: (bucket: string) => {
      createSignedUrl: (
        path: string,
        expiresIn: number,
      ) => PromiseLike<{ data: { signedUrl: string } | null; error: { message: string } | null }>;
      list: (prefix: string, options: { limit: number }) => PromiseLike<{ data: Array<{ name: string }> | null; error: { message: string } | null }>;
      remove: (paths: string[]) => PromiseLike<{ error: { message: string } | null }>;
    };
  };
};

async function exists(query: DbQuery): Promise<boolean> {
  const { data, error } = await query.limit(1).maybeSingle();
  return !error && Boolean(data);
}

async function isAdmin(db: AdminDb, userId: string): Promise<boolean> {
  return exists(
    db.from("user_roles").select("role").eq("user_id", userId).eq("role", "admin"),
  );
}

/** Verify that this exact logical path is referenced by a record owned by the caller. */
async function ownsStorageObject(
  db: AdminDb,
  bucket: string,
  objectPath: string,
  userId: string,
): Promise<boolean> {
  if (bucket === "chantier-photos") {
    return (
      (await exists(
        db.from("intervention_photos").select("id").eq("storage_path", objectPath).eq("user_id", userId),
      )) ||
      (await exists(
        db.from("worksite_sheets").select("id").eq("user_id", userId).contains("photos", [objectPath]),
      )) ||
      (await exists(
        db.from("subcontractor_mission_photos").select("id").eq("storage_path", objectPath).eq("user_id", userId),
      ))
    );
  }
  if (bucket === "client-premium") {
    if (await exists(
      db.from("client_premium_documents").select("id").eq("storage_path", objectPath).eq("user_id", userId),
    )) return true;
    const message = await db
      .from("client_messages")
      .select("client_id")
      .eq("attachment_path", objectPath)
      .limit(1)
      .maybeSingle();
    if (message.error || !message.data || typeof message.data.client_id !== "string") return false;
    return exists(
      db.from("clients").select("id").eq("id", message.data.client_id).eq("user_id", userId),
    );
  }
  if (bucket === "intervention-reports") {
    return (
      (await exists(
        db.from("interventions").select("id").eq("pdf_storage_path", objectPath).eq("user_id", userId),
      )) ||
      (await exists(
        db.from("interventions").select("id").eq("sent_pdf_storage_path", objectPath).eq("user_id", userId),
      )) ||
      (await exists(
        db.from("intervention_report_history").select("id").eq("pdf_storage_path", objectPath).eq("user_id", userId),
      ))
    );
  }
  if (bucket === "client-plannings") {
    return exists(
      db.from("clients").select("id").eq("ceev_planning_path", objectPath).eq("user_id", userId),
    );
  }
  if (bucket === "ap-orders") {
    return exists(
      db.from("ap_order_sends").select("id").eq("pdf_path", objectPath).eq("sent_by", userId),
    );
  }
  if (bucket === "pp-backups") return isAdmin(db, userId);
  return false;
}

/**
 * Authenticated read bridge for existing PP storage call sites.
 * Ownership is checked against the business record before a one-hour URL is issued.
 * Local files use the private filesystem route; uncopied files retain a Supabase fallback.
 */
export const getAuthenticatedPrivateFileUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { bucket: string; path: string }) => {
    if (!BUCKETS.has(data.bucket)) throw new Error("Conteneur de fichier non autorisé");
    if (
      !data.path ||
      data.path.length > 1024 ||
      data.path.startsWith("/") ||
      data.path.includes("\\") ||
      data.path.includes("\0") ||
      data.path.split("/").some((part) => !part || part === "." || part === "..")
    ) {
      throw new Error("Chemin de fichier invalide");
    }
    return data;
  })
  .handler(async ({ data, context }): Promise<{ url: string }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as AdminDb;
    const authorized = (await isAdmin(db, context.userId)) || (await ownsStorageObject(db, data.bucket, data.path, context.userId));
    if (!authorized) throw new Error("Accès refusé à ce fichier");

    const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
    const privateUrl = await tryCreatePrivateFileUrl({
      bucket: data.bucket,
      objectPath: data.path,
      ownerUserId: context.userId,
      audience: "authenticated",
      purpose: "téléchargement authentifié",
      expiresInSeconds: 60 * 60,
      createdBy: context.userId,
    });
    if (privateUrl) return { url: privateUrl };

    const { data: signed, error } = await db.storage
      .from(data.bucket)
      .createSignedUrl(data.path, 60 * 60);
    if (error || !signed?.signedUrl) {
      throw error ?? new Error("Fichier indisponible");
    }
    return { url: signed.signedUrl };
  });


/** Issue a time-limited bearer link for a worksite method PDF sent by email. */
export const getPrivateWorksiteEmailUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { path: string }) => {
    if (
      !data.path ||
      data.path.length > 1024 ||
      data.path.includes("\\") ||
      data.path.includes("\0")
    ) {
      throw new Error("Chemin de fichier invalide");
    }
    return data;
  })
  .handler(async ({ data, context }): Promise<{ url: string } | null> => {
    const parts = data.path.split("/");
    if (
      parts.length !== 4 ||
      parts[0] !== context.userId ||
      parts[1] !== "sst-mail" ||
      !/^[0-9a-f-]{36}$/i.test(parts[2]) ||
      !/^fiche-methode-\d+\.pdf$/i.test(parts[3])
    ) {
      throw new Error("Chemin de fiche méthode invalide");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as AdminDb;
    const sheet = await exists(
      db.from("worksite_sheets").select("id").eq("id", parts[2]).eq("user_id", context.userId),
    );
    if (!sheet && !(await isAdmin(db, context.userId))) {
      throw new Error("Fiche chantier introuvable ou accès refusé");
    }

    const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
    const privateUrl = await tryCreatePrivateFileUrl({
      bucket: "chantier-photos",
      objectPath: data.path,
      ownerUserId: context.userId,
      audience: "email",
      purpose: "fiche méthode chantier envoyée par email",
      expiresInSeconds: 60 * 60 * 24 * 7,
      createdBy: context.userId,
    });
    if (!privateUrl) return null;
    const baseUrl = process.env.APP_BASE_URL || process.env.PUBLIC_APP_URL || "https://pp.delagraineaujardin.com";
    return { url: new URL(privateUrl, baseUrl).toString() };
  });


/** Issue a one-year email link for a photo attached to a chantier report draft. */
export const getPrivateReportPhotoEmailUrl = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { path: string }) => {
    if (!data.path || data.path.length > 1024 || data.path.includes("\\") || data.path.includes("\0")) {
      throw new Error("Chemin de photo invalide");
    }
    return data;
  })
  .handler(async ({ data, context }): Promise<{ url: string } | null> => {
    const prefix = `${context.userId}/rapport-chantier/`;
    if (!data.path.startsWith(prefix) || data.path.split("/").length !== 3 || !/\.(?:jpe?g|png|webp|gif|heic|heif)$/i.test(data.path)) {
      throw new Error("Chemin de photo non autorisé");
    }
    const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
    const privateUrl = await tryCreatePrivateFileUrl({
      bucket: "chantier-photos",
      objectPath: data.path,
      ownerUserId: context.userId,
      audience: "email",
      purpose: "photo jointe au rapport de chantier",
      expiresInSeconds: 60 * 60 * 24 * 365,
      createdBy: context.userId,
    });
    if (!privateUrl) return null;
    const baseUrl = process.env.APP_BASE_URL || process.env.PUBLIC_APP_URL || "https://pp.delagraineaujardin.com";
    return { url: new URL(privateUrl, baseUrl).toString() };
  });


/** Remove private and legacy SST method PDFs when their worksite sheet is deleted. */
export const deleteWorksiteMethodFiles = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { sheetId: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(data.sheetId)) throw new Error("Fiche chantier invalide");
    return data;
  })
  .handler(async ({ data, context }): Promise<{ privateRemoved: number; legacyRemoved: number }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as AdminDb;
    const { data: sheet, error } = await db
      .from("worksite_sheets")
      .select("id,user_id")
      .eq("id", data.sheetId)
      .maybeSingle();
    if (error || !sheet || typeof sheet.user_id !== "string") throw new Error("Fiche chantier introuvable");
    if (sheet.user_id !== context.userId && !(await isAdmin(db, context.userId))) {
      throw new Error("Accès refusé à cette fiche chantier");
    }

    const prefix = `${sheet.user_id}/sst-mail/${data.sheetId}`;
    const { listPrivateObjects, removePrivateObject } = await import("@/lib/private-storage.server");
    const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
    let privateFiles: Awaited<ReturnType<typeof listPrivateObjects>> = [];
    try {
      privateFiles = await listPrivateObjects("chantier-photos", prefix);
    } catch (storageError) {
      if (!(storageError instanceof Error) || !storageError.message.includes("PP_PRIVATE_STORAGE_ROOT")) {
        throw storageError;
      }
    }

    let privateRemoved = 0;
    for (const file of privateFiles) {
      await revokePrivateFileTokensForObject("chantier-photos", file.path).catch(() => undefined);
      try {
        await removePrivateObject("chantier-photos", file.path);
        privateRemoved += 1;
      } catch (removeError) {
        if (!(removeError && typeof removeError === "object" && "code" in removeError && removeError.code === "ENOENT")) {
          throw removeError;
        }
      }
    }

    const { data: legacy, error: listError } = await db.storage
      .from("chantier-photos")
      .list(prefix, { limit: 1000 });
    if (listError) throw listError;
    const paths = (legacy ?? []).map((file) => `${prefix}/${file.name}`);
    let legacyRemoved = 0;
    for (let offset = 0; offset < paths.length; offset += 100) {
      const batch = paths.slice(offset, offset + 100);
      const { error: removeError } = await db.storage.from("chantier-photos").remove(batch);
      if (removeError) throw removeError;
      legacyRemoved += batch.length;
    }
    return { privateRemoved, legacyRemoved };
  });

/** Remove every client-scoped private and legacy object before deleting a client record. */
export const deleteClientPrivateStorage = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => {
    if (!/^[0-9a-f-]{36}$/i.test(data.clientId)) throw new Error("Client invalide");
    return data;
  })
  .handler(async ({ data, context }): Promise<{ privateRemoved: number; legacyRemoved: number }> => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const db = supabaseAdmin as unknown as AdminDb;
    const { data: client, error: clientError } = await db
      .from("clients")
      .select("id,user_id")
      .eq("id", data.clientId)
      .maybeSingle();
    if (clientError || !client) throw new Error("Client introuvable");
    if (client.user_id !== context.userId && !(await isAdmin(db, context.userId))) {
      throw new Error("Accès refusé à ce client");
    }

    const buckets = ["chantier-photos", "client-premium", "client-plannings"] as const;
    const { listPrivateObjects, removePrivateObject } = await import("@/lib/private-storage.server");
    const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
    let privateRemoved = 0;
    let legacyRemoved = 0;

    for (const bucket of buckets) {
      let privateFiles: Awaited<ReturnType<typeof listPrivateObjects>> = [];
      try {
        privateFiles = await listPrivateObjects(bucket, data.clientId);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("PP_PRIVATE_STORAGE_ROOT")) throw error;
      }
      for (const file of privateFiles) {
        await revokePrivateFileTokensForObject(bucket, file.path).catch(() => undefined);
        try {
          await removePrivateObject(bucket, file.path);
          privateRemoved += 1;
        } catch (error) {
          if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
        }
      }

      const { data: files, error: listError } = await db.storage
        .from(bucket)
        .list(data.clientId, { limit: 1000 });
      if (listError) throw listError;
      const paths = (files ?? []).map((file) => `${data.clientId}/${file.name}`);
      for (let offset = 0; offset < paths.length; offset += 100) {
        const batch = paths.slice(offset, offset + 100);
        const { error: removeError } = await db.storage.from(bucket).remove(batch);
        if (removeError) throw removeError;
        legacyRemoved += batch.length;
      }
    }

    return { privateRemoved, legacyRemoved };
  });
