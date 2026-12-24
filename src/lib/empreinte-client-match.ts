// Correspondance fiche client ↔ chantier pour l'empreinte. Fonction pure, sans accès réseau.
import type { MappingClient } from "@/lib/mapping";

export type ClientMatch =
  | { status: "unique"; client: MappingClient }
  | { status: "none" }
  | { status: "ambiguous"; count: number };

function normalizeName(value: string | null | undefined): string {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

/** Trouve la fiche client dont le nom correspond exactement (sans casse ni accents) au libellé du chantier. */
export function matchClientByName(label: string, clients: MappingClient[]): ClientMatch {
  const wanted = normalizeName(label);
  if (!wanted) return { status: "none" };
  const hits = clients.filter(
    (c) => normalizeName(c.name) === wanted && (c.address ?? "").trim() !== "",
  );
  if (hits.length === 0) return { status: "none" };
  if (hits.length > 1) return { status: "ambiguous", count: hits.length };
  return { status: "unique", client: hits[0] };
}
