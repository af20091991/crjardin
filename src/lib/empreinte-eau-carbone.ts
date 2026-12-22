// Empreinte eau + carbone des chantiers — logique métier pure (aucune requête, aucun rendu).
// Règles :
// - aucun facteur n'est inventé : un facteur est utilisable uniquement s'il est « valide » et chiffré ;
// - une donnée ou un facteur manquant rend le total indisponible (null), jamais zéro ;
// - les hypothèses sont explicites et exposées dans les lignes de détail.

export const FACTOR_CODES = {
  gazole: "carburant_gazole",
  utilitaire: "transport_utilitaire",
  eau: "eau_arrosage",
  eauReseau: "eau_reseau_carbone",
  terre: "materiau_terre_vegetale",
  amendement: "materiau_amendement",
  paillage: "materiau_paillage",
  vegetal: "vegetal_conteneur",
} as const;

export interface CarbonFactor {
  code: string;
  label: string;
  unit: string;
  value: number | null;
  status: "a_sourcer" | "valide";
  source: string;
}

export type FactorMap = Record<string, CarbonFactor>;

/** Hypothèse explicite : trajet fournisseur/chantier compté en aller-retour. */
export const ROUND_TRIP_FACTOR = 2;

export interface MaterialLine {
  /** Code du facteur (unité du facteur : kg CO2e par unité de quantité). */
  factorCode: string;
  label: string;
  /** Quantité exprimée dans l'unité du facteur ; null = non quantifiée. */
  quantity: number | null;
}

export interface WorksiteImpactInputs {
  surfaceM2: number | null;
  distanceKm: number | null;
  engineFuelLitres: number | null;
  materials: MaterialLine[];
  /** Fournitures non rattachables : chaque motif rend le carbone « données insuffisantes ». */
  materialsMissing: string[];
}

export interface ImpactLine {
  label: string;
  /** kg CO2e ou litres d'eau selon la ligne ; null = non calculable. */
  value: number | null;
  unit: string;
  /** Motif d'indisponibilité, affiché à l'utilisateur. */
  missing: string | null;
}

export interface WorksiteImpact {
  carbonKgCo2e: number | null;
  waterLitres: number | null;
  carbonLines: ImpactLine[];
  waterLines: ImpactLine[];
  missing: string[];
  complete: boolean;
}

/** Un facteur n'est utilisable que s'il est validé et chiffré. */
export function usableFactor(factors: FactorMap, code: string): number | null {
  const f = factors[code];
  if (!f || f.status !== "valide" || f.value === null || !Number.isFinite(f.value)) return null;
  return f.value;
}

function missingFactorMessage(factors: FactorMap, code: string): string {
  const f = factors[code];
  const name = f?.label ?? code;
  return `facteur non validé : ${name}`;
}

function line(
  label: string,
  unit: string,
  value: number | null,
  missing: string | null,
): ImpactLine {
  return { label, unit, value, missing: value === null ? missing : null };
}

function sumOrNull(lines: ImpactLine[]): number | null {
  if (lines.some((l) => l.value === null)) return null;
  return lines.reduce((acc, l) => acc + (l.value ?? 0), 0);
}

export function computeWorksiteImpact(
  inputs: WorksiteImpactInputs,
  factors: FactorMap,
): WorksiteImpact {
  const carbonLines: ImpactLine[] = [];
  const waterLines: ImpactLine[] = [];

  // Carburant des engins.
  const gazole = usableFactor(factors, FACTOR_CODES.gazole);
  if (inputs.engineFuelLitres === null) {
    carbonLines.push(line("Engins (carburant)", "kg CO2e", null, "litres d'engins non renseignés"));
  } else if (gazole === null) {
    carbonLines.push(
      line(
        "Engins (carburant)",
        "kg CO2e",
        null,
        missingFactorMessage(factors, FACTOR_CODES.gazole),
      ),
    );
  } else {
    carbonLines.push(line("Engins (carburant)", "kg CO2e", inputs.engineFuelLitres * gazole, null));
  }

  // Transport aller-retour depuis l'adresse de référence.
  const utilitaire = usableFactor(factors, FACTOR_CODES.utilitaire);
  if (inputs.distanceKm === null) {
    carbonLines.push(line("Transport", "kg CO2e", null, "distance non renseignée"));
  } else if (utilitaire === null) {
    carbonLines.push(
      line("Transport", "kg CO2e", null, missingFactorMessage(factors, FACTOR_CODES.utilitaire)),
    );
  } else {
    carbonLines.push(
      line(
        "Transport (aller-retour)",
        "kg CO2e",
        inputs.distanceKm * ROUND_TRIP_FACTOR * utilitaire,
        null,
      ),
    );
  }

  // Matériaux : chaque ligne utilise son propre facteur.
  for (const reason of inputs.materialsMissing) {
    carbonLines.push(line("Matériaux", "kg CO2e", null, reason));
  }
  for (const m of inputs.materials) {
    const f = usableFactor(factors, m.factorCode);
    if (m.quantity === null) {
      carbonLines.push(line(m.label, "kg CO2e", null, "quantité non précisée"));
    } else if (f === null) {
      carbonLines.push(line(m.label, "kg CO2e", null, missingFactorMessage(factors, m.factorCode)));
    } else {
      carbonLines.push(line(m.label, "kg CO2e", m.quantity * f, null));
    }
  }

  // Eau d'arrosage prévisionnelle (première année).
  const eau = usableFactor(factors, FACTOR_CODES.eau);
  if (inputs.surfaceM2 === null) {
    waterLines.push(line("Arrosage (première année)", "L", null, "surface non renseignée"));
  } else if (eau === null) {
    waterLines.push(
      line("Arrosage (première année)", "L", null, missingFactorMessage(factors, FACTOR_CODES.eau)),
    );
  } else {
    waterLines.push(line("Arrosage (première année)", "L", inputs.surfaceM2 * eau, null));
  }

  // Carbone de l'eau d'arrosage : volume (L) × facteur eau de réseau (kg CO2e/m³).
  const eauReseau = usableFactor(factors, FACTOR_CODES.eauReseau);
  const waterVolume = waterLines[0]?.value ?? null;
  if (waterVolume === null) {
    carbonLines.push(
      line("Arrosage (carbone de l'eau)", "kg CO2e", null, "volume d'arrosage non calculé"),
    );
  } else if (eauReseau === null) {
    carbonLines.push(
      line(
        "Arrosage (carbone de l'eau)",
        "kg CO2e",
        null,
        missingFactorMessage(factors, FACTOR_CODES.eauReseau),
      ),
    );
  } else {
    carbonLines.push(
      line("Arrosage (carbone de l'eau)", "kg CO2e", (waterVolume / 1000) * eauReseau, null),
    );
  }

  const carbonKgCo2e = sumOrNull(carbonLines);
  const waterLitres = sumOrNull(waterLines);
  const missing = [...carbonLines, ...waterLines]
    .filter((l) => l.missing !== null)
    .map((l) => `${l.label} : ${l.missing}`);

  return {
    carbonKgCo2e,
    waterLitres,
    carbonLines,
    waterLines,
    missing,
    complete: carbonKgCo2e !== null && waterLitres !== null,
  };
}
