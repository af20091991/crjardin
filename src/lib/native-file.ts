import { isNativeApp, nativePlugin } from "@/lib/native-app";

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error);
    reader.onload = () => {
      const result = typeof reader.result === "string" ? reader.result : "";
      resolve(result.split(",")[1] ?? "");
    };
    reader.readAsDataURL(blob);
  });
}

/**
 * Enregistre un PDF généré dans le navigateur.
 * Web : téléchargement classique. Appli native : le WebView ignore les liens « blob: »,
 * donc on écrit le fichier en cache puis on ouvre le partage natif (enregistrer, ouvrir, envoyer).
 * Un partage annulé par l'utilisateur n'est pas une erreur.
 */
export async function savePdfFile(blob: Blob, baseName: string): Promise<void> {
  const safeName =
    baseName
      .replace(/[\\/:*?"<>|]+/g, " ")
      .replace(/\s+/g, " ")
      .trim() || "document";

  if (!isNativeApp()) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${safeName}.pdf`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return;
  }

  try {
    const base64 = await blobToBase64(blob);
    const filesystem = nativePlugin("Filesystem");
    const share = nativePlugin("Share");
    const written = await filesystem.writeFile({
      path: `${safeName}.pdf`,
      data: base64,
      directory: "CACHE",
      recursive: true,
    });
    await share.share({
      title: safeName,
      dialogTitle: "Enregistrer ou ouvrir la fiche",
      files: [written.uri],
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (/cancel/i.test(message)) return;
    throw new Error("Enregistrement du PDF impossible : mettez l'application à jour.");
  }
}
