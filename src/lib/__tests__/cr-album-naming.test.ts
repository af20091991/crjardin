import { describe, expect, test } from "bun:test";
import { crAlbumBaseName, planCrAlbumNames } from "@/lib/cr-album-naming";

describe("crAlbumBaseName", () => {
  test("nomme l'album d'après le mois de la date d'intervention", () => {
    expect(crAlbumBaseName("2026-12-03")).toBe("Intervention décembre 2026");
    expect(crAlbumBaseName("2026-11-30")).toBe("Intervention novembre 2026");
  });

  test("date invalide → null", () => {
    expect(crAlbumBaseName("")).toBeNull();
    expect(crAlbumBaseName("2026-13-01")).toBeNull();
  });
});

describe("planCrAlbumNames", () => {
  test("un seul CR dans le mois : pas de numéro", () => {
    const plan = planCrAlbumNames([
      { id: "a", intervention_date: "2026-12-03", created_at: "2026-12-03T08:00:00Z" },
    ]);
    expect(plan.get("a")).toBe("Intervention décembre 2026");
  });

  test("plusieurs CR dans le même mois : numérotés par date puis création", () => {
    const plan = planCrAlbumNames([
      { id: "b", intervention_date: "2026-12-10", created_at: "2026-12-01T08:00:00Z" },
      { id: "a", intervention_date: "2026-12-03", created_at: "2026-12-05T08:00:00Z" },
    ]);
    expect(plan.get("a")).toBe("Intervention décembre 2026 n°1");
    expect(plan.get("b")).toBe("Intervention décembre 2026 n°2");
  });

  test("le numéro d'un CR existant change quand un second arrive dans le mois", () => {
    const first = planCrAlbumNames([
      { id: "a", intervention_date: "2026-12-03", created_at: "2026-12-03T08:00:00Z" },
    ]);
    expect(first.get("a")).toBe("Intervention décembre 2026");

    const second = planCrAlbumNames([
      { id: "a", intervention_date: "2026-12-03", created_at: "2026-12-03T08:00:00Z" },
      { id: "c", intervention_date: "2026-12-20", created_at: "2026-12-20T08:00:00Z" },
    ]);
    expect(second.get("a")).toBe("Intervention décembre 2026 n°1");
    expect(second.get("c")).toBe("Intervention décembre 2026 n°2");
  });

  test("les mois sont numérotés indépendamment", () => {
    const plan = planCrAlbumNames([
      { id: "a", intervention_date: "2026-11-27", created_at: "2026-11-27T08:00:00Z" },
      { id: "b", intervention_date: "2026-12-02", created_at: "2026-12-02T08:00:00Z" },
    ]);
    expect(plan.get("a")).toBe("Intervention novembre 2026");
    expect(plan.get("b")).toBe("Intervention décembre 2026");
  });

  test("hors périmètre (avant le 25/11/2026) : absent du plan", () => {
    const plan = planCrAlbumNames([
      { id: "old", intervention_date: "2026-11-24", created_at: "2026-11-24T08:00:00Z" },
      { id: "edge", intervention_date: "2026-11-25", created_at: "2026-11-25T08:00:00Z" },
    ]);
    expect(plan.has("old")).toBe(false);
    expect(plan.get("edge")).toBe("Intervention novembre 2026");
  });
});
