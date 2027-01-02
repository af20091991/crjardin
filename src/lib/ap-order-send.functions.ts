import { createHash } from "node:crypto";
import { createServerFn } from "@tanstack/react-start";
// prettier-ignore
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const SIGNED_URL_SECONDS = 60 * 60 * 24 * 7;
const MAX_PDF_BYTES = 4 * 1024 * 1024;

export interface SendApOrderInput {
  supplierId: string;
  worksiteId: string;
  worksiteLabel: string;
  pdfBase64: string;
  attemptId: string;
}

function decodePdf(base64: string): Uint8Array {
  const clean = base64.replace(/^data:application\/pdf;base64,/, "");
  const binary = atob(clean);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const header = String.fromCharCode(...bytes.subarray(0, 4));
  if (bytes.length === 0 || bytes.length > MAX_PDF_BYTES || header !== "%PDF") {
    throw new Error("PDF de commande invalide.");
  }
  return bytes;
}

export const sendApSupplierOrder = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input: SendApOrderInput) => input)
  .handler(async ({ context, data }) => {
    const { data: supplier, error } = await context.supabase
      .from("ap_suppliers")
      .select("id, name, email")
      .eq("id", data.supplierId)
      .maybeSingle();
    if (error) throw error;
    const to = supplier?.email?.trim();
    if (!supplier || !to) throw new Error("Aucune adresse e-mail pour ce fournisseur.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
      throw new Error("Adresse e-mail du fournisseur invalide.");
    }

    // Journal d'envoi dans PP (module Assistant AP) : une ligne par tentative, réussie ou non.
    const writeTrace = async (row: {
      status: "sent" | "suppressed" | "failed";
      pdfPath: string | null;
      messageId: string | null;
      errorMessage: string | null;
    }) => {
      // Table hors types générés courants : même accès que le reste de l'Assistant AP.
      // eslint-disable-next-line @typescript-eslint/no-explicit-any -- table hors types générés
      const { error: traceError } = await (context.supabase.from as any)("ap_order_sends").insert({
        worksite_id: data.worksiteId,
        worksite_label: data.worksiteLabel,
        supplier_id: supplier.id,
        supplier_name: supplier.name,
        recipient_email: to,
        pdf_path: row.pdfPath,
        message_id: row.messageId,
        status: row.status,
        error_message: row.errorMessage,
        sent_by: context.userId,
      });
      if (traceError) console.error("ap_order_sends insert failed", traceError.code);
    };

    const attempt = data.attemptId.replace(/[^a-zA-Z0-9-]/g, "").slice(0, 40);
    let pdfPath: string | null = null;
    try {
      const bytes = decodePdf(data.pdfBase64);
      const contentHash = createHash("sha256").update(bytes).digest("hex").slice(0, 16);
      pdfPath = `${context.userId}/${attempt}-${supplier.id}-${contentHash}.pdf`;

      const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
      let pdfUrl: string | null = null;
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
      if (!tokenTableError) {
        try {
          const { putPrivateObject, statPrivateObject } = await import("@/lib/private-storage.server");
          try {
            await putPrivateObject("ap-orders", pdfPath, bytes, "application/pdf");
          } catch (error) {
            if (!(error instanceof Error) || !error.message.includes("EEXIST")) throw error;
            const existing = await statPrivateObject("ap-orders", pdfPath);
            const fullHash = createHash("sha256").update(bytes).digest("hex");
            if (existing.sha256 !== fullHash) throw new Error("Le PDF privé existant ne correspond pas au nouveau contenu.");
          }

          const { tryCreatePrivateFileUrl } = await import("@/lib/private-file-access.server");
          const privateUrl = await tryCreatePrivateFileUrl({
            bucket: "ap-orders",
            objectPath: pdfPath,
            ownerUserId: context.userId,
            audience: "email",
            purpose: "bon de commande fournisseur",
            expiresInSeconds: SIGNED_URL_SECONDS,
            createdBy: context.userId,
          });
          if (privateUrl) {
            const baseUrl = process.env.APP_BASE_URL || process.env.PUBLIC_APP_URL || "https://pp.delagraineaujardin.com";
            pdfUrl = new URL(privateUrl, baseUrl).toString();
          }
        } catch (error) {
          if (!(error instanceof Error) || !(error.message.includes("PP_PRIVATE_STORAGE_ROOT") || error.message.includes("PP_PRIVATE_STORAGE_WRITES_DISABLED"))) throw error;
        }
      }

      if (!pdfUrl) {
        const { error: uploadError } = await supabaseAdmin.storage
          .from("ap-orders")
          .upload(pdfPath, bytes, { contentType: "application/pdf", upsert: true });
        if (uploadError) throw uploadError;
        const { data: signed, error: signError } = await supabaseAdmin.storage
          .from("ap-orders")
          .createSignedUrl(pdfPath, SIGNED_URL_SECONDS);
        if (signError || !signed?.signedUrl) throw signError ?? new Error("Lien PDF indisponible.");
        pdfUrl = signed.signedUrl;
      }

      const { sendApOrderEmail } = await import("@/lib/ap-order-mailer.server");
      const result = await sendApOrderEmail({
        to,
        pdfUrl,
        idempotencyKey: `ap-order-${attempt}-${supplier.id}`,
      });
      await writeTrace({
        status: result.sent ? "sent" : "suppressed",
        pdfPath,
        messageId: result.sent ? result.messageId : null,
        errorMessage: result.sent
          ? null
          : "Adresse désactivée côté envoi (désabonnée ou invalide).",
      });
      return result;
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : "Envoi impossible";
      await writeTrace({ status: "failed", pdfPath, messageId: null, errorMessage: message });
      throw caught;
    }
  });
