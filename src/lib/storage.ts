import { supabase } from "@/integrations/supabase/client";

const BUCKET = "chantier-photos";

export interface UploadedPhoto {
  path: string;
  url: string;
  name: string;
}

export async function uploadPhoto(file: File): Promise<UploadedPhoto> {
  const rawExt = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  if (
    (file.type && !file.type.startsWith("image/")) ||
    !["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"].includes(rawExt)
  ) {
    throw new Error("Format de photo non pris en charge.");
  }
  // Compression côté client avant envoi (allège le réseau sur mobile)
  const blob = await compressImage(file);
  const compressed = blob !== file;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Non authentifié");
  const ext = compressed ? "jpg" : rawExt;
  const suffix = Math.random().toString(36).slice(2, 8);
  const path = `${auth.user.id}/rapport-chantier/${Date.now()}-${suffix}.${ext}`;
  const { tryUploadPrivateFile } = await import("@/lib/private-file-client");
  const storedPrivately = await tryUploadPrivateFile(
    BUCKET,
    path,
    blob,
    compressed ? "photo.jpg" : file.name,
  );
  if (storedPrivately) {
    try {
      const { getPrivateReportPhotoEmailUrl } = await import("@/lib/private-file.functions");
      const privateLink = await getPrivateReportPhotoEmailUrl({ data: { path } });
      if (privateLink?.url) return { path, url: privateLink.url, name: file.name };
    } catch {
      // Preserve the established Supabase email link if the private capability cannot be issued.
    }
  }

  // Supabase remains the fallback while private storage or its token registry is unavailable.
  const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
    cacheControl: "3600",
    upsert: false,
    contentType: compressed ? "image/jpeg" : file.type || undefined,
  });
  if (error) throw error;
  const { data, error: signErr } = await supabase.storage
    .from(BUCKET)
    .createSignedUrl(path, 60 * 60 * 24 * 365);
  if (signErr) throw signErr;
  return { path, url: data.signedUrl, name: file.name };
}
// Compresse une image côté client (max 1600px, JPEG qualité 0.8)
export async function compressImage(file: File, maxDim = 1600, quality = 0.8): Promise<Blob> {
  if (!file.type.startsWith("image/")) return file;
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  let { width, height } = bitmap;
  if (width > maxDim || height > maxDim) {
    const ratio = Math.min(maxDim / width, maxDim / height);
    width = Math.round(width * ratio);
    height = Math.round(height * ratio);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return file;
  ctx.drawImage(bitmap, 0, 0, width, height);
  return new Promise<Blob>((resolve) => {
    canvas.toBlob((blob) => resolve(blob ?? file), "image/jpeg", quality);
  });
}

// Upload une photo compressée, renvoie le chemin de stockage
export async function uploadInterventionPhoto(file: File): Promise<string> {
  const blob = await compressImage(file);
  const mime = blob.type || file.type;
  const originalExt = file.name.split(".").pop()?.toLowerCase() ?? "jpg";
  const extensionByMime: Record<string, string> = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/heic": "heic",
    "image/heif": "heif",
  };
  const ext = extensionByMime[mime] ?? originalExt;
  if (!["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"].includes(ext)) {
    throw new Error("Format de photo non pris en charge.");
  }
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Non authentifié");
  const suffix = Math.random().toString(36).slice(2, 8);
  const path = `${auth.user.id}/interventions/${Date.now()}-${suffix}.${ext}`;
  const { tryUploadPrivateFile } = await import("@/lib/private-file-client");
  const storedPrivately = await tryUploadPrivateFile(BUCKET, path, blob, file.name);
  if (!storedPrivately) {
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, {
      cacheControl: "3600",
      upsert: false,
      contentType: mime && mime !== "application/octet-stream" ? mime : undefined,
    });
    if (error) throw error;
  }
  return path;
}
