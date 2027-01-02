// E-Jumpy — contrôles de transport (charge utile, remorquage, charge verticale).
// Logique pure : les limites viennent des paramètres sourcés du véhicule.
// Sans donnée, aucun contrôle n'est déclaré « conforme » : le résultat est « donnees_insuffisantes ».

export interface TransportLimits {
  payloadKg: number | null;
  towingBrakedKg: number | null;
  towingUnbrakedKg: number | null;
  verticalLoadMaxKg: number | null;
}

export interface TransportInput {
  loadKg: number | null;
  trailerMassKg: number | null;
  trailerBraked: boolean;
  verticalLoadKg: number | null;
}

export type CheckStatus = "conforme" | "depassement" | "donnees_insuffisantes";

export interface CheckResult {
  status: CheckStatus;
  message: string;
}

function checkLimit(value: number | null, limit: number | null, label: string): CheckResult {
  if (value === null || Number.isNaN(value)) {
    return { status: "donnees_insuffisantes", message: `${label} : valeur non renseignée.` };
  }
  if (limit === null) {
    return { status: "donnees_insuffisantes", message: `${label} : limite non renseignée.` };
  }
  if (value <= limit) {
    return { status: "conforme", message: `${label} : ${value} kg, limite ${limit} kg.` };
  }
  return {
    status: "depassement",
    message: `${label} : ${value} kg dépasse la limite de ${limit} kg.`,
  };
}

/** Contrôle la charge utile, la remorque (freinée ou non) et la charge verticale. */
export function checkTransport(limits: TransportLimits, input: TransportInput) {
  const payload = checkLimit(input.loadKg, limits.payloadKg, "Charge utile");
  const towingLimit = input.trailerBraked ? limits.towingBrakedKg : limits.towingUnbrakedKg;
  const towing = checkLimit(
    input.trailerMassKg,
    towingLimit,
    input.trailerBraked ? "Remorque freinée" : "Remorque non freinée",
  );
  const vertical = checkLimit(
    input.verticalLoadKg,
    limits.verticalLoadMaxKg,
    "Charge verticale à l'attelage",
  );
  return { payload, towing, vertical };
}
