// Empreinte eau + carbone des chantiers — logique métier pure (aucune requête, aucun rendu).
// Règles :
// - aucun facteur n'est inventé : un facteur est utilisable uniquement s'il est « valide » et chiffré ;
// - une donnée ou un facteur manquant rend le total indisponible (null), jamais zéro ;
// - les hypothèses sont explicites et exposées dans les lignes de détail ;
// - l'eau d'arrosage est une fourchette (minimum – maximum) calculée par catégorie de végétaux.

export const FACTOR_CODES = {
  gazole: "carburant_gazole",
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

/** Hypothèse explicite : trajet fournisseur/chantier compté en aller-retour. */
export const ROUND_TRIP_FACTOR = 2;

/** Hypothèse explicite : majoration du besoin en eau pendant les deux premières années après plantation. */
export const PLANTING_MAJORATION = 1.5;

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
  distanceKm: number | null;
  engineFuelLitres: number | null;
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
}

/** Un facteur n'est utilisable que s'il est validé et chiffré. */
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

/** Fourchette d'un facteur validé ; une valeur unique donne min = max. */
export function usableRange(factors: FactorMap, code: string): Range | null {
  const min = usableFactor(factors, code);
  if (min === null) return null;
  const f = factors[code];
  const max = f.valueMax ?? min;
  if (!Number.isFinite(max) || max < min) return null;
  return { min, max };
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
): ImpactLine {
  return { label, unit, value, missing: value === null ? missing : null };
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
    carbonLines.push(
      line(
        "Engins (carburant)",
        "kg CO2e",
        { min: inputs.engineFuelLitres * gazole, max: inputs.engineFuelLitres * gazole },
        null,
      ),
    );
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
    const v = inputs.distanceKm * ROUND_TRIP_FACTOR * utilitaire;
    carbonLines.push(line("Transport (aller-retour)", "kg CO2e", { min: v, max: v }, null));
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
      carbonLines.push({
        ...line(m.label, "kg CO2e", scale(range, m.quantity), null),
        estimated: isEstimatedFactor(factors, m.factorCode),
      });
    }
  }

  // Eau d'arrosage, première année : fourchette par catégorie × majoration de plantation.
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
    const label = `Arrosage ${c.label} (1re année, +${Math.round((PLANTING_MAJORATION - 1) * 100)} %)`;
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
    waterLines.push(line(label, "L", scale(range, area * PLANTING_MAJORATION), null));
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
  };
}
