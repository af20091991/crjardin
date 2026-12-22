import { describe, expect, test } from "bun:test";
import { PILOT_AUTO_REFRESH_MS, STALE_AFTER_MS, resourceState } from "../pilot-data-state";

describe("rafraîchissement du tableau de bord", () => {
  test("le rechargement automatique intervient avant que les données soient jugées périmées", () => {
    expect(PILOT_AUTO_REFRESH_MS).toBeLessThan(STALE_AFTER_MS);
  });

  test("une donnée rechargée automatiquement n'est jamais signalée comme périmée", () => {
    const updatedAt = Date.now() - PILOT_AUTO_REFRESH_MS;
    const state = resourceState("pilot-entries", "Lignes CA", {
      data: [{ id: 1 }],
      isError: false,
      isPending: false,
      isFetching: false,
      dataUpdatedAt: updatedAt,
      isStale: true,
      error: null,
      refetch: () => undefined,
    });
    expect(state.status).toBe("success");
  });
});
