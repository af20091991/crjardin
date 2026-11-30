// Pré-devis — montant des remises d'un poste (pur).
// Une remise est lue dans le devis (« Remise de 20% sur le poste … ») ; son montant est calculé
// à partir des lignes : quantité × PU avant remise, moins le HT de la ligne.
// Aucun montant n'est estimé : une ligne sans quantité ni PU rend le calcul « partiel », signalé.

export type RemiseRow = {
  quantity: number | null;
  pu: number | null;
  ht: number | null;
};

export type PosteRemiseTotal = {
  /** Montant remisé HT du poste (somme des remises de ligne). */
  amountHt: number;
  /** Montant HT des lignes avant remise, sur les seules lignes remisées. */
  baseHt: number;
  /** Taux réel calculé, en %, arrondi au centième. */
  percent: number;
  /** Vrai si certaines lignes n'ont pas de quantité ou de PU : le montant est alors un minimum. */
  partial: boolean;
};

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Null quand aucune ligne n'est remisée (ou que les lignes ne permettent pas de le constater). */
export function posteRemiseTotal(rows: RemiseRow[]): PosteRemiseTotal | null {
  let amountHt = 0;
  let baseHt = 0;
  let partial = false;
  for (const r of rows) {
    if (r.quantity == null || r.pu == null || r.ht == null) {
      partial = true;
      continue;
    }
    const before = round2(r.quantity * r.pu);
    const diff = round2(before - r.ht);
    // Un écart négatif ou de l'ordre du centime est un arrondi, pas une remise.
    if (diff >= 0.01) {
      amountHt = round2(amountHt + diff);
      baseHt = round2(baseHt + before);
    }
  }
  if (amountHt === 0 || baseHt <= 0) return null;
  return {
    amountHt,
    baseHt,
    percent: round2((amountHt / baseHt) * 100),
    partial,
  };
}

/** Vrai si le taux annoncé dans le devis correspond au montant calculé (tolérance 0,1 point). */
export function remiseMatchesPercent(announced: number | null, total: PosteRemiseTotal): boolean {
  return announced != null && Math.abs(announced - total.percent) <= 0.1;
}

/** Remises d'un poste pour l'écran et le texte client : libellés d'origine et montant calculé. */
export type PosteRemiseInfo = {
  labels: string[];
  total: PosteRemiseTotal | null;
};

/** Null s'il n'y a ni libellé de remise ni montant calculable. */
export function posteRemiseInfo(
  remises: Array<{ label: string }>,
  rows: RemiseRow[],
): PosteRemiseInfo | null {
  const labels = remises.map((r) => r.label);
  const total = posteRemiseTotal(rows);
  if (labels.length === 0 && total == null) return null;
  return { labels, total };
}
