/**
 * Accès serveur à Météo-France AROME (WCS). Ne jamais importer depuis le navigateur :
 * le secret METEOFRANCE_APPLICATION_ID reste côté serveur.
 *
 * Principe : une requête par variable et par échéance couvre toute une tuile de 0,5°.
 * Les champs décodés sont gardés en mémoire par tuile (le run le plus récent seulement) :
 * les visiteurs suivants de la même zone sont servis sans nouvel appel à Météo-France.
 */
import { type GribField, decodeGrib2Simple, valueAtNearest } from "@/lib/grib2-simple";
import {
  AROME_BASE_URL,
  AROME_HORIZON_HOURS,
  AROME_VARIABLES,
  type AromeHourPoint,
  type AromeTile,
  buildAromeForecast,
  candidateRuns,
  coverageId,
  hourlyCoverageId,
  tileFor,
} from "@/lib/meteo-arome";
import type { WeatherForecast } from "@/lib/meteo-sst";

const TOKEN_URL = "https://portail-api.meteofrance.fr/token?grant_type=client_credentials";
const REQUEST_TIMEOUT_MS = 12_000;
const CONCURRENCY = 3;
const ATTEMPTS = 3;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

let tokenCache: { value: string; expiresAt: number } | null = null;

/** Jeton OAuth2 Météo-France (mis en cache jusqu'à 5 minutes avant expiration). */
async function getToken(): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.expiresAt) return tokenCache.value;
  const secret = process.env.METEOFRANCE_APPLICATION_ID?.trim();
  if (!secret) throw new Error("secret METEOFRANCE_APPLICATION_ID absent");
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: `Basic ${secret}` },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`jeton Météo-France HTTP ${res.status}`);
  const json = (await res.json()) as { access_token?: unknown; expires_in?: unknown };
  if (typeof json.access_token !== "string") throw new Error("jeton Météo-France inattendu");
  const ttl = typeof json.expires_in === "number" ? json.expires_in : 3600;
  tokenCache = { value: json.access_token, expiresAt: Date.now() + (ttl - 300) * 1000 };
  return json.access_token;
}

/** Une requête GetCoverage → champ GRIB2 décodé, pour une tuile et une échéance. */
async function getTileField(
  token: string,
  coverage: string,
  hour: number,
  tile: AromeTile,
  atHeight2m: boolean,
): Promise<GribField> {
  const parts = [
    "service=WCS",
    "version=2.0.1",
    `coverageid=${coverage}`,
    "format=application/wmo-grib",
  ];
  if (atHeight2m) parts.push("subset=height(2)");
  parts.push(
    `subset=time(${hour * 3600})`,
    `subset=lat(${tile.latMin},${tile.latMax})`,
    `subset=long(${tile.lonMin},${tile.lonMax})`,
  );
  const url = `${AROME_BASE_URL}/GetCoverage?${parts.join("&")}`;

  let lastError: unknown = null;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    if (attempt > 0) await sleep(400 * attempt);
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${token}` },
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return decodeGrib2Simple(new Uint8Array(await res.arrayBuffer()));
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

/** Exécute des tâches avec une concurrence limitée ; une erreur donne `null` pour ce résultat. */
async function pool<T, R>(
  items: T[],
  worker: (item: T) => Promise<R>,
  concurrency = CONCURRENCY,
): Promise<(R | null)[]> {
  const results: (R | null)[] = new Array(items.length).fill(null);
  let next = 0;
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (next < items.length) {
      const index = next++;
      try {
        results[index] = await worker(items[index]);
      } catch {
        results[index] = null;
      }
    }
  });
  await Promise.all(runners);
  return results;
}

/** Champs décodés d'un run pour une tuile ; clé « variable|heure ». */
interface TileRun {
  run: Date;
  fields: Map<string, GribField | null>;
}

/** Cache mémoire : une entrée par tuile (le run le plus récent seulement). */
const tileCache = new Map<string, TileRun>();

export type AromeResult = { ok: true; forecast: WeatherForecast } | { ok: false; reason: string };

/** Charge tous les champs AROME d'une tuile pour un run donné. */
async function loadTile(token: string, tile: AromeTile, run: Date): Promise<TileRun> {
  const jobs = Array.from({ length: AROME_HORIZON_HOURS }, (_, k) => k + 1).flatMap((hour) => [
    {
      key: `temperature|${hour}`,
      coverage: coverageId(AROME_VARIABLES.temperature, run),
      hour,
      height: true,
    },
    {
      key: `humidity|${hour}`,
      coverage: coverageId(AROME_VARIABLES.humidity, run),
      hour,
      height: true,
    },
    {
      key: `precipitation|${hour}`,
      coverage: hourlyCoverageId(AROME_VARIABLES.precipitation, run),
      hour,
      height: false,
    },
    { key: `cloud|${hour}`, coverage: coverageId(AROME_VARIABLES.cloud, run), hour, height: false },
    {
      key: `snow|${hour}`,
      coverage: hourlyCoverageId(AROME_VARIABLES.snow, run),
      hour,
      height: false,
    },
  ]);
  const fetchJob = (job: (typeof jobs)[number]) =>
    getTileField(token, job.coverage, job.hour, tile, job.height);

  const results = await pool(jobs, fetchJob);
  // Seconde passe, plus lente, pour les requêtes échouées lors de la rafale initiale.
  const failed = jobs.map((_, index) => index).filter((index) => results[index] === null);
  if (failed.length > 0) {
    const retried = await pool(
      failed.map((index) => jobs[index]),
      async (job) => {
        await sleep(300);
        return fetchJob(job);
      },
      1,
    );
    failed.forEach((index, k) => {
      results[index] = retried[k];
    });
  }

  const fields = new Map<string, GribField | null>();
  jobs.forEach((job, index) => fields.set(job.key, results[index]));
  return { run, fields };
}

function buildFromTile(latitude: number, longitude: number, data: TileRun, now: Date) {
  const read = (key: string): number | null => {
    const field = data.fields.get(key);
    return field ? valueAtNearest(field, latitude, longitude) : null;
  };
  const points: AromeHourPoint[] = Array.from({ length: AROME_HORIZON_HOURS }, (_, k) => {
    const hour = k + 1;
    return {
      validTime: new Date(data.run.getTime() + hour * 3600_000),
      temperatureK: read(`temperature|${hour}`),
      humidityPct: read(`humidity|${hour}`),
      precipitationMm: read(`precipitation|${hour}`),
      cloudPct: read(`cloud|${hour}`),
      snowMm: read(`snow|${hour}`),
    };
  });
  return buildAromeForecast({ latitude, longitude, points, fetchedAt: now });
}

type TileLoad = { ok: true; data: TileRun } | { ok: false; reason: string };

/** Chargement complet d'une tuile : jeton, run publié, toutes les échéances. */
async function buildTile(tile: AromeTile, now: Date): Promise<TileLoad> {
  let token: string;
  try {
    token = await getToken();
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
  let run: Date | null = null;
  for (const candidate of candidateRuns(now)) {
    const probe = await pool([1], () =>
      getTileField(token, coverageId(AROME_VARIABLES.temperature, candidate), 1, tile, true),
    );
    if (probe[0]) {
      run = candidate;
      break;
    }
  }
  if (!run) return { ok: false, reason: "aucun run AROME disponible" };

  const loaded = await loadTile(token, tile, run);
  const hasTemperature = Array.from({ length: AROME_HORIZON_HOURS }, (_, k) =>
    loaded.fields.get(`temperature|${k + 1}`),
  ).some((field) => field);
  if (!hasTemperature) return { ok: false, reason: "aucune température AROME lue" };
  tileCache.set(tile.key, loaded);
  return { ok: true, data: loaded };
}

/** Chargements en cours, une seule fois par tuile (évite les appels doublons). */
const inflight = new Map<string, Promise<TileLoad>>();

/** Attente bornée : au-delà, la réponse indique « en cours » et le chargement continue. */
const WAIT_MS = 40_000;

/** Prévisions AROME (≈ 51 h) au point demandé. Aucune valeur inventée : un échec partiel laisse `null`. */
export async function fetchAromeForecast(
  latitude: number,
  longitude: number,
): Promise<AromeResult> {
  const now = new Date();
  const tile = tileFor(latitude, longitude);
  const newest = candidateRuns(now, 1)[0];
  const cached = tileCache.get(tile.key);
  // Le cache reste valable tant que le run le plus récent n'a pas changé.
  if (cached && cached.run.getTime() === newest.getTime()) {
    return { ok: true, forecast: buildFromTile(latitude, longitude, cached, now) };
  }

  let job = inflight.get(tile.key);
  if (!job) {
    job = buildTile(tile, now).finally(() => inflight.delete(tile.key));
    inflight.set(tile.key, job);
  }
  const outcome = await Promise.race([job, sleep(WAIT_MS).then((): "timeout" => "timeout")]);
  if (outcome === "timeout") {
    return {
      ok: false,
      reason: "Météo-France : chargement en cours, réessayez dans une minute",
    };
  }
  if (!outcome.ok) return { ok: false, reason: outcome.reason };
  return { ok: true, forecast: buildFromTile(latitude, longitude, outcome.data, now) };
}
