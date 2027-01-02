import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { fetchAromeForecast } from "@/lib/meteo-arome.server";
import type { WeatherForecast } from "@/lib/meteo-sst";

const CACHE_TTL_MS = 30 * 60 * 1000;
const cache = new Map<string, { at: number; value: WeatherForecast }>();

/** Résultat explicite : la raison d'un échec est renvoyée au lieu d'être perdue. */
export type SstForecastResult =
  | { ok: true; forecast: WeatherForecast }
  | { ok: false; reason: string };

/**
 * Prévisions météo Météo-France AROME (≈ 2 jours, heure par heure) pour le calendrier SST.
 * Source unique : Météo-France. Aucun repli vers un autre fournisseur.
 */
export const getSstForecast = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { latitude: number; longitude: number }) => d)
  .handler(async ({ data }): Promise<SstForecastResult> => {
    const { latitude, longitude } = data;
    if (
      !Number.isFinite(latitude) ||
      !Number.isFinite(longitude) ||
      Math.abs(latitude) > 90 ||
      Math.abs(longitude) > 180
    ) {
      return { ok: false, reason: "coordonnées invalides" };
    }

    const key = `${latitude.toFixed(3)},${longitude.toFixed(3)}`;
    const hit = cache.get(key);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return { ok: true, forecast: hit.value };

    try {
      const result = await fetchAromeForecast(latitude, longitude);
      if (!result.ok) {
        if (hit) return { ok: true, forecast: hit.value };
        return { ok: false, reason: `Météo-France : ${result.reason}` };
      }
      cache.set(key, { at: Date.now(), value: result.forecast });
      return { ok: true, forecast: result.forecast };
    } catch (error) {
      if (hit) return { ok: true, forecast: hit.value };
      return {
        ok: false,
        reason: `réseau serveur : ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  });
