// Pré-devis — bloc texte client d'un poste (pur).
// Liste les fournitures et leurs caractéristiques. Aucun prix d'achat, aucune marge.
// Une donnée absente est signalée, jamais inventée.
// Mise en forme : une fourniture par bloc (tiret, puis quantité indentée), blocs séparés par une ligne vide.
// Une remise du poste est écrite à la fin : libellé d'origine et montant total remisé HT.

export type ClientBlockLine = {
  kind: "fourniture" | "mo";
  designation: string;
  clientDescription: string | null;
  quantity: number | null;
  unit: string | null;
};

export type ClientBlockRemise = {
  labels: string[];
  amountHt: number;
};

const fmtQty = (n: number) => String(Math.round(n * 1000) / 1000).replace(".", ",");
const fmtEur = (n: number) => `${n.toFixed(2).replace(".", ",")} € HT`;

export function clientBlock(
  lines: ClientBlockLine[],
  remise: ClientBlockRemise | null = null,
): string {
  const body = lines
    .filter((l) => l.kind === "fourniture")
    .map((l) => {
      const label = (l.clientDescription?.trim() || l.designation).trim();
      const unit = l.unit?.trim() || "unité à préciser";
      const qty = l.quantity == null ? "à préciser" : `${fmtQty(l.quantity)} ${unit}`;
      return `- ${label}\n  Quantité : ${qty}`;
    })
    .join("\n\n");
  if (!remise) return body;
  const remiseText = [
    remise.labels.length > 1 ? "Remises appliquées :" : "Remise appliquée :",
    ...remise.labels.map((l) => `- ${l}`),
    `Montant total remisé : ${fmtEur(remise.amountHt)}`,
  ].join("\n");
  return body ? `${body}\n\n${remiseText}` : remiseText;
}
