import { describe, expect, test } from "bun:test";
import { fetchAllRows, type PageResult } from "@/lib/supabase-all-rows";

// Serveur simulé : plafonne chaque réponse à `cap` lignes, comme PostgREST.
function fakeServer(total: number, cap: number) {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: Array<[number, number]> = [];
  const fetchPage = (from: number, to: number): Promise<PageResult<{ id: number }>> => {
    calls.push([from, to]);
    const end = Math.min(to + 1, from + cap, rows.length);
    return Promise.resolve({ data: rows.slice(from, Math.max(from, end)), error: null });
  };
  return { fetchPage, calls };
}

describe("fetchAllRows", () => {
  test("récupère toutes les lignes au-delà de 1000 (aucune troncature)", async () => {
    const { fetchPage } = fakeServer(2500, 1000);
    const rows = await fetchAllRows(fetchPage);
    expect(rows.length).toBe(2500);
    expect(new Set(rows.map((r) => r.id)).size).toBe(2500);
  });

  test("ne perd rien si le serveur impose une limite plus basse que la page demandée", async () => {
    const { fetchPage } = fakeServer(1234, 500);
    const rows = await fetchAllRows(fetchPage, 1000);
    expect(rows.length).toBe(1234);
  });

  test("liste vide : une seule requête, résultat vide", async () => {
    const { fetchPage, calls } = fakeServer(0, 1000);
    expect(await fetchAllRows(fetchPage)).toEqual([]);
    expect(calls.length).toBe(1);
  });

  test("exactement une page pleine : continue jusqu'à la page vide", async () => {
    const { fetchPage } = fakeServer(1000, 1000);
    const rows = await fetchAllRows(fetchPage);
    expect(rows.length).toBe(1000);
  });

  test("propage l'erreur du serveur sans renvoyer de liste partielle", async () => {
    const failing = (from: number): Promise<PageResult<{ id: number }>> =>
      from === 0
        ? Promise.resolve({ data: [{ id: 1 }], error: null })
        : Promise.resolve({ data: null, error: { message: "boom" } });
    const err = await fetchAllRows(failing, 1).catch((e: unknown) => e);
    expect(err).toEqual({ message: "boom" });
  });
});
