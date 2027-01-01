import { supabase } from "@/integrations/supabase/client";

/**
 * Try the private o2switch upload bridge. Returns false only when the private
 * storage migration is not activated on the host yet, allowing a safe
 * Supabase fallback. Validation/authentication failures are not swallowed.
 */
export async function tryUploadPrivateFile(
  bucket: "chantier-photos" | "client-premium" | "intervention-reports" | "client-plannings",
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
  if (response.status === 415 && result.error === "unsupported_file_type") return false;
  if (!response.ok) {
    throw new Error(
      result.error === "object_already_exists"
        ? "Un fichier portant déjà ce chemin existe."
        : "Échec de l'envoi du fichier privé.",
    );
  }
  return true;
}

/** Remove an owned private copy if it exists; false means there was no local copy. */
export async function tryRemovePrivateFile(
  bucket: "chantier-photos" | "client-premium" | "intervention-reports" | "client-plannings",
  path: string,
): Promise<boolean> {
  const { data } = await supabase.auth.getSession();
  const accessToken = data.session?.access_token;
  if (!accessToken) throw new Error("Non authentifié");

  const response = await fetch("/api/private-file-upload", {
    method: "DELETE",
    headers: {
      Authorization: `Bearer ${accessToken}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ bucket, path }),
  });
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (response.status === 403 && result.error === "path_not_owned") return false;
  if (
    (response.status === 404 && result.error === "not_found") ||
    (response.status === 503 && result.error === "private_storage_unavailable") ||
    (response.status === 403 && result.error === "path_not_owned") ||
    (response.status === 400 && result.error === "invalid_path")
  ) {
    return false;
  }
  if (!response.ok) throw new Error("Suppression du fichier privé impossible.");
  return true;
}

/** Share-token upload bridge; false means the private migration is not active yet. */
export async function tryUploadSharedPrivateFile(
  token: string,
  bucket: "chantier-photos" | "client-premium",
  path: string,
  file: File,
): Promise<boolean> {
  const form = new FormData();
  form.set("token", token);
  form.set("bucket", bucket);
  form.set("path", path);
  form.set("file", file);
  const response = await fetch("/api/private-file-upload-share", {
    method: "POST",
    body: form,
  });
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (
    (response.status === 503 && result.error === "private_storage_unavailable") ||
    (response.status === 415 && result.error === "unsupported_file_type")
  ) {
    return false;
  }
  if (!response.ok) throw new Error("Échec de l'envoi du fichier privé.");
  return true;
}

/** Delete a client-owned private share upload if it exists. */
export async function tryRemoveSharedPrivateFile(
  token: string,
  bucket: "chantier-photos" | "client-premium",
  path: string,
): Promise<boolean> {
  const response = await fetch("/api/private-file-upload-share", {
    method: "DELETE",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, bucket, path }),
  });
  const result = (await response.json().catch(() => ({}))) as { error?: string };
  if (
    (response.status === 404 && result.error === "not_found") ||
    (response.status === 503 && result.error === "private_storage_unavailable")
  ) {
    return false;
  }
  if (!response.ok) throw new Error("Suppression du fichier partagé impossible.");
  return true;
}
