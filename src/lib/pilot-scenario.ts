// Simulateur de scénarios financiers (Pilotage → Finance).
// Calcul pur, sans accès aux données : les valeurs de départ viennent du moteur
// analytique (exercice affiché). Hypothèses explicites :
// - une hausse de tarif augmente le CA HT et le taux horaire vendu, à temps constant ;
// - une baisse de charges réduit le total des charges, sans effet sur le taux horaire ;
// - aucune hypothèse de volume : le nombre d'heures reste celui de l'exercice.

export type ScenarioInput = {
  caHt: number;
  charges: number;
  tauxVendu: number | null;
  hausseTarifPct: number;
  baisseChargesPct: number;
};

export type ScenarioResult = {
  caHt: number;
  charges: number;
  benefice: number;
  margePct: number | null;
  tauxVendu: number | null;
  deltaBenefice: number;
};

function finite(value: number): number {
  return Number.isFinite(value) ? value : 0;
}

/** Borne les pourcentages saisis : -100 % à +200 % (au-delà, le scénario n'a plus de sens). */
export function clampPct(value: number): number {
  return Math.min(200, Math.max(-100, finite(value)));
}

export function simulateScenario(input: ScenarioInput): ScenarioResult {
  const hausse = clampPct(input.hausseTarifPct) / 100;
  const baisse = clampPct(input.baisseChargesPct) / 100;
  const caBase = finite(input.caHt);
  const chargesBase = finite(input.charges);

  const caHt = caBase * (1 + hausse);
  const charges = chargesBase * (1 - baisse);
  const benefice = caHt - charges;
  const baseBenefice = caBase - chargesBase;

  return {
    caHt,
    charges,
    benefice,
    margePct: caHt > 0 ? (benefice / caHt) * 100 : null,
    tauxVendu:
      input.tauxVendu != null && input.tauxVendu > 0 ? input.tauxVendu * (1 + hausse) : null,
    deltaBenefice: benefice - baseBenefice,
  };
}
