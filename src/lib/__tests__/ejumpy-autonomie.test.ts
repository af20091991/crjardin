import { describe, expect, test } from "bun:test";
import { DEFAULT_SAFETY_RESERVE_PCT, computeSegment } from "../ejumpy-autonomie";

// Valeurs de TEST uniquement (fixtures arithmétiques) : ce ne sont pas des données du véhicule.
const CAP = 60; // kWh utiles, fixture
const BASE = {
  distanceKm: 100,
  consumptionKwhPer100Km: 20, // fixture : 100 km * 20 kWh/100 km = 20 kWh
  batteryStartKwh: 50,
  usableCapacityKwh: CAP,
  safetyReservePct: 15,
};

describe("ejumpy autonomie — calcul par segment", () => {
  test("la réserve par défaut du cahier est 15 %", () => {
    expect(DEFAULT_SAFETY_RESERVE_PCT).toBe(15);
  });

  test("cas nominal : énergie, batterie à l'arrivée, réserve et marge", () => {
    const r = computeSegment(BASE);
    expect(r.status).toBe("suffisant");
    expect(r.energyKwh).toBeCloseTo(20, 6); // 100 * 20 / 100
    expect(r.batteryEndKwh).toBeCloseTo(30, 6); // 50 - 20
    expect(r.batteryEndPct).toBeCloseTo(50, 6); // 30 / 60
    expect(r.reserveKwh).toBeCloseTo(9, 6); // 60 * 15 %
    expect(r.marginKwh).toBeCloseTo(21, 6); // 30 - 9
    expect(r.rechargeNeededKwh).toBe(0);
    expect(r.issues).toEqual([]);
  });

  test("énergie insuffisante : recharge nécessaire pour atteindre la réserve", () => {
    const r = computeSegment({ ...BASE, batteryStartKwh: 20 }); // arrivée à 0, réserve 9
    expect(r.status).toBe("energie_insuffisante");
    expect(r.batteryEndKwh).toBe(0); // plancher à 0, jamais négatif
    expect(r.marginKwh).toBeCloseTo(-9, 6);
    expect(r.rechargeNeededKwh).toBeCloseTo(9, 6);
  });

  test("énergie strictement égale à la réserve : suffisant (bord inclus)", () => {
    // arrivée = 9 kWh = réserve exacte
    const r = computeSegment({ ...BASE, batteryStartKwh: 29 });
    expect(r.batteryEndKwh).toBeCloseTo(9, 6);
    expect(r.status).toBe("suffisant");
    expect(r.rechargeNeededKwh).toBe(0);
  });

  test("capacité utile non confirmée : aucun chiffre n'est produit", () => {
    const r = computeSegment({ ...BASE, usableCapacityKwh: null });
    expect(r.status).toBe("donnees_insuffisantes");
    expect(r.energyKwh).toBeNull();
    expect(r.batteryEndKwh).toBeNull();
    expect(r.issues).toEqual(["capacite_utile_non_confirmee"]);
  });

  test("distance négative refusée", () => {
    const r = computeSegment({ ...BASE, distanceKm: -1 });
    expect(r.status).toBe("entree_invalide");
    expect(r.issues).toContain("distance");
  });

  test("consommation nulle ou absente refusée", () => {
    expect(computeSegment({ ...BASE, consumptionKwhPer100Km: 0 }).status).toBe("entree_invalide");
    expect(computeSegment({ ...BASE, consumptionKwhPer100Km: Number.NaN }).issues).toContain(
      "consommation",
    );
  });

  test("batterie au départ supérieure à la capacité utile refusée", () => {
    const r = computeSegment({ ...BASE, batteryStartKwh: 61 });
    expect(r.status).toBe("entree_invalide");
    expect(r.issues).toEqual(["batterie_depart_superieure_capacite"]);
  });

  test("distance nulle : pas d'énergie consommée", () => {
    const r = computeSegment({ ...BASE, distanceKm: 0 });
    expect(r.energyKwh).toBe(0);
    expect(r.batteryEndKwh).toBe(50);
  });

  test("réserve à 0 % : arrivée à 0 kWh suffisante", () => {
    const r = computeSegment({ ...BASE, batteryStartKwh: 20, safetyReservePct: 0 });
    expect(r.reserveKwh).toBe(0);
    expect(r.status).toBe("suffisant");
  });
});
