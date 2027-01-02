import type { PremiumPlanningDb } from "./premium-planning-import.server";
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  PLANNING_MAX_BYTES as MAX_BYTES,
  validateClientId as validateId,
} from "./client-portal-validation";

async function resyncPremiumCalendar(db: PremiumPlanningDb, clientId: string) {
  try {
    const { data: premium } = await db
      .from("client_premium")
      .select("enabled")
      .eq("client_id", clientId)
      .maybeSingle();
    if (!premium?.enabled) return;
    const { data: row } = await db
      .from("clients")
      .select("id,user_id,ceev_planning_path,ceev_planning_filename")
      .eq("id", clientId)
      .single();
    if (!row) return;
    const { importPremiumPlanning } = await import("./premium-planning-import.server");
    await importPremiumPlanning(db, row);
  } catch (error) {
    console.error("[premium-calendar] resynchronisation impossible", error);
  }
}

type ClientAccessQuery = {
  eq: (column: string, value: string) => ClientAccessQuery;
  maybeSingle: () => PromiseLike<{
    data: { id?: string; user_id?: string; role?: string } | null;
    error: { message: string } | null;
  }>;
};
type ClientAccessDb = {
  from: (table: string) => {
    select: (columns: string) => ClientAccessQuery;
  };
};

async function hasAdminRole(db: unknown, userId: string): Promise<boolean> {
  const accessDb = db as ClientAccessDb;
  const { data, error } = await accessDb
    .from("user_roles")
    .select("role")
    .eq("user_id", userId)
    .eq("role", "admin")
    .maybeSingle();
  return !error && data?.role === "admin";
}

async function assertClientAccess(db: unknown, clientId: string, userId: string): Promise<void> {
  const accessDb = db as ClientAccessDb;
  const { data: client, error } = await accessDb
    .from("clients")
    .select("id,user_id")
    .eq("id", clientId)
    .maybeSingle();
  if (error || !client) throw new Error("Client introuvable");
  if (client.user_id === userId || (await hasAdminRole(db, userId))) return;
  throw new Error("Accès refusé à ce client");
}

export const createOrUpdateClient = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(
    (data: {
      mode: "create" | "update";
      id?: string;
      userId?: string;
      payload: Record<string, unknown>;
    }) => {
      if (data.mode === "update") validateId(data.id!);
      if (data.mode === "create" && !data.userId) throw new Error("Utilisateur invalide");
      if (!data.payload?.name || typeof data.payload.name !== "string")
        throw new Error("Le nom du client est requis");
      return data;
    },
  )
  .handler(async ({ data, context }) => {
    const { admin } = await import("./client-portal.server");
    const db = admin();
    if (data.mode === "update") {
      await assertClientAccess(db, data.id!, context.userId);
      if ("user_id" in data.payload && data.payload.user_id !== context.userId && !(await hasAdminRole(db, context.userId))) {
        throw new Error("Modification du propriétaire réservée à l’administrateur");
      }
    }
    if (data.mode === "create" && data.userId && data.userId !== context.userId && !(await hasAdminRole(db, context.userId))) {
      throw new Error("Accès refusé pour créer un client sur un autre compte");
    }
    const result =
      data.mode === "create"
        ? await db
            .from("clients")
            .insert({ ...data.payload, id: data.id ?? crypto.randomUUID(), user_id: data.userId ?? context.userId })
            .select()
            .single()
        : await db.from("clients").update(data.payload).eq("id", data.id!).select().single();
    if (result.error) throw new Error(`Enregistrement client impossible : ${result.error.message}`);
    return result.data;
  });

export const createCeevPlanningUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; filename: string; size: number }) => {
    validateId(data.clientId);
    if (!data.filename?.toLowerCase().endsWith(".pdf"))
      throw new Error("Le calendrier doit être un PDF");
    if (!Number.isFinite(data.size) || data.size <= 0 || data.size > MAX_BYTES)
      throw new Error("Le PDF ne doit pas dépasser 15 Mo");
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin } = await import("./client-portal.server");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    const { data: client, error } = await db
      .from("clients")
      .select("id")
      .eq("id", data.clientId)
      .single();
    if (error || !client) throw new Error("Client introuvable");
    // Do not contact Supabase Storage unless the private upload bridge is unavailable.
    return { path: `${data.clientId}/planning-${Date.now()}.pdf` };
  });

export const getCeevPlanningUploadFallbackToken = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; path: string }) => {
    validateId(data.clientId);
    const parts = data.path.split("/");
    if (parts.length !== 2 || parts[0] !== data.clientId || !/^planning-\d+\.pdf$/i.test(parts[1])) {
      throw new Error("Chemin de fichier invalide");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin, ensurePlanningBucket, BUCKET } = await import("./client-portal.server");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    await ensurePlanningBucket(db);
    const { data: signed, error } = await db.storage.from(BUCKET).createSignedUploadUrl(data.path);
    if (error || !signed?.token) throw error ?? new Error("URL d'envoi Supabase indisponible");
    return { token: signed.token };
  });

export const finalizeCeevPlanningUpload = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; path: string; filename: string; size: number }) => {
    validateId(data.clientId);
    if (!data.filename?.toLowerCase().endsWith(".pdf"))
      throw new Error("Le calendrier doit être un PDF");
    if (!Number.isFinite(data.size) || data.size <= 0 || data.size > MAX_BYTES)
      throw new Error("PDF invalide ou supérieur à 15 Mo");
    const pathParts = data.path.split("/");
    if (pathParts.length !== 2 || pathParts[0] !== data.clientId || !/^planning-\d+\.pdf$/i.test(pathParts[1])) {
      throw new Error("Chemin de fichier invalide");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin, BUCKET } = await import("./client-portal.server");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    const { data: client, error } = await db
      .from("clients")
      .select("id,ceev_planning_path")
      .eq("id", data.clientId)
      .single();
    if (error || !client) throw new Error("Client introuvable");
    const filename = data.path.split("/").pop()!;
    let privateExists = false;
    let actualSize = data.size;
    try {
      const { openPrivateObject } = await import("@/lib/private-storage.server");
      const local = await openPrivateObject(BUCKET, data.path);
      local.stream.destroy();
      actualSize = local.size;
      privateExists = true;
    } catch {
      // Supabase fallback while this planning PDF has not been moved.
    }
    if (!privateExists) {
      const { data: listed, error: listError } = await db.storage
        .from(BUCKET)
        .list(data.clientId, { search: filename, limit: 1 });
      const stored = listed?.find((f) => f.name === filename);
      if (listError || !stored) throw new Error("Le fichier n'a pas été reçu par le stockage");
      actualSize = Number(stored.metadata?.size ?? data.size);
    }
    if (!Number.isFinite(actualSize) || actualSize <= 0 || actualSize > MAX_BYTES || actualSize !== data.size) {
      throw new Error("La taille du PDF reçu ne correspond pas à celle annoncée");
    }
    const { error: saveError } = await db
      .from("clients")
      .update({
        ceev_enabled: true,
        ceev_planning_path: data.path,
        ceev_planning_filename: data.filename,
        ceev_planning_updated_at: new Date().toISOString(),
      })
      .eq("id", data.clientId);
    if (saveError) {
      if (privateExists) {
        const { removePrivateObject } = await import("@/lib/private-storage.server");
        await removePrivateObject(BUCKET, data.path).catch(() => undefined);
      } else {
        await db.storage.from(BUCKET).remove([data.path]);
      }
      throw new Error(`PDF importé mais association impossible : ${saveError.message}`);
    }
    if (client.ceev_planning_path && client.ceev_planning_path !== data.path) {
      const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
      await revokePrivateFileTokensForObject(BUCKET, client.ceev_planning_path).catch(() => undefined);
      const { removePrivateObject } = await import("@/lib/private-storage.server");
      await removePrivateObject(BUCKET, client.ceev_planning_path).catch(() => undefined);
      await db.storage.from(BUCKET).remove([client.ceev_planning_path]);
    }
    await resyncPremiumCalendar(db, data.clientId);
    return { path: data.path, filename: data.filename };
  });

export const uploadCeevPlanning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string; filename: string; contentBase64: string }) => {
    validateId(data.clientId);
    if (!data.filename?.toLowerCase().endsWith(".pdf"))
      throw new Error("Le calendrier doit être un PDF");
    if (!data.contentBase64) throw new Error("Fichier vide");
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin, ensurePlanningBucket, BUCKET } = await import("./client-portal.server");
    const bytes = Buffer.from(data.contentBase64, "base64");
    if (!bytes.length || bytes.length > MAX_BYTES)
      throw new Error("PDF invalide ou supérieur à 15 Mo");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    const { data: client, error } = await db
      .from("clients")
      .select("id,ceev_planning_path")
      .eq("id", data.clientId)
      .single();
    if (error || !client) throw new Error("Client introuvable");
    await ensurePlanningBucket(db);
    const path = `${data.clientId}/planning-${Date.now()}.pdf`;
    let storedPrivately = false;
    const { error: tokenTableError } = await db.from("private_file_access_tokens").select("id").limit(1);
    if (!tokenTableError) {
      try {
        const { putPrivateObject } = await import("@/lib/private-storage.server");
        await putPrivateObject(BUCKET, path, bytes, "application/pdf");
        storedPrivately = true;
      } catch (error) {
        if (!(error instanceof Error) || !(error.message.includes("PP_PRIVATE_STORAGE_ROOT") || error.message.includes("PP_PRIVATE_STORAGE_WRITES_DISABLED"))) throw error;
      }
    }
    if (!storedPrivately) {
      const { error: uploadError } = await db.storage
        .from(BUCKET)
        .upload(path, bytes, { contentType: "application/pdf", upsert: false });
      if (uploadError) throw new Error(`Import PDF impossible : ${uploadError.message}`);
    }
    const { error: saveError } = await db
      .from("clients")
      .update({
        ceev_enabled: true,
        ceev_planning_path: path,
        ceev_planning_filename: data.filename,
        ceev_planning_updated_at: new Date().toISOString(),
      })
      .eq("id", data.clientId);
    if (saveError) {
      if (storedPrivately) {
        const { removePrivateObject } = await import("@/lib/private-storage.server");
        await removePrivateObject(BUCKET, path).catch(() => undefined);
      } else {
        await db.storage.from(BUCKET).remove([path]);
      }
      throw new Error(`PDF importé mais association impossible : ${saveError.message}`);
    }
    if (client.ceev_planning_path) {
      const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
      await revokePrivateFileTokensForObject(BUCKET, client.ceev_planning_path).catch(() => undefined);
      const { removePrivateObject } = await import("@/lib/private-storage.server");
      await removePrivateObject(BUCKET, client.ceev_planning_path).catch(() => undefined);
      await db.storage.from(BUCKET).remove([client.ceev_planning_path]);
    }
    await resyncPremiumCalendar(db, data.clientId);
    return { path, filename: data.filename };
  });

export const deleteCeevPlanning = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => {
    validateId(data.clientId);
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin, BUCKET } = await import("./client-portal.server");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    const { data: client, error } = await db
      .from("clients")
      .select("ceev_planning_path")
      .eq("id", data.clientId)
      .single();
    if (error) throw error;
    const oldPath = client.ceev_planning_path;
    const { error: updateError } = await db
      .from("clients")
      .update({
        ceev_planning_path: null,
        ceev_planning_filename: null,
        ceev_planning_updated_at: null,
      })
      .eq("id", data.clientId);
    if (updateError) throw updateError;

    if (oldPath) {
      const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
      await revokePrivateFileTokensForObject(BUCKET, oldPath).catch(() => undefined);
      let removedPrivately = false;
      try {
        const { removePrivateObject } = await import("@/lib/private-storage.server");
        await removePrivateObject(BUCKET, oldPath);
        removedPrivately = true;
      } catch (cleanupError) {
        const code = cleanupError && typeof cleanupError === "object" && "code" in cleanupError
          ? String((cleanupError as { code: unknown }).code)
          : "";
        const message = cleanupError instanceof Error ? cleanupError.message : "";
        if (code !== "ENOENT" && !message.includes("PP_PRIVATE_STORAGE_ROOT")) throw cleanupError;
      }
      if (!removedPrivately) {
        const { error: removeError } = await db.storage.from(BUCKET).remove([oldPath]);
        if (removeError) throw removeError;
      }
    }
    return { ok: true };
  });

export const getCeevPlanningUrl = createServerFn({ method: "POST" })
  .inputValidator((data: { token: string }) => {
    if (!data?.token) throw new Error("Lien invalide");
    return data;
  })
  .handler(async ({ data }) => {
    const { admin, BUCKET } = await import("./client-portal.server");
    const db = admin();
    const { data: client, error } = await db
      .from("clients")
      .select("id,ceev_enabled,ceev_planning_path,espace_client_suspendu")
      .eq("share_token", data.token)
      .single();
    if (client?.espace_client_suspendu) throw new Error("ESPACE_SUSPENDU");
    if (error || !client?.ceev_enabled || !client.ceev_planning_path)
      throw new Error("Aucun calendrier disponible");
    const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
    const privateUrl = await tryCreatePrivateFileUrl({
      bucket: BUCKET,
      objectPath: client.ceev_planning_path,
      audience: "share-token",
      resource: { type: "client", id: client.id, token: data.token },
      purpose: "espace client — calendrier travaux",
      expiresInSeconds: 3600,
    });
    if (privateUrl) return { url: privateUrl };
    const { data: signed, error: signedError } = await db.storage
      .from(BUCKET)
      .createSignedUrl(client.ceev_planning_path, 3600);
    if (signedError || !signed?.signedUrl)
      throw signedError ?? new Error("Impossible d'ouvrir le calendrier");
    return { url: signed.signedUrl };
  });

export const getCeevPlanningUrlByClientId = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { clientId: string }) => {
    validateId(data.clientId);
    return data;
  })
  .handler(async ({ data, context }) => {
    const { admin, BUCKET } = await import("./client-portal.server");
    const db = admin();
    await assertClientAccess(db, data.clientId, context.userId);
    const { data: client, error } = await db
      .from("clients")
      .select("id,ceev_planning_path,ceev_planning_filename")
      .eq("id", data.clientId)
      .single();
    if (error || !client) throw new Error("Client introuvable");
    if (!client.ceev_planning_path) {
      throw new Error("Aucun calendrier disponible");
    }

    const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
    const privateUrl = await tryCreatePrivateFileUrl({
      bucket: BUCKET,
      objectPath: client.ceev_planning_path,
      ownerUserId: context.userId,
      audience: "authenticated",
      purpose: "calendrier travaux — accès authentifié",
      expiresInSeconds: 3600,
      createdBy: context.userId,
    });
    if (privateUrl) {
      return {
        url: privateUrl,
        filename: client.ceev_planning_filename ?? "Calendrier travaux.pdf",
      };
    }

    const { data: signed, error: signedError } = await db.storage
      .from(BUCKET)
      .createSignedUrl(client.ceev_planning_path, 3600);
    if (signedError || !signed?.signedUrl) {
      throw signedError ?? new Error("Impossible d'ouvrir le calendrier");
    }

    return {
      url: signed.signedUrl,
      filename: client.ceev_planning_filename ?? "Calendrier travaux.pdf",
    };
  });
