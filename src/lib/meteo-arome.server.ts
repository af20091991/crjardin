/**
 * Accès serveur à Météo-France AROME (WCS). Ne jamais importer depuis le navigateur :
 * le secret METEOFRANCE_APPLICATION_ID reste côté serveur.
 */
import { decodeGrib2Simple, valueAtNearest } from "@/lib/grib2-simple";
import {
  AROME_BASE_URL,
  AROME_HORIZON_HOURS,
  AROME_VARIABLES,
  type AromeHourPoint,
  buildAromeForecast,
  candidateRuns,
  coverageId,
  gridBox,
  hourlyCoverageId,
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

/** Une requête GetCoverage → octets GRIB2 (une seule échéance, une seule variable). */
export async function getCoverage(
  token: string,
  coverage: string,
  hour: number,
  box: ReturnType<typeof gridBox>,
  atHeight2m: boolean,
): Promise<Uint8Array> {
  const parts = [
    "service=WCS",
    "version=2.0.1",
    `coverageid=${coverage}`,
    "format=application/wmo-grib",
  ];
  if (atHeight2m) parts.push("subset=height(2)");
  parts.push(
    `subset=time(${hour * 3600})`,
    `subset=lat(${box.latMin},${box.latMax})`,
    `subset=long(${box.lonMin},${box.lonMax})`,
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
      return new Uint8Array(await res.arrayBuffer());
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

export type AromeResult = { ok: true; forecast: WeatherForecast } | { ok: false; reason: string };

/** Valeur lue à la maille du point, ou `null` si absente. */
function readAt(bytes: Uint8Array | null, lat: number, lng: number): number | null {
  if (!bytes) return null;
  try {
    return valueAtNearest(decodeGrib2Simple(bytes), lat, lng);
  } catch {
    return null;
  }
}

/** Prévisions AROME (≈ 51 h) au point demandé. Aucune valeur inventée : un échec partiel laisse `null`. */
export async function fetchAromeForecast(
  latitude: number,
  longitude: number,
): Promise<AromeResult> {
  let token: string;
  try {
    token = await getToken();
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }

  const box = gridBox(latitude, longitude);
  const now = new Date();
  let run: Date | null = null;
  for (const candidate of candidateRuns(now)) {
    const probe = await pool([1], () =>
      getCoverage(token, coverageId(AROME_VARIABLES.temperature, candidate), 1, box, true),
    );
    if (probe[0]) {
      run = candidate;
      break;
    }
  }
  if (!run) return { ok: false, reason: "aucun run AROME disponible" };

  const hours = Array.from({ length: AROME_HORIZON_HOURS }, (_, k) => k + 1);
  const jobs = hours.flatMap((hour) => [
    {
      key: "temperature",
      coverage: coverageId(AROME_VARIABLES.temperature, run!),
      hour,
      height: true,
    },
    { key: "humidity", coverage: coverageId(AROME_VARIABLES.humidity, run!), hour, height: true },
    {
      key: "precipitation",
      coverage: hourlyCoverageId(AROME_VARIABLES.precipitation, run!),
      hour,
      height: false,
    },
    { key: "cloud", coverage: coverageId(AROME_VARIABLES.cloud, run!), hour, height: false },
    { key: "snow", coverage: hourlyCoverageId(AROME_VARIABLES.snow, run!), hour, height: false },
  ]);
  const fetchJob = (job: (typeof jobs)[number]) =>
    getCoverage(token, job.coverage, job.hour, box, job.height);
  const bytes = await pool(jobs, fetchJob);
  // Seconde passe lente pour les requêtes échouées lors de la rafale initiale.
  const failed = jobs.map((_, index) => index).filter((index) => bytes[index] === null);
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
      bytes[index] = retried[k];
    });
  }

  const lookup = new Map<string, Uint8Array | null>();
  jobs.forEach((job, index) => lookup.set(`${job.key}|${job.hour}`, bytes[index]));
  if (!hours.some((h) => lookup.get(`temperature|${h}`))) {
    return { ok: false, reason: "aucune température AROME lue" };
  }

  const points: AromeHourPoint[] = hours.map((h) => ({
    validTime: new Date(run!.getTime() + h * 3600_000),
    temperatureK: readAt(lookup.get(`temperature|${h}`) ?? null, latitude, longitude),
    humidityPct: readAt(lookup.get(`humidity|${h}`) ?? null, latitude, longitude),
    precipitationMm: readAt(lookup.get(`precipitation|${h}`) ?? null, latitude, longitude),
    cloudPct: readAt(lookup.get(`cloud|${h}`) ?? null, latitude, longitude),
    snowMm: readAt(lookup.get(`snow|${h}`) ?? null, latitude, longitude),
  }));

  return {
    ok: true,
    forecast: buildAromeForecast({ latitude, longitude, points, fetchedAt: now }),
  };
}
