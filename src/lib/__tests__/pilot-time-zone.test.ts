import { describe, expect, test } from "bun:test";
import { classifyClientZone } from "@/lib/pilot-client-zone";

const base = { caHt: 1000 };

describe("classifyClientZone (taux horaire net vs cible nette)", () => {
  test("client rentable au taux net, temps faible : stratégique", () => {
    expect(classifyClientZone({ ...base, hours: 5, netRate: 60 }, 10, 45)).toBe("strategique");
  });
  test("client rentable au taux net, temps élevé : à optimiser, pas chronophage", () => {
    expect(classifyClientZone({ ...base, hours: 50, netRate: 60 }, 10, 45)).toBe("a_optimiser");
  });
  test("taux net sous la cible, temps élevé : chronophage", () => {
    expect(classifyClientZone({ ...base, hours: 50, netRate: 20 }, 10, 45)).toBe("chronophage");
  });
  test("taux net sous la cible, temps faible : à développer", () => {
    expect(classifyClientZone({ ...base, hours: 5, netRate: 20 }, 10, 45)).toBe("a_developper");
  });
  test("pas de charges donc pas de taux net : non classé, aucune valeur de repli", () => {
    expect(classifyClientZone({ ...base, hours: 5, netRate: null }, 10, 45)).toBe("non_classe");
  });
  test("pas de temps : non classé", () => {
    expect(classifyClientZone({ ...base, hours: 0, netRate: 60 }, 10, 45)).toBe("non_classe");
  });
});
