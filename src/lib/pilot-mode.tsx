// Contexte de lecture partagé par tous les modules PP :
// - Pilot Pro fonctionne UNIQUEMENT en données réelles (le mode Projection a été
//   supprimé : aucune extrapolation n'est affichée nulle part).
// - exercice (année) courant, pour éviter de resélectionner l'année sur chaque écran.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import type { RealProjectionMode } from "@/lib/pilot-realized";
import { DEFAULT_PERIOD_MODE, type PeriodMode } from "@/lib/pilot-realized";

export type PilotMode = RealProjectionMode;

const YEAR_KEY = "pp.year.v1";
const STRICT_KEY = "pp.strict.v1";
const PERIOD_KEY = "pp.period.v1";
const YEAR_ALL_KEY = "pp.yearall.v1";

interface PilotCtx {
  /** Toujours « reel » : Pilot Pro n'affiche que des données enregistrées. */
  mode: PilotMode;
  year: number;
  setYear: (y: number) => void;
  /** « Toutes les années » : cumul depuis la création (pages qui le permettent). */
  yearAll: boolean;
  setYearAll: (v: boolean) => void;
  /** Certification stricte : aucun KPI stratégique sur données non certifiées. */
  strict: boolean;
  setStrict: (v: boolean) => void;
  /**
   * Périmètre temporel de lecture. `a_date` par défaut : jamais l'exercice
   * complet sans choix explicite de l'utilisateur.
   */
  period: PeriodMode;
  setPeriod: (p: PeriodMode) => void;
}

export const RealProjectionContext = createContext<PilotCtx>({
  mode: "reel",
  year: new Date().getFullYear(),
  setYear: () => {},
  yearAll: false,
  setYearAll: () => {},
  strict: false,
  setStrict: () => {},
  period: DEFAULT_PERIOD_MODE,
  setPeriod: () => {},
});

export function PilotModeProvider({ children }: { children: ReactNode }) {
  const [year, setYearState] = useState<number>(() => new Date().getFullYear());
  const [yearAll, setYearAllState] = useState(false);
  const [strict, setStrictState] = useState(false);
  const [period, setPeriodState] = useState<PeriodMode>(DEFAULT_PERIOD_MODE);

  useEffect(() => {
    try {
      // Ancien réglage « mode » supprimé : on nettoie la trace éventuelle.
      window.localStorage.removeItem("pp.mode.v1");
      const rawYear = Number(window.localStorage.getItem(YEAR_KEY));
      if (rawYear >= 2015 && rawYear <= 2100) setYearState(rawYear);
      setYearAllState(window.localStorage.getItem(YEAR_ALL_KEY) === "1");
      setStrictState(window.localStorage.getItem(STRICT_KEY) === "1");
      // Le périmètre « exercice complet » n'est restauré que s'il a été choisi
      // explicitement : toute autre valeur retombe sur « à date ».
      setPeriodState(
        window.localStorage.getItem(PERIOD_KEY) === "exercice_complet"
          ? "exercice_complet"
          : "a_date",
      );
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const setYear = useCallback((y: number) => {
    setYearState(y);
    try {
      window.localStorage.setItem(YEAR_KEY, String(y));
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const setYearAll = useCallback((v: boolean) => {
    setYearAllState(v);
    try {
      window.localStorage.setItem(YEAR_ALL_KEY, v ? "1" : "0");
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const setStrict = useCallback((v: boolean) => {
    setStrictState(v);
    try {
      window.localStorage.setItem(STRICT_KEY, v ? "1" : "0");
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const setPeriod = useCallback((p: PeriodMode) => {
    setPeriodState(p);
    try {
      window.localStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* stockage indisponible */
    }
  }, []);

  const value = useMemo(
    () => ({
      mode: "reel" as PilotMode,
      year,
      setYear,
      yearAll,
      setYearAll,
      strict,
      setStrict,
      period,
      setPeriod,
    }),
    [year, setYear, yearAll, setYearAll, strict, setStrict, period, setPeriod],
  );
  return <RealProjectionContext.Provider value={value}>{children}</RealProjectionContext.Provider>;
}

export function usePilotMode() {
  return useContext(RealProjectionContext);
}

/** Exercice partagé par tous les écrans Pilot Pro. */
export function usePilotYear() {
  const { year, setYear } = useContext(RealProjectionContext);
  return { year, setYear };
}

/** Exercice ou cumul « toutes les années » (les pages qui le proposent le lisent ici). */
export function usePilotYearScope() {
  const { year, setYear, yearAll, setYearAll } = useContext(RealProjectionContext);
  return { year, setYear, all: yearAll, setAll: setYearAll };
}

/** Mode « Certification stricte » partagé par tout Pilot Pro. */
export function usePilotStrict() {
  const { strict, setStrict } = useContext(RealProjectionContext);
  return { strict, setStrict };
}

/** Périmètre temporel partagé (« à date » par défaut / « exercice complet »). */
export function usePilotPeriod() {
  const { period, setPeriod } = useContext(RealProjectionContext);
  return { period, setPeriod };
}

/** Périmètre d'analyse unique (exercice + mode + certification). */
export function usePilotScope() {
  const { year, mode, strict, period } = useContext(RealProjectionContext);
  return { year, mode, strict, period };
}
