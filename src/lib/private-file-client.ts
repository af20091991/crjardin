import { supabase } from "@/integrations/supabase/client";

/**
 * Try the private o2switch upload bridge. Returns false only when the private
 * storage migration is not activated on the host yet, allowing a safe
 * Supabase fallback. Validation/authentication failures are not swallowed.
 */
export async function tryUploadPrivateFile(
  bucket: "chantier-photos" | "client-premium",
  path: string,
  file: File | Blob,
  filename?: string,
): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Non authentifié");

  const form = new FormData();
  form.set("bucket", bucket);
  form.set("path", path);
  const uploadFile =
    file instanceof File
      ? file
      : new File([file], filename ?? path.split("/").pop() ?? "upload", {
          type: file.type || "application/octet-stream",
        });
  form.set("file", uploadFile);

  const response = await fetch("/api/private-file-upload", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    body: form,
  });
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.status === 503 && result.error === "private_storage_unavailable") return false;
  if (!response.ok) {
    throw new Error(
      result.error === "object_already_exists"
        ? "Un fichier portant déjà ce chemin existe."
        : "Échec de l'envoi du fichier privé.",
    );
  }
  return true;
}
