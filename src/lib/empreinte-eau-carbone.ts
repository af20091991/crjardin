// Empreinte eau + carbone des chantiers — logique métier pure (aucune requête, aucun rendu).
// Règles :
// - aucun facteur n'est inventé : un facteur est utilisable uniquement s'il est « valide » ou « estimation » et chiffré ;
// - une donnée ou un facteur manquant rend le total indisponible (null), jamais zéro ;
// - les hypothèses sont explicites et exposées dans les lignes de détail ;
// - l'eau d'arrosage est une fourchette (minimum – maximum) calculée par catégorie de végétaux ;
// - la fiabilité de chaque ligne est déduite du statut de son facteur (validé = élevée, estimation = estimation).

export const FACTOR_CODES = {
  gazole: "carburant_gazole",
  /** Essence SP98 (motobineuse), kgCO2e / L, total amont + combustion (Base Carbone V23). */
  sp98: "carburant_sp98",
  utilitaire: "transport_utilitaire",
  /** Camion 18 t, livraisons (kgCO2e / km, estimatif dérivé). */
  camion: "transport_camion_18t",
  eauReseau: "eau_reseau_carbone",
  terre: "materiau_terre_vegetale",
  amendement: "materiau_amendement",
  paillage: "materiau_paillage",
  /** Végétaux produits sur place : godet 8 cm (kgCO2e / plant). */
  vegetalGodet: "vegetal_godet_8cm",
  /** Végétaux produits sur place, 2 à 5 L (kgCO2e / litre de pot). */
  vegetalLocal: "vegetal_local_par_litre",
  /** Végétaux importés d'Espagne, au-dessus de 5 L (kgCO2e / litre de pot, transport compris). */
  vegetalImport: "vegetal_import_par_litre",
  /** Besoin en eau (L/m², régime établi) par catégorie de végétaux. */
  eauCouvreSolVivaces: "eau_arrosage_couvre_sol_vivaces",
  eauArbustes: "eau_arrosage_arbustes",
  eauArbres: "eau_arrosage_arbres",
} as const;

export interface CarbonFactor {
  code: string;
  label: string;
  unit: string;
  /** Borne basse (ou valeur unique). */
  value: number | null;
  /** Borne haute de la fourchette ; null = valeur unique. */
  valueMax?: number | null;
  /** « estimation » = valeur de travail non sourcée, affichée comme telle dans les résultats. */
  status: "a_sourcer" | "valide" | "estimation";
  source: string;
}

export type FactorMap = Record<string, CarbonFactor>;

/** Hypothèse explicite : trajet compté en aller-retour. */
export const ROUND_TRIP_FACTOR = 2;

/** Hypothèse explicite : motobineuse Honda légère, 2 L de SP98 par heure de fonctionnement (valeur utilisateur, à mesurer). */
export const MOTOBINEUSE_L_PER_HOUR = 2;

/** Hypothèse explicite : temps de fonctionnement de la motobineuse, 1,5 h pour 100 m² (valeur utilisateur). */
export const MOTOBINEUSE_HOURS_PER_100_M2 = 1.5;

/**
 * Majoration du besoin en eau selon l'année après plantation (valeur utilisateur).
 * 1 = +50 %, 2 = +25 %, 3 = entretien (aucune majoration).
 */
export const PLANTING_MAJORATION_BY_YEAR: Record<1 | 2 | 3, number> = {
  1: 1.5,
  2: 1.25,
  3: 1,
};

/** Pondération de chaque niveau de fiabilité (jamais zéro : une estimation compte, à faible poids). */
export const RELIABILITY_WEIGHT = {
  elevee: 1,
  bonne: 0.75,
  moyenne: 0.5,
  faible: 0.25,
  estimation: 0.1,
} as const;

export type ReliabilityLevel = keyof typeof RELIABILITY_WEIGHT;

/** Répartition de la surface d'un chantier entre catégories de végétaux, en %. Doit totaliser 100. */
export interface WateringMix {
  couvreSolVivaces: number;
  arbustes: number;
  arbres: number;
}

export interface Range {
  min: number;
  max: number;
}

export interface MaterialLine {
  /** Code du facteur (unité du facteur : kg CO2e par unité de quantité). */
  factorCode: string;
  label: string;
  /** Quantité exprimée dans l'unité du facteur ; null = non quantifiée. */
  quantity: number | null;
}

export interface WorksiteImpactInputs {
  surfaceM2: number | null;
  /** Distance domicile → chantier (km, aller simple), issue d'un itinéraire externe. */
  distanceKm: number | null;
  /** Vrai si la distance est une valeur moyenne par défaut (non calculée) : fiabilité « estimation ». */
  distanceEstimated?: boolean;
  /** Nombre de jours de chantier : chaque jour, aller-retour du véhicule personnel. */
  workDays: number | null;
  /** Heures de fonctionnement de la motobineuse ; null = non renseignées. */
  motorHours: number | null;
  /** Année après plantation : 1, 2, ou 3 pour l'entretien (sans majoration). */
  plantingYear: 1 | 2 | 3;
  wateringMix: WateringMix | null;
  materials: MaterialLine[];
  /** Fournitures non rattachables : chaque motif rend le carbone « données insuffisantes ». */
  materialsMissing: string[];
}

export interface ImpactLine {
  label: string;
  /** Fourchette (ou valeur unique, min = max) ; null = non calculable. */
  value: Range | null;
  /** kg CO2e ou litres d'eau selon la ligne. */
  unit: string;
  /** Motif d'indisponibilité, affiché à l'utilisateur. */
  missing: string | null;
  /** Vrai si la ligne repose sur une estimation non sourcée. */
  estimated?: boolean;
  /** Niveau de fiabilité déduit de la source du facteur ; null si la ligne n'est pas calculée. */
  reliability: ReliabilityLevel | null;
}

export interface WorksiteImpact {
  carbon: Range | null;
  /** Vrai si le total carbone repose au moins en partie sur une estimation non sourcée. */
  carbonEstimated: boolean;
  water: Range | null;
  carbonLines: ImpactLine[];
  waterLines: ImpactLine[];
  missing: string[];
  complete: boolean;
  /** Fiabilité globale 0–100 ; null si aucune ligne n'est calculée. */
  reliabilityScore: number | null;
}

/** Un facteur n'est utilisable que s'il est validé (ou estimation explicite) et chiffré. */
export function usableFactor(factors: FactorMap, code: string): number | null {
  const f = factors[code];
  const usable = f?.status === "valide" || f?.status === "estimation";
  if (!f || !usable || f.value === null || !Number.isFinite(f.value)) return null;
  return f.value;
}

/** Vrai si le facteur utilisé est une estimation non sourcée. */
export function isEstimatedFactor(factors: FactorMap, code: string): boolean {
  return factors[code]?.status === "estimation";
}

/** Fiabilité déduite du statut d'un facteur : validé = élevée, estimation = estimation, sinon non calculable. */
export function reliabilityOfFactor(factors: FactorMap, code: string): ReliabilityLevel | null {
  const status = factors[code]?.status;
  if (status === "valide") return "elevee";
  if (status === "estimation") return "estimation";
  return null;
}

/** Fourchette d'un facteur validé ; une valeur unique donne min = max. */
export function usableRange(factors: FactorMap, code: string): Range | null {
  const min = usableFactor(factors, code);
  if (min === null) return null;
  const f = factors[code];
  const max = f.valueMax ?? min;
  if (!Number.isFinite(max) || max < min) return null;
  return { min, max };
}

/** Score de fiabilité 0–100 : moyenne pondérée par la contribution maximale de chaque ligne calculée. */
export function reliabilityScore(lines: ImpactLine[]): number | null {
  let weighted = 0;
  let total = 0;
  for (const l of lines) {
    if (l.value === null || l.reliability === null) continue;
    const weight = Math.max(l.value.max, 0);
    weighted += weight * RELIABILITY_WEIGHT[l.reliability];
    total += weight;
  }
  if (total === 0) return null;
  return Math.round((weighted / total) * 100);
}

function missingFactorMessage(factors: FactorMap, code: string): string {
  const f = factors[code];
  const name = f?.label ?? code;
  return `facteur non validé : ${name}`;
}

function line(
  label: string,
  unit: string,
  value: Range | null,
  missing: string | null,
  reliability: ReliabilityLevel | null = null,
  estimated = false,
): ImpactLine {
  const calculated = value !== null;
  return {
    label,
    unit,
    value,
    missing: calculated ? null : missing,
    reliability: calculated ? reliability : null,
    ...(estimated ? { estimated: true } : {}),
  };
}

function scale(r: Range, k: number): Range {
  return { min: r.min * k, max: r.max * k };
}

function sumOrNull(lines: ImpactLine[]): Range | null {
  if (lines.some((l) => l.value === null)) return null;
  return lines.reduce<Range>(
    (acc, l) => ({ min: acc.min + (l.value?.min ?? 0), max: acc.max + (l.value?.max ?? 0) }),
    { min: 0, max: 0 },
  );
}

/** Part de surface pour une catégorie : surface × pourcentage / 100. */
function categoryArea(surface: number, pct: number): number {
  return (surface * pct) / 100;
}

export function computeWorksiteImpact(
  inputs: WorksiteImpactInputs,
  factors: FactorMap,
): WorksiteImpact {
  const carbonLines: ImpactLine[] = [];
  const waterLines: ImpactLine[] = [];

  // Motobineuse : heures × 2 L/h × SP98 (kg CO2e / L).
  const sp98 = usableFactor(factors, FACTOR_CODES.sp98);
  if (inputs.motorHours === null) {
    carbonLines.push(
      line("Motobineuse (SP98)", "kg CO2e", null, "heures de fonctionnement non renseignées"),
    );
  } else if (sp98 === null) {
    carbonLines.push(
      line("Motobineuse (SP98)", "kg CO2e", null, missingFactorMessage(factors, FACTOR_CODES.sp98)),
    );
  } else {
    const v = inputs.motorHours * MOTOBINEUSE_L_PER_HOUR * sp98;
    carbonLines.push(
      line(
        "Motobineuse (SP98)",
        "kg CO2e",
        { min: v, max: v },
        null,
        reliabilityOfFactor(factors, FACTOR_CODES.sp98),
        isEstimatedFactor(factors, FACTOR_CODES.sp98),
      ),
    );
  }

  // Véhicule personnel : distance aller × aller-retour × jours de chantier × facteur utilitaire.
  const utilitaire = usableFactor(factors, FACTOR_CODES.utilitaire);
  if (inputs.distanceKm === null) {
    carbonLines.push(
      line("Transport (véhicule personnel)", "kg CO2e", null, "distance non renseignée"),
    );
  } else if (inputs.workDays === null) {
    carbonLines.push(
      line(
        "Transport (véhicule personnel)",
        "kg CO2e",
        null,
        "nombre de jours de chantier non renseigné",
      ),
    );
  } else if (utilitaire === null) {
    carbonLines.push(
      line(
        "Transport (véhicule personnel)",
        "kg CO2e",
        null,
        missingFactorMessage(factors, FACTOR_CODES.utilitaire),
      ),
    );
  } else {
    const v = inputs.distanceKm * ROUND_TRIP_FACTOR * inputs.workDays * utilitaire;
    const distanceEstimated = inputs.distanceEstimated === true;
    carbonLines.push(
      line(
        "Transport (véhicule personnel)",
        "kg CO2e",
        { min: v, max: v },
        null,
        distanceEstimated ? "estimation" : reliabilityOfFactor(factors, FACTOR_CODES.utilitaire),
        distanceEstimated,
      ),
    );
  }

  // Matériaux : chaque ligne utilise son propre facteur.
  for (const reason of inputs.materialsMissing) {
    carbonLines.push(line("Matériaux", "kg CO2e", null, reason));
  }
  for (const m of inputs.materials) {
    const range = usableRange(factors, m.factorCode);
    if (m.quantity === null) {
      carbonLines.push(line(m.label, "kg CO2e", null, "quantité non précisée"));
    } else if (range === null) {
      carbonLines.push(line(m.label, "kg CO2e", null, missingFactorMessage(factors, m.factorCode)));
    } else {
      carbonLines.push(
        line(
          m.label,
          "kg CO2e",
          scale(range, m.quantity),
          null,
          reliabilityOfFactor(factors, m.factorCode),
          isEstimatedFactor(factors, m.factorCode),
        ),
      );
    }
  }

  // Eau d'arrosage : fourchette par catégorie × majoration de l'année après plantation.
  const majoration = PLANTING_MAJORATION_BY_YEAR[inputs.plantingYear];
  const majorationLabel =
    inputs.plantingYear === 3
      ? "entretien, sans majoration"
      : `${inputs.plantingYear === 1 ? "1re" : "2e"} année, +${Math.round((majoration - 1) * 100)} %`;
  const mix = inputs.wateringMix;
  const mixTotal = mix ? mix.couvreSolVivaces + mix.arbustes + mix.arbres : null;
  const categories: { label: string; pct: number | undefined; code: string }[] = [
    {
      label: "couvre-sol et vivaces",
      pct: mix?.couvreSolVivaces,
      code: FACTOR_CODES.eauCouvreSolVivaces,
    },
    { label: "petits arbustes", pct: mix?.arbustes, code: FACTOR_CODES.eauArbustes },
    { label: "grands arbustes et arbres", pct: mix?.arbres, code: FACTOR_CODES.eauArbres },
  ];
  const mixReason =
    inputs.surfaceM2 === null
      ? "surface non renseignée"
      : mix === null
        ? "répartition des surfaces non renseignée"
        : mixTotal !== null && Math.abs(mixTotal - 100) > 0.01
          ? `répartition des surfaces : ${mixTotal} % (doit faire 100 %)`
          : null;
  for (const c of categories) {
    const label = `Arrosage ${c.label} (${majorationLabel})`;
    if (mixReason !== null) {
      waterLines.push(line(label, "L", null, mixReason));
      continue;
    }
    const range = usableRange(factors, c.code);
    if (range === null) {
      waterLines.push(line(label, "L", null, missingFactorMessage(factors, c.code)));
      continue;
    }
    const area = categoryArea(inputs.surfaceM2 as number, c.pct ?? 0);
    // Besoin en eau : référence utilisateur (plage de besoins moyens), fiabilité moyenne.
    waterLines.push(line(label, "L", scale(range, area * majoration), null, "moyenne"));
  }

  // Carbone de l'eau d'arrosage : volume (L) × facteur eau de réseau (kg CO2e/m³).
  const waterTotal = sumOrNull(waterLines);
  const eauReseau = usableRange(factors, FACTOR_CODES.eauReseau);
  if (waterTotal === null) {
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
      line(
        "Arrosage (carbone de l'eau)",
        "kg CO2e",
        {
          min: (waterTotal.min / 1000) * eauReseau.min,
          max: (waterTotal.max / 1000) * eauReseau.max,
        },
        null,
        reliabilityOfFactor(factors, FACTOR_CODES.eauReseau),
      ),
    );
  }

  const carbon = sumOrNull(carbonLines);
  const water = sumOrNull(waterLines);
  const carbonEstimated = carbonLines.some((l) => l.estimated === true);
  const missing = [...carbonLines, ...waterLines]
    .filter((l) => l.missing !== null)
    .map((l) => `${l.label} : ${l.missing}`);

  return {
    carbon,
    carbonEstimated,
    water,
    carbonLines,
    waterLines,
    missing,
    complete: carbon !== null && water !== null,
    reliabilityScore: reliabilityScore([...carbonLines, ...waterLines]),
  };
}
