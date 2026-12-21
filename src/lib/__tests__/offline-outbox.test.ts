import { describe, expect, test } from "bun:test";
import {
  NetworkError,
  RejectedError,
  classifySupabaseError,
  flushOutbox,
  type OutboxOp,
  type OutboxStore,
} from "../offline-outbox";

function memoryStore(initial: OutboxOp[]) {
  const pending = new Map(initial.map((op) => [op.id, op]));
  const rejected: { op: OutboxOp; reason: string }[] = [];
  const store: OutboxStore = {
    async list() {
      return [...pending.values()];
    },
    async add(op) {
      pending.set(op.id, op);
    },
    async remove(id) {
      pending.delete(id);
    },
    async addRejected(op, reason) {
      rejected.push({ op, reason });
    },
  };
  return { store, pending, rejected };
}

const op = (id: string, createdAt: number): OutboxOp => ({
  id,
  userId: "u1",
  table: "favorite_tasks",
  action: "insert",
  payload: { id, label: id },
  createdAt,
});

describe("flushOutbox", () => {
  test("rejoue dans l'ordre de création et vide la file", async () => {
    const { store, pending } = memoryStore([op("b", 2), op("a", 1)]);
    const seen: string[] = [];
    const result = await flushOutbox(store, async (o) => {
      seen.push(o.id);
    });
    expect(seen).toEqual(["a", "b"]);
    expect(result).toEqual({ sent: 2, rejected: 0, pending: 0, stoppedByNetwork: false });
    expect(pending.size).toBe(0);
  });

  test("s'arrête à la première panne réseau sans perdre les écritures restantes", async () => {
    const { store, pending } = memoryStore([op("a", 1), op("b", 2), op("c", 3)]);
    const result = await flushOutbox(store, async (o) => {
      if (o.id === "b") throw new NetworkError("hors ligne");
    });
    expect(result.stoppedByNetwork).toBe(true);
    expect(result.sent).toBe(1);
    expect([...pending.keys()].sort()).toEqual(["b", "c"]);
  });

  test("un refus serveur est déplacé dans les refusées sans bloquer la suite", async () => {
    const { store, pending, rejected } = memoryStore([op("a", 1), op("b", 2)]);
    const result = await flushOutbox(store, async (o) => {
      if (o.id === "a") throw new RejectedError("permission denied");
    });
    expect(result).toEqual({ sent: 1, rejected: 1, pending: 0, stoppedByNetwork: false });
    expect(rejected.map((r) => r.op.id)).toEqual(["a"]);
    expect(rejected[0].reason).toBe("permission denied");
    expect(pending.size).toBe(0);
  });
});

function thrownBy(fn: () => void): unknown {
  try {
    fn();
    return undefined;
  } catch (error) {
    return error;
  }
}

describe("classifySupabaseError", () => {
  test("pas d'erreur : succès", () => {
    expect(thrownBy(() => classifySupabaseError(null))).toBe(undefined);
  });
  test("doublon 23505 : considéré comme appliqué", () => {
    expect(thrownBy(() => classifySupabaseError({ code: "23505", message: "duplicate" }))).toBe(
      undefined,
    );
  });
  test("erreur sans code : panne réseau", () => {
    expect(
      thrownBy(() => classifySupabaseError({ message: "Failed to fetch" })) instanceof NetworkError,
    ).toBe(true);
  });
  test("erreur avec code PostgREST : refus serveur", () => {
    const err = thrownBy(() =>
      classifySupabaseError({ code: "42501", message: "permission denied" }),
    );
    expect(err instanceof RejectedError).toBe(true);
  });
});
