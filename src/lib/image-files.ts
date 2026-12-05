// Formats photo acceptés pour les uploads clients.
// Le navigateur ne fournit pas toujours un type MIME pour les fichiers HEIC/HEIF
// (souvent vide sous Windows ou Android) : on accepte donc aussi par extension.
export const PHOTO_EXTENSIONS = [
  "jpg",
  "jpeg",
  "png",
  "webp",
  "gif",
  "heic",
  "heif",
  "avif",
  "bmp",
  "tif",
  "tiff",
] as const;

/** Valeur de l'attribut `accept` d'un champ fichier photo. */
export const PHOTO_ACCEPT = ["image/*", ...PHOTO_EXTENSIONS.map((e) => `.${e}`)].join(",");

/** true si le fichier est une photo (type MIME image/* ou extension connue). */
export function isPhotoFile(file: File): boolean {
  if (file.type.startsWith("image/")) return true;
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (PHOTO_EXTENSIONS as readonly string[]).includes(ext);
}

/** true si le format ne peut pas être prévisualisé par la plupart des navigateurs. */
export function isHeicFile(file: File): boolean {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  return (
    file.type === "image/heic" || file.type === "image/heif" || ext === "heic" || ext === "heif"
  );
}
