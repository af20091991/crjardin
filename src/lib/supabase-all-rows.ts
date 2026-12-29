// Lecture complète d'une table Supabase, par pages.
//
// PostgREST limite chaque réponse (1000 lignes par défaut). Une requête sans
// pagination renvoie donc silencieusement une liste tronquée dès que la table
// dépasse cette limite. Cet utilitaire parcourt toutes les pages jusqu'à obtenir
// une page vide : il ne s'arrête jamais sur une taille de page supposée, ce qui
// reste juste même si le serveur impose une limite inférieure.
//
// La requête fournie doit être triée de façon stable (colonne unique en dernier
// critère), sinon des lignes peuvent être dupliquées ou manquantes d'une page à l'autre.

export interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
}

export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = 1000,
): Promise<T[]> {
  const out: T[] = [];
  let from = 0;
  for (;;) {
    const { data, error } = await fetchPage(from, from + pageSize - 1);
    if (error) throw error;
    const chunk = data ?? [];
    if (chunk.length === 0) break;
    out.push(...chunk);
    // On avance du nombre de lignes reçues, pas de la taille demandée :
    // le serveur peut renvoyer moins que demandé (plafond).
    from += chunk.length;
  }
  return out;
}
