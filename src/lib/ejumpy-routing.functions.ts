// E-Jumpy — Fonction serveur de routage. La clé ORS_API_KEY est lue côté serveur uniquement
// (variable d'environnement de l'application Node.js sur o2switch) et n'est jamais renvoyée au navigateur.
import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  buildDirectionsBody,
  type GeocodedPlace,
  ORS_DIRECTIONS_URL,
  ORS_GEOCODE_URL,
  parseDirectionsSummary,
  parseGeocodeFirst,
  type LngLat,
  type RouteSummary,
} from "@/lib/ejumpy-routing";

export type RoutingResult = { ok: true; route: RouteSummary } | { ok: false; reason: string };

export const getDrivingRoute = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { points: LngLat[] }) => d)
  .handler(async ({ data }): Promise<RoutingResult> => {
    const apiKey = process.env.ORS_API_KEY;
    if (!apiKey) return { ok: false, reason: "clé ORS_API_KEY non configurée sur le serveur" };

    let body: ReturnType<typeof buildDirectionsBody>;
    try {
      body = buildDirectionsBody(data.points);
    } catch (error) {
      return { ok: false, reason: error instanceof Error ? error.message : "requête invalide" };
    }

    try {
      const res = await fetch(`${ORS_DIRECTIONS_URL}/driving-car`, {
        method: "POST",
        headers: { Authorization: apiKey, "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, reason: `OpenRouteService HTTP ${res.status}` };
      const route = parseDirectionsSummary(await res.json());
      if (!route) return { ok: false, reason: "réponse OpenRouteService inattendue" };
      return { ok: true, route };
    } catch (error) {
      return {
        ok: false,
        reason: `réseau serveur : ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  });

export type GeocodeResult = { ok: true; place: GeocodedPlace } | { ok: false; reason: string };

/** Recherche une adresse en France (géocodage Pelias d'OpenRouteService). Clé lue côté serveur. */
export const geocodeAddress = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { text: string }) => d)
  .handler(async ({ data }): Promise<GeocodeResult> => {
    const apiKey = process.env.ORS_API_KEY;
    if (!apiKey) return { ok: false, reason: "clé ORS_API_KEY non configurée sur le serveur" };
    const text = (data.text ?? "").trim();
    if (text.length < 3) return { ok: false, reason: "adresse trop courte" };

    try {
      const url = new URL(`${ORS_GEOCODE_URL}/search`);
      url.searchParams.set("text", text);
      url.searchParams.set("size", "1");
      url.searchParams.set("boundary.country", "FR");
      const res = await fetch(url, {
        headers: { Authorization: apiKey },
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) return { ok: false, reason: `géocodage HTTP ${res.status}` };
      const place = parseGeocodeFirst(await res.json());
      if (!place) return { ok: false, reason: `adresse introuvable : ${text}` };
      return { ok: true, place };
    } catch (error) {
      return {
        ok: false,
        reason: `réseau serveur : ${error instanceof Error ? error.message : String(error)}`,
      };
    }
  });
