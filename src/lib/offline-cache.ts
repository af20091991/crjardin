// Cache hors ligne de lecture (phase 1 du mode bureau).
// Persiste l'état des requêtes TanStack Query dans IndexedDB pour afficher les
// dernières données connues quand le réseau est absent. Aucune dépendance ajoutée.
// Les données sont purgées à la déconnexion et isolées par compte utilisateur.
import type { QueryClient } from "@tanstack/react-query";
import { dehydrate, hydrate } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const DB_NAME = "pp-offline";
const STORE = "snapshots";
const KEY = "query-cache";
// Incrémenter lors d'un changement de format du cache : l'ancien cache est ignoré.
const CACHE_VERSION = 1;
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const SAVE_DELAY_MS = 1000;

type Snapshot = {
  version: number;
  userId: string;
  savedAt: number;
  state: ReturnType<typeof dehydrate>;
};

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function idbRequest<T>(
  mode: IDBTransactionMode,
  op: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode);
      const req = op(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function readSnapshot(): Promise<Snapshot | undefined> {
  return idbRequest<Snapshot | undefined>("readonly", (s) => s.get(KEY));
}

async function writeSnapshot(snapshot: Snapshot): Promise<void> {
  await idbRequest("readwrite", (s) => s.put(snapshot, KEY));
}

export async function clearOfflineCache(): Promise<void> {
  await idbRequest("readwrite", (s) => s.delete(KEY));
}

export async function attachOfflineCache(queryClient: QueryClient): Promise<void> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return;

  const { data } = await supabase.auth.getSession();
  const userId = data.session?.user.id;

  // Restauration : uniquement si le cache appartient au compte courant et n'est pas périmé.
  if (userId) {
    try {
      const saved = await readSnapshot();
      const fresh = saved && Date.now() - saved.savedAt < MAX_AGE_MS;
      if (saved && fresh && saved.version === CACHE_VERSION && saved.userId === userId) {
        hydrate(queryClient, saved.state);
      }
    } catch {
      // Cache illisible : on repart de zéro, sans bloquer l'application.
    }
  }

  // Sauvegarde : débouncée, seulement les requêtes réussies, pour éviter de figer une erreur.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const save = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const current = (await supabase.auth.getSession()).data.session?.user.id;
      if (!current) return;
      try {
        await writeSnapshot({
          version: CACHE_VERSION,
          userId: current,
          savedAt: Date.now(),
          state: dehydrate(queryClient, {
            shouldDehydrateQuery: (q) => q.state.status === "success",
          }),
        });
      } catch {
        // Échec d'écriture (quota, mode privé) : sans conséquence pour l'application.
      }
    }, SAVE_DELAY_MS);
  };
  queryClient.getQueryCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success") save();
  });

  // Déconnexion : purge du cache et du contenu mémoire, quel que soit le déclencheur.
  supabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_OUT") {
      clearTimeout(timer);
      queryClient.clear();
      void clearOfflineCache().catch(() => undefined);
    }
  });
}
