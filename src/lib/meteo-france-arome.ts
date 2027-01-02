// Météo-France AROME — lecture pure des lignes de prévision (aucun accès réseau).
// Format vérifié sur le journal du workflow « meteo-france-arome » (run 53246257474) :
//   latitude, longitude, run (date « aaaa-mm-jj »), forecast_horizon (ex. « 1 days 03:00:00 »),
//   t_2m (température en kelvins), tirf (précipitations en mm, cumul sur le pas de 3 h).
// Fuseau horaire des échéances : non vérifié, donc renvoyé en décalage (heures) depuis le run.

export interface AromeRow {
  latitude: number;
  longitude: number;
  run: string;
  forecast_horizon: string;
  t_2m: number | null;
  tirf: number | null;
}

export interface AromePoint {
  runDate: string;
  /** Décalage en heures depuis le run (ex. 27 pour « 1 days 03:00:00 »). */
  offsetHours: number;
  temperatureC: number | null;
  precipitationMm: number | null;
}

const KELVIN_OFFSET = 273.15;

/** Convertit « 1 days 03:00:00 » en heures (24 + 3 = 27). Renvoie null si le format est inconnu. */
export function parseHorizonHours(horizon: string): number | null {
  const match = /^(\d+) days (\d{1,2}):(\d{2}):(\d{2})$/.exec(horizon.trim());
  if (!match) return null;
  const [, days, hours, minutes] = match;
  return Number(days) * 24 + Number(hours) + Number(minutes) / 60;
}

function finiteOrNull(value: number | null): number | null {
  return value !== null && Number.isFinite(value) ? value : null;
}

/** Transforme les lignes brutes en points horaires triés par décalage. Une ligne invalide est ignorée. */
export function parseAromeRows(rows: AromeRow[]): AromePoint[] {
  const points: AromePoint[] = [];
  for (const row of rows) {
    const offsetHours = parseHorizonHours(row.forecast_horizon);
    if (offsetHours === null) continue;
    const kelvin = finiteOrNull(row.t_2m);
    points.push({
      runDate: row.run,
      offsetHours,
      temperatureC: kelvin === null ? null : Math.round((kelvin - KELVIN_OFFSET) * 10) / 10,
      precipitationMm: finiteOrNull(row.tirf),
    });
  }
  return points.sort((a, b) => a.offsetHours - b.offsetHours);
}
