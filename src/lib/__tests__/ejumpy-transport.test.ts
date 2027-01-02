import { describe, expect, it } from "bun:test";
import { checkTransport, type TransportLimits } from "@/lib/ejumpy-transport";

// Valeurs de test explicites, non des données véhicule.
const LIMITS: TransportLimits = {
  payloadKg: 1000,
  towingBrakedKg: 1000,
  towingUnbrakedKg: 750,
  verticalLoadMaxKg: 60,
};

describe("checkTransport", () => {
  it("déclare conforme une charge dans les limites", () => {
    const r = checkTransport(LIMITS, {
      loadKg: 900,
      trailerMassKg: 700,
      trailerBraked: false,
      verticalLoadKg: 50,
    });
    expect(r.payload.status).toBe("conforme");
    expect(r.towing.status).toBe("conforme");
    expect(r.vertical.status).toBe("conforme");
  });

  it("signale un dépassement de charge utile", () => {
    const r = checkTransport(LIMITS, {
      loadKg: 1001,
      trailerMassKg: null,
      trailerBraked: false,
      verticalLoadKg: null,
    });
    expect(r.payload.status).toBe("depassement");
  });

  it("utilise la limite de remorque freinée ou non freinée", () => {
    const base = { loadKg: null, verticalLoadKg: null };
    expect(
      checkTransport(LIMITS, { ...base, trailerMassKg: 800, trailerBraked: true }).towing.status,
    ).toBe("conforme");
    expect(
      checkTransport(LIMITS, { ...base, trailerMassKg: 800, trailerBraked: false }).towing.status,
    ).toBe("depassement");
  });

  it("ne déclare jamais conforme une donnée absente", () => {
    const r = checkTransport(
      { ...LIMITS, verticalLoadMaxKg: null },
      { loadKg: null, trailerMassKg: null, trailerBraked: false, verticalLoadKg: 10 },
    );
    expect(r.payload.status).toBe("donnees_insuffisantes");
    expect(r.towing.status).toBe("donnees_insuffisantes");
    expect(r.vertical.status).toBe("donnees_insuffisantes");
  });
});
