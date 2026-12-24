import { describe, expect, it } from "bun:test";
import { matchClientByName } from "@/lib/empreinte-client-match";
import type { MappingClient } from "@/lib/mapping";

const client = (id: string, name: string, address: string | null): MappingClient => ({
  id,
  name,
  address,
  phone: null,
  email: null,
  lifecycle_status: null,
  contract_type: null,
  frequency: null,
});

const clients = [
  client("1", "Dupont Jean", "1 rue A, 34000 Montpellier"),
  client("2", "Martin Élise", "2 rue B, 34000 Montpellier"),
  client("3", "Martin Élise", "3 rue C, 34000 Montpellier"),
  client("4", "Sans Adresse", null),
];

describe("Distance chantier — correspondance fiche client", () => {
  it("retrouve une fiche unique, sans tenir compte de la casse ni des accents", () => {
    const m = matchClientByName("  dupont  jean ", clients);
    expect(m.status).toBe("unique");
    expect(matchClientByName("Dupont Jean", clients).status).toBe("unique");
  });

  it("refuse une correspondance ambiguë (deux fiches au même nom)", () => {
    expect(matchClientByName("Martin Elise", clients)).toEqual({ status: "ambiguous", count: 2 });
  });

  it("ne propose rien pour une fiche sans adresse ou un nom absent", () => {
    expect(matchClientByName("Sans Adresse", clients)).toEqual({ status: "none" });
    expect(matchClientByName("Inconnu", clients)).toEqual({ status: "none" });
    expect(matchClientByName("", clients)).toEqual({ status: "none" });
  });
});
