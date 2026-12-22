// File d'attente des écritures hors ligne (phase 2 du mode bureau).
// Une écriture refusée par le réseau est conservée localement puis rejouée dans l'ordre
// dès que la connexion revient. Une écriture refusée par le serveur (droits, validation)
// n'est jamais perdue : elle passe dans une liste « refusées » consultable.
import { supabase } from "@/integrations/supabase/client";
import { currentUserIdOrOffline } from "@/lib/offline-identity";

export type OutboxAction = "insert" | "delete";

export interface OutboxOp {
  id: string;
  userId: string;
  table: string;
  action: OutboxAction;
  payload?: Record<string, unknown>;
  match?: Record<string, unknown>;
  createdAt: number;
  rejectedReason?: string;
}

/** Le réseau est indisponible : l'écriture reste en file et sera rejouée. */
export class NetworkError extends Error {}
/** Le serveur a refusé l'écriture : elle est déplacée dans les refusées. */
export class RejectedError extends Error {}

export interface OutboxStore {
  list(): Promise<OutboxOp[]>;
  add(op: OutboxOp): Promise<void>;
  remove(id: string): Promise<void>;
  addRejected(op: OutboxOp, reason: string): Promise<void>;
}

export type Transport = (op: OutboxOp) => Promise<void>;

export interface FlushResult {
  sent: number;
  rejected: number;
  pending: number;
  stoppedByNetwork: boolean;
}

/** Rejoue la file dans l'ordre. S'arrête à la première panne réseau pour préserver l'ordre. */
export async function flushOutbox(store: OutboxStore, transport: Transport): Promise<FlushResult> {
  const ops = (await store.list()).sort((a, b) => a.createdAt - b.createdAt);
  let sent = 0;
  let rejected = 0;
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i];
    try {
      await transport(op);
      await store.remove(op.id);
      sent++;
    } catch (error) {
      if (error instanceof NetworkError) {
        return { sent, rejected, pending: ops.length - sent - rejected, stoppedByNetwork: true };
      }
      const reason = error instanceof Error ? error.message : String(error);
      await store.addRejected(op, reason);
      await store.remove(op.id);
      rejected++;
    }
  }
  return { sent, rejected, pending: 0, stoppedByNetwork: false };
}

/** Classe une erreur Supabase : panne réseau, refus serveur, ou succès idempotent. */
export function classifySupabaseError(error: { code?: string; message?: string } | null): void {
  if (!error) return;
  // Doublon sur un enregistrement déjà créé : l'écriture est déjà appliquée.
  if (error.code === "23505") return;
  // PostgREST renvoie toujours un code ; sans code, il s'agit d'un échec de transport.
  if (!error.code) throw new NetworkError(error.message ?? "Réseau indisponible");
  throw new RejectedError(error.message ?? error.code);
}

type ErrLike = { code?: string; message?: string };
interface LooseFilter extends PromiseLike<{ error: ErrLike | null }> {
  eq(column: string, value: unknown): LooseFilter;
}
interface LooseTable {
  insert(values: unknown): PromiseLike<{ error: ErrLike | null }>;
  delete(): LooseFilter;
}
// Les tables sont choisies à l'exécution : on utilise une vue typée souplement du client.
const looseClient = supabase as unknown as { from(table: string): LooseTable };

/** Transport réel vers Supabase. Ne rejoue que les écritures de l'utilisateur connecté. */
export function supabaseTransport(currentUserId: string | undefined): Transport {
  return async (op) => {
    if (!currentUserId || op.userId !== currentUserId) {
      // Écriture d'un autre compte : elle reste en file, elle n'est pas envoyée.
      throw new NetworkError("Compte différent : écriture conservée");
    }
    try {
      if (op.action === "insert") {
        const { error } = await looseClient.from(op.table).insert(op.payload);
        classifySupabaseError(error);
      } else {
        let query = looseClient.from(op.table).delete();
        for (const [column, value] of Object.entries(op.match ?? {})) {
          query = query.eq(column, value);
        }
        const { error } = await query;
        classifySupabaseError(error);
      }
    } catch (error) {
      if (error instanceof NetworkError || error instanceof RejectedError) throw error;
      throw new NetworkError(error instanceof Error ? error.message : "Réseau indisponible");
    }
  };
}

// ---------------------------------------------------------------------------
// Stockage local (IndexedDB) et synchronisation automatique.
// ---------------------------------------------------------------------------

const DB_NAME = "pp-outbox";
const PENDING = "pending";
const REJECTED = "rejected";

function openOutboxDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore(PENDING, { keyPath: "id" });
      req.result.createObjectStore(REJECTED, { keyPath: "id" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(
  store: string,
  mode: IDBTransactionMode,
  op: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openOutboxDb();
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(store, mode);
      const req = op(t.objectStore(store));
      t.oncomplete = () => resolve(req.result);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error);
    });
  } finally {
    db.close();
  }
}

export const idbOutboxStore: OutboxStore = {
  list: () => tx<OutboxOp[]>(PENDING, "readonly", (s) => s.getAll()),
  add: async (op) => {
    await tx(PENDING, "readwrite", (s) => s.put(op));
  },
  remove: async (id) => {
    await tx(PENDING, "readwrite", (s) => s.delete(id));
  },
  addRejected: async (op, reason) => {
    await tx(REJECTED, "readwrite", (s) => s.put({ ...op, rejectedReason: reason }));
  },
};

/** Liste les écritures refusées par le serveur, à afficher ou à traiter. */
export function listRejectedOps(): Promise<OutboxOp[]> {
  return tx<OutboxOp[]>(REJECTED, "readonly", (s) => s.getAll());
}

/** Ajoute une écriture à la file locale. Appelé quand le réseau est absent. */
export function enqueueOp(op: OutboxOp): Promise<void> {
  return idbOutboxStore.add(op);
}

/** Rejoue la file avec la session courante. Sans effet si la file est vide. */
export async function syncOutbox(): Promise<FlushResult | null> {
  if (typeof window === "undefined" || typeof indexedDB === "undefined") return null;
  const userId = await currentUserIdOrOffline();
  if (!userId) return null;
  return flushOutbox(idbOutboxStore, supabaseTransport(userId));
}

let syncStarted = false;

/** Synchronise au retour du réseau et périodiquement. À appeler une seule fois au démarrage. */
export function startOutboxSync(): void {
  if (syncStarted || typeof window === "undefined") return;
  syncStarted = true;
  const run = () => {
    void syncOutbox().catch(() => undefined);
  };
  window.addEventListener("online", run);
  window.setInterval(run, 30_000);
  run();
}
