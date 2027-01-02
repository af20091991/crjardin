/**
 * Prévisions Météo-France AROME pour le calendrier SST — logique pure (aucun accès réseau).
 *
 * Limites connues (vérifiées sur la description de la couverture, 02/01/2027) :
 * - AROME ne couvre que 51 heures après le run (environ 2 jours), pas 16 jours.
 * - Pas de probabilité de précipitations dans ce modèle : le champ reste `null`.
 * - Unités admises : température en kelvins, humidité et nébulosité en %, précipitations en mm.
 */
import type { WeatherCategory, WeatherDay, WeatherForecast, WeatherHour } from "@/lib/meteo-sst";

export const AROME_BASE_URL =
  "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS";
export const AROME_HORIZON_HOURS = 51;
export const AROME_RUN_STEP_HOURS = 3;
/** Délai de mise à disposition d'un run après son heure nominale (prudence). */
export const AROME_PUBLISH_DELAY_HOURS = 4;
export const AROME_TIMEZONE = "Europe/Paris";

/** Variables AROME utilisées (identifiants de couverture, préfixes sans la date de run). */
export const AROME_VARIABLES = {
  temperature: "TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
  humidity: "RELATIVE_HUMIDITY__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
  precipitation: "TOTAL_PRECIPITATION__GROUND_OR_WATER_SURFACE",
  cloud: "TOTAL_CLOUD_COVER__GROUND_OR_WATER_SURFACE",
  snow: "TOTAL_SNOW_PRECIPITATION__GROUND_OR_WATER_SURFACE",
} as const;

/** Grille AROME 0,025° : origine nord-ouest (lat 55,4 ; lon -12). */
export const AROME_GRID = { latNorth: 55.4, lonWest: -12, step: 0.025 } as const;

/** Run au format de couverture « aaaa-mm-ddThh.00.00Z ». */
export function formatRunId(run: Date): string {
  const iso = run.toISOString(); // 2027-01-02T03:00:00.000Z
  return `${iso.slice(0, 13)}.00.00Z`;
}

/** Identifiant de couverture complet : variable + run. */
export function coverageId(variable: string, run: Date): string {
  return `${variable}___${formatRunId(run)}`;
}

/**
 * Identifiant d'un cumul horaire (fenêtre d'une heure) : « …___<run>_PT1H ».
 * Les cumuls (pluie, neige) ne sont pas publiés sans fenêtre dans leur identifiant.
 */
export function hourlyCoverageId(variable: string, run: Date): string {
  return `${coverageId(variable, run)}_PT1H`;
}

/**
 * Runs candidats, du plus récent au plus ancien, déjà publiés à l'heure `now`.
 * Les runs sont toutes les 3 heures (UTC).
 */
export function candidateRuns(now: Date, count = 3): Date[] {
  const latestMs = now.getTime() - AROME_PUBLISH_DELAY_HOURS * 3600_000;
  const stepMs = AROME_RUN_STEP_HOURS * 3600_000;
  const latest = Math.floor(latestMs / stepMs) * stepMs;
  return Array.from({ length: count }, (_, k) => new Date(latest - k * stepMs));
}

/** Coordonnées de la maille voisine, encadrée par 2 points (lat/lon en ordre croissant). */
export function gridBox(latitude: number, longitude: number) {
  const j = Math.floor((AROME_GRID.latNorth - latitude) / AROME_GRID.step);
  const i = Math.floor((longitude - AROME_GRID.lonWest) / AROME_GRID.step);
  const north = AROME_GRID.latNorth - j * AROME_GRID.step;
  const west = AROME_GRID.lonWest + i * AROME_GRID.step;
  return {
    latMin: round(north - AROME_GRID.step, 4),
    latMax: round(north, 4),
    lonMin: round(west, 4),
    lonMax: round(west + AROME_GRID.step, 4),
  };
}

const round = (value: number, digits: number) => Number(value.toFixed(digits));

/**
 * Précipitations par heure à partir du cumul depuis le début du run.
 * Une valeur manquante ou négative produit `null` (jamais de zéro inventé).
 */
export function hourlyPrecipitation(cumulative: (number | null)[]): (number | null)[] {
  return cumulative.map((value, index) => {
    if (value === null || !Number.isFinite(value)) return null;
    const previous = index === 0 ? 0 : cumulative[index - 1];
    if (previous === null || !Number.isFinite(previous)) return null;
    const delta = value - previous;
    return delta >= 0 ? round(delta, 2) : 0;
  });
}

export interface AromeHourPoint {
  /** Instant de validité (UTC). */
  validTime: Date;
  temperatureK: number | null;
  humidityPct: number | null;
  precipitationMm: number | null;
  cloudPct: number | null;
  snowMm: number | null;
}

const LABELS: Record<WeatherCategory, string> = {
  soleil: "Ciel dégagé",
  nuageux: "Nuageux",
  pluie: "Pluie",
  neige: "Neige",
};

/** Catégorie simple à partir des variables AROME. Renvoie `null` si la nébulosité manque. */
export function categoryFor(point: {
  cloudPct: number | null;
  precipitationMm: number | null;
  snowMm: number | null;
  temperatureC: number | null;
}): WeatherCategory | null {
  if (point.snowMm !== null && point.snowMm > 0 && (point.temperatureC ?? 10) <= 1) return "neige";
  if (point.precipitationMm !== null && point.precipitationMm >= 0.2) return "pluie";
  if (point.cloudPct === null) return null;
  return point.cloudPct >= 60 ? "nuageux" : "soleil";
}

/** Date et heure locales (Paris) d'un instant UTC. */
export function localParts(instant: Date): { date: string; hour: number; hhmm: string } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: AROME_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(instant);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
  const date = `${get("year")}-${get("month")}-${get("day")}`;
  const hour = Number(get("hour"));
  return { date, hour, hhmm: `${get("hour")}:${get("minute")}` };
}

const mean = (values: number[]): number | null =>
  values.length === 0 ? null : round(values.reduce((a, b) => a + b, 0) / values.length, 1);

/** Assemble le calendrier : un jour par date locale, heures locales, sans valeur inventée. */
export function buildAromeForecast(input: {
  latitude: number;
  longitude: number;
  points: AromeHourPoint[];
  fetchedAt: Date;
}): WeatherForecast {
  const days: Record<string, WeatherDay> = {};
  const byDate = new Map<string, WeatherHour[]>();

  for (const point of input.points) {
    const { date, hour, hhmm } = localParts(point.validTime);
    const temperatureC = point.temperatureK === null ? null : round(point.temperatureK - 273.15, 1);
    const category = categoryFor({
      cloudPct: point.cloudPct,
      precipitationMm: point.precipitationMm,
      snowMm: point.snowMm,
      temperatureC,
    });
    const hours = byDate.get(date) ?? [];
    hours.push({
      time: `${date}T${hhmm}`,
      hour,
      category,
      label: category ? LABELS[category] : null,
      temperature: temperatureC,
      humidity: point.humidityPct === null ? null : round(point.humidityPct, 0),
      precipitation: point.precipitationMm,
      probability: null,
    });
    byDate.set(date, hours);
  }

  for (const [date, hours] of byDate) {
    hours.sort((a, b) => a.hour - b.hour);
    const temps = hours.map((h) => h.temperature).filter((v): v is number => v !== null);
    const humidities = hours.map((h) => h.humidity).filter((v): v is number => v !== null);
    const rains = hours.map((h) => h.precipitation).filter((v): v is number => v !== null);
    const noon = hours.find((h) => h.hour >= 12) ?? hours[0];
    days[date] = {
      date,
      category: noon.category,
      label: noon.label,
      temperatureMax: temps.length ? Math.max(...temps) : null,
      temperatureMin: temps.length ? Math.min(...temps) : null,
      humidityMean: mean(humidities),
      precipitationSum: rains.length
        ? round(
            rains.reduce((a, b) => a + b, 0),
            1,
          )
        : null,
      probabilityMax: null,
      hours,
    };
  }

  return {
    latitude: input.latitude,
    longitude: input.longitude,
    days,
    fetchedAt: input.fetchedAt.toISOString(),
  };
}
