// Empreinte eau + carbone — rattachement automatique des fournitures Assistant AP aux facteurs.
// Règle : une quantité n'est rattachée à un facteur que si son unité correspond à l'unité du facteur.
// Toute ligne non rattachable est listée avec son motif, jamais devinée.
import type { MaterialLine } from "@/lib/empreinte-eau-carbone";
import { FACTOR_CODES } from "@/lib/empreinte-eau-carbone";

/** Saisie manuelle par fourniture (table pilot_supply_impact_overrides). */
export interface SupplyOverride {
  distanceKmOneWay: number | null;
  trips: number | null;
  excluded: boolean;
}

export interface SupplyForImpact {
  id?: string;
  item: string;
  /** Adresse de départ du fournisseur (dépôt), si renseignée. */
  supplierAddress?: string | null;
  quantityValue: number | null;
  quantityUnit: string | null;
  override?: SupplyOverride | null;
}

export interface MaterialClassification {
  materials: MaterialLine[];
  /** Un message par fourniture non rattachée. */
  unclassified: string[];
}

const TERRE = /terre\s+v[ée]g[ée]tale/i;
const AMENDEMENT = /amendement|terreau/i;
const PAILLAGE = /paillage|\bBRF\b|plaquette/i;
const BRF = /\bBRF\b/i;
/** Arbre de calibre 10/12 : conteneur de 45 L (hypothèse validée par l'utilisateur). */
const ARBRE_10_12 = /arbre\s+10\s*\/\s*12/i;
const ARBRE_10_12_LITRES = 45;
/** Articles sans impact chiffrable retenus comme exclus par l'utilisateur (collier, tuteur). */
const EXCLUDED = /collier de tuteurage|tuteur arbre/i;
/** Sac de « Terreau biologique professionnel » (70 L) : 25 kg, référence validée par l'utilisateur. */
const TERREAU_PRO = /terreau biologique professionnel/i;
const TERREAU_PRO_BAG_KG = 25;
/** Masse volumique de la terre végétale : 1,4 t/m³, donnée fournie par l'utilisateur (non sourcée). */
export const TERRE_DENSITY_T_M3 = 1.4;
/**
 * Masse volumique du BRF : 353 kg/m³ (« 1m3 = 353 kg »).
 * Source : Chambre d'agriculture de l'Aude, GuidePO Tome 2 BRF.
 * https://aude.chambre-agriculture.fr/fileadmin/user_upload/National/FAL_commun/publications/Occitanie/GuidePO_Tome2_BRF.pdf
 */
export const BRF_DENSITY_KG_M3 = 353;
const GODET_8CM = /godet|\b8\s*cm\b/i;
/** Seuil au-delà duquel un végétal est considéré comme importé (ex. Espagne). */
export const LOCAL_MAX_LITRES = 5;

/** Volume du pot en litres : « 2,5L », « 35 L » ou calibre « C7 ». Null si absent. */
export function potLitres(label: string): number | null {
  const l = label.match(/(\d+(?:[.,]\d+)?)\s*L\b/i);
  if (l) return Number(l[1].replace(",", "."));
  const c = label.match(/\bC(\d+)(?:\/\d+)?\b/);
  return c ? Number(c[1]) : null;
}
const COUNT_UNITS = new Set(["", "piece", "pieces", "unite", "godet", "godets", "x", "u"]);

/** Normalise l'unité : minuscules, sans accents, exposant ³ → 3. */
export function normalizeUnit(unit: string | null): string {
  if (!unit) return "";
  return unit
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/³/g, "3")
    .replace(/\s+/g, " ")
    .trim();
}

/** Poids par sac écrit dans le libellé, ex. « sac 25 kg » → 25. */
export function bagWeightKg(item: string): number | null {
  const m = item.match(/(\d+(?:[.,]\d+)?)\s*kg\b/i);
  return m ? Number(m[1].replace(",", ".")) : null;
}

function classifyOne(
  s: SupplyForImpact,
): { material: MaterialLine } | { reason: string } | { excluded: true } {
  const unit = normalizeUnit(s.quantityUnit);
  const label = s.item.trim();
  const value = s.quantityValue;

  const ov = s.override;
  if (ov?.excluded) return { excluded: true };
  if (ov && ov.distanceKmOneWay !== null) {
    if (ov.trips === null) return { reason: `${label} : nombre de livraisons non renseigné` };
    // Livraison : aller-retour depuis le dépôt, par nombre de livraisons.
    return {
      material: {
        factorCode: FACTOR_CODES.camion,
        label,
        quantity: ov.trips * 2 * ov.distanceKmOneWay,
      },
    };
  }

  if (EXCLUDED.test(label)) return { excluded: true };

  if (value === null) return { reason: `${label} : quantité non précisée` };

  if (TERRE.test(label)) {
    if (unit === "m3") {
      return { material: { factorCode: FACTOR_CODES.terre, label, quantity: value } };
    }
    if (unit === "tonnes" || unit === "tonne" || unit === "t") {
      // Masse volumique fournie par l'utilisateur : 1,4 t/m³.
      return {
        material: {
          factorCode: FACTOR_CODES.terre,
          label,
          quantity: value / TERRE_DENSITY_T_M3,
        },
      };
    }
    return { reason: `${label} : unité « ${unit || "absente"} » non convertible en m³` };
  }

  if (AMENDEMENT.test(label) || PAILLAGE.test(label)) {
    const factorCode = AMENDEMENT.test(label) ? FACTOR_CODES.amendement : FACTOR_CODES.paillage;
    const bag = bagWeightKg(label) ?? (TERREAU_PRO.test(label) ? TERREAU_PRO_BAG_KG : null);
    if (unit === "kg") {
      return { material: { factorCode, label, quantity: value } };
    }
    if (unit === "m3" && BRF.test(label)) {
      return { material: { factorCode, label, quantity: value * BRF_DENSITY_KG_M3 } };
    }
    if (bag !== null && (COUNT_UNITS.has(unit) || unit.startsWith("sac"))) {
      return { material: { factorCode, label, quantity: value * bag } };
    }
    return { reason: `${label} : poids non déductible (unité « ${unit || "absente"} »)` };
  }

  if (COUNT_UNITS.has(unit) && GODET_8CM.test(label)) {
    return { material: { factorCode: FACTOR_CODES.vegetalGodet, label, quantity: value } };
  }

  // Hypothèse validée par l'utilisateur : les arbres 10/12 sont en conteneur de 45 L.
  if (COUNT_UNITS.has(unit) && ARBRE_10_12.test(label)) {
    return {
      material: {
        factorCode: FACTOR_CODES.vegetalImport,
        label,
        quantity: value * ARBRE_10_12_LITRES,
      },
    };
  }

  if (COUNT_UNITS.has(unit)) {
    const litres = potLitres(label);
    if (litres !== null) {
      // Par litre de pot : la quantité totale = nombre de plants × volume du pot.
      const code =
        litres <= LOCAL_MAX_LITRES ? FACTOR_CODES.vegetalLocal : FACTOR_CODES.vegetalImport;
      return { material: { factorCode: code, label, quantity: value * litres } };
    }
  }

  return { reason: `${label} : fourniture non classée dans un facteur` };
}

export function classifySupplies(supplies: SupplyForImpact[]): MaterialClassification {
  const materials: MaterialLine[] = [];
  const unclassified: string[] = [];
  for (const s of supplies) {
    const r = classifyOne(s);
    if ("excluded" in r) continue;
    if ("material" in r) materials.push(r.material);
    else unclassified.push(r.reason);
  }
  return { materials, unclassified };
}

/** Fourniture à compléter dans l'application : non chiffrable ou livraison sans distance. */
export function needsManualInput(s: SupplyForImpact): boolean {
  if (s.override?.excluded) return false;
  if (s.override && s.override.distanceKmOneWay !== null) return false;
  return /livraison/i.test(s.item) || classifySupplies([s]).unclassified.length > 0;
}
