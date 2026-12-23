import { tableFromDocx } from "@/lib/file-parser";

/** Texte complet d'un document (PDF, Word, texte/CSV), ligne par ligne, sans interprétation. */
export async function documentToText(file: File): Promise<string> {
  const name = file.name.toLowerCase();
  if (name.endsWith(".pdf") || file.type === "application/pdf") return pdfToText(file);
  if (name.endsWith(".docx") || file.type.includes("officedocument")) {
    const rows = await tableFromDocx(file);
    return rows.map((row) => row.filter(Boolean).join(" | ")).join("\n");
  }
  if (/\.(txt|csv|tsv|md)$/i.test(name) || file.type.startsWith("text/")) return file.text();
  throw new Error(
    "Format non pris en charge : utilisez un PDF, un Word (.docx) ou un fichier texte.",
  );
}

async function pdfToText(file: File): Promise<string> {
  const pdfjs = await import("pdfjs-dist");
  const workerMod = (await import(
    /* @vite-ignore */ "pdfjs-dist/build/pdf.worker.min.mjs?url"
  )) as { default: string };
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default;
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;

  const pages: string[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const content = await page.getTextContent();
    // Regroupe les morceaux de texte par ligne (même hauteur), de gauche à droite.
    const items = (content.items as { str?: string; transform: number[] }[])
      .filter((it) => it.str && it.str.trim())
      .map((it) => ({ str: it.str!, x: it.transform[4], y: it.transform[5] }))
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const lines: { y: number; parts: string[] }[] = [];
    for (const it of items) {
      const line = lines.find((l) => Math.abs(l.y - it.y) < 3);
      if (line) line.parts.push(it.str);
      else lines.push({ y: it.y, parts: [it.str] });
    }
    pages.push(lines.map((l) => l.parts.join(" ")).join("\n"));
  }
  return pages.join("\n");
}
