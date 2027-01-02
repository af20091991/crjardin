import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

/**
 * Admin-only: permanently delete a user account.
 * Removes the user's storage photos, all their app data, then the auth account.
 */
export const deleteUserAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data: { userId: string }) => {
    if (!data?.userId || typeof data.userId !== "string") {
      throw new Error("userId requis");
    }
    return data;
  })
  .handler(async ({ data, context }) => {
    const { data: isAdmin, error: roleError } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleError) throw roleError;
    if (!isAdmin) throw new Response("Forbidden", { status: 403 });
    if (data.userId === context.userId) {
      throw new Error("Vous ne pouvez pas supprimer votre propre compte.");
    }

    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // 1. Inventory all storage references before deleting the user's database rows.
    const [{ data: photos }, { data: sheets }, { data: clients }, { data: premiumDocs }, { data: missionPhotos }, { data: interventions }, { data: reportHistory }] =
      await Promise.all([
        supabaseAdmin.from("intervention_photos").select("storage_path").eq("user_id", data.userId),
        supabaseAdmin.from("worksite_sheets").select("id,photos").eq("user_id", data.userId),
        supabaseAdmin.from("clients").select("id,ceev_planning_path").eq("user_id", data.userId),
        supabaseAdmin.from("client_premium_documents").select("storage_path").eq("user_id", data.userId),
        supabaseAdmin.from("subcontractor_mission_photos").select("storage_path").eq("user_id", data.userId),
        supabaseAdmin.from("interventions").select("pdf_storage_path,sent_pdf_storage_path").eq("user_id", data.userId),
        supabaseAdmin.from("intervention_report_history").select("pdf_storage_path").eq("user_id", data.userId),
      ]);
    const orderDb = supabaseAdmin as unknown as {
      from: (table: string) => {
        select: (columns: string) => {
          eq: (column: string, value: string) => PromiseLike<{
            data: Array<{ pdf_path?: string | null }> | null;
            error: unknown;
          }>;
        };
      };
    };
    const { data: orders, error: ordersError } = await orderDb
      .from("ap_order_sends")
      .select("pdf_path")
      .eq("sent_by", data.userId);
    if (ordersError) throw ordersError;
    const clientIds = (clients ?? []).map((client) => client.id as string);
    const worksiteSheetIds = (sheets ?? []).map((sheet) => sheet.id as string);
    const legacyPhotoPaths = new Set<string>(
      [
        ...(photos ?? []).map((photo) => photo.storage_path),
        ...(missionPhotos ?? []).map((photo) => photo.storage_path),
      ].filter((value): value is string => Boolean(value)),
    );
    for (const sheet of sheets ?? []) {
      if (Array.isArray(sheet.photos)) {
        for (const value of sheet.photos) if (typeof value === "string") legacyPhotoPaths.add(value);
      }
    }

    const referenced: Record<string, Set<string>> = {
      "chantier-photos": legacyPhotoPaths,
      "client-premium": new Set((premiumDocs ?? []).map((doc) => doc.storage_path).filter((value): value is string => Boolean(value))),
      "client-plannings": new Set((clients ?? []).map((client) => client.ceev_planning_path).filter((value): value is string => Boolean(value))),
      "ap-orders": new Set((orders ?? []).map((order) => order.pdf_path).filter((value): value is string => Boolean(value))),
      "intervention-reports": new Set([
        ...(interventions ?? []).flatMap((row) => [row.pdf_storage_path, row.sent_pdf_storage_path]),
        ...(reportHistory ?? []).map((row) => row.pdf_storage_path),
      ].filter((value): value is string => Boolean(value))),
    };

    // Storage folders can contain attachments that are not represented by a dedicated DB row.
    for (const clientId of clientIds) {
      const [photoListing, premiumListing, planningListing] = await Promise.all([
        supabaseAdmin.storage.from("chantier-photos").list(clientId, { limit: 1000 }),
        supabaseAdmin.storage.from("client-premium").list(clientId, { limit: 1000 }),
        supabaseAdmin.storage.from("client-plannings").list(clientId, { limit: 1000 }),
      ]);
      if (photoListing.error || premiumListing.error || planningListing.error) {
        throw photoListing.error ?? premiumListing.error ?? planningListing.error;
      }
      for (const file of photoListing.data ?? []) referenced["chantier-photos"].add(`${clientId}/${file.name}`);
      for (const file of premiumListing.data ?? []) referenced["client-premium"].add(`${clientId}/${file.name}`);
      for (const file of planningListing.data ?? []) referenced["client-plannings"].add(`${clientId}/${file.name}`);
    }
    const { data: apOrderFiles, error: apOrderListError } = await supabaseAdmin.storage
      .from("ap-orders")
      .list(data.userId, { limit: 1000 });
    if (apOrderListError) throw apOrderListError;
    for (const file of apOrderFiles ?? []) referenced["ap-orders"].add(`${data.userId}/${file.name}`);

    const { listPrivateObjects, removePrivateObject } = await import("@/lib/private-storage.server");
    const { revokePrivateFileTokensForObject } = await import("@/lib/private-file-access.server");
    const buckets = ["chantier-photos", "intervention-reports", "client-premium", "client-plannings", "ap-orders"] as const;
    for (const bucket of buckets) {
      let privateFiles: Awaited<ReturnType<typeof listPrivateObjects>> = [];
      try {
        privateFiles = await listPrivateObjects(bucket);
      } catch (error) {
        if (!(error instanceof Error) || !error.message.includes("PP_PRIVATE_STORAGE_ROOT")) throw error;
      }
      const matches = privateFiles.filter((file) => {
        if (bucket === "chantier-photos") {
          return file.path.startsWith(`${data.userId}/`) || clientIds.some((id) => file.path.startsWith(`${id}/`)) || worksiteSheetIds.some((id) => file.path.startsWith(`sst-mail/${id}/`)) || referenced[bucket].has(file.path);
        }
        if (bucket === "intervention-reports" || bucket === "ap-orders") {
          return file.path.startsWith(`${data.userId}/`) || referenced[bucket]?.has(file.path);
        }
        return clientIds.some((clientId) => file.path.startsWith(`${clientId}/`)) || referenced[bucket]?.has(file.path);
      });
      for (const file of matches) {
        await revokePrivateFileTokensForObject(bucket, file.path).catch(() => undefined);
        try {
          await removePrivateObject(bucket, file.path);
        } catch (error) {
          if (!(error && typeof error === "object" && "code" in error && error.code === "ENOENT")) throw error;
        }
      }
    }

    for (const sheetId of worksiteSheetIds) {
      const { data: files } = await supabaseAdmin.storage
        .from("chantier-photos")
        .list(`sst-mail/${sheetId}`, { limit: 100 });
      for (const file of files ?? []) legacyPhotoPaths.add(`sst-mail/${sheetId}/${file.name}`);
    }

    const legacyByBucket: Record<string, string[]> = {
      "chantier-photos": [...legacyPhotoPaths],
      "client-premium": [...referenced["client-premium"]],
      "client-plannings": [...referenced["client-plannings"]],
      "ap-orders": [...referenced["ap-orders"]],
      "intervention-reports": [...referenced["intervention-reports"]],
    };
    for (const [bucket, paths] of Object.entries(legacyByBucket)) {
      for (let offset = 0; offset < paths.length; offset += 100) {
        const { error } = await supabaseAdmin.storage.from(bucket).remove(paths.slice(offset, offset + 100));
        if (error) throw error;
      }
    }

    // 2. Delete all app data (admin-only DB function, runs as the calling admin).
    const { error: dataError } = await context.supabase.rpc("admin_delete_user", {
      p_user_id: data.userId,
    });
    if (dataError) throw dataError;

    // 3. Delete the auth account.
    const { error: authError } = await supabaseAdmin.auth.admin.deleteUser(data.userId);
    if (authError) throw authError;

    return { success: true };
  });
