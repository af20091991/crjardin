// E-Jumpy — Routage OpenRouteService : construction de la requête et lecture du résultat (logique pure).
// Format vérifié le 02/01/2027 par le workflow ors-check (HTTP 200) :
//   réponse JSON avec « routes[0].summary » = { distance (m), duration (s) }.
// Aucun appel réseau ici : la clé API reste côté serveur.

export const ORS_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions";
export const ORS_GEOCODE_URL = "https://api.heigit.org/pelias/v1";

export type OrsProfile = "driving-car" | "driving-hgv";

export interface LngLat {
  lng: number;
  lat: number;
}

export interface RouteSummary {
  distanceKm: number;
  durationMin: number;
}

/** Corps de requête : points dans l'ordre (longitude, latitude), comme exigé par ORS. */
export function buildDirectionsBody(points: LngLat[]) {
  if (points.length < 2) throw new Error("Au moins deux points sont nécessaires.");
  for (const p of points) {
    if (!Number.isFinite(p.lng) || !Number.isFinite(p.lat)) throw new Error("Coordonnée invalide.");
    if (Math.abs(p.lat) > 90 || Math.abs(p.lng) > 180) throw new Error("Coordonnée hors limites.");
  }
  return { coordinates: points.map((p) => [p.lng, p.lat]) };
}

/** Lit le résumé du premier itinéraire. Renvoie null si la réponse n'a pas la forme attendue. */
export function parseDirectionsSummary(response: unknown): RouteSummary | null {
  if (typeof response !== "object" || response === null) return null;
  const routes = (response as { routes?: unknown }).routes;
  if (!Array.isArray(routes) || routes.length === 0) return null;
  const summary = (routes[0] as { summary?: { distance?: unknown; duration?: unknown } }).summary;
  if (!summary || typeof summary.distance !== "number" || typeof summary.duration !== "number") {
    return null;
  }
  return {
    distanceKm: Math.round((summary.distance / 1000) * 10) / 10,
    durationMin: Math.round(summary.duration / 60),
  };
}

export interface GeocodedPlace {
  label: string;
  lat: number;
  lng: number;
}

/** Lit le premier résultat du géocodage Pelias (api.heigit.org/pelias/v1/search, format vérifié le 02/01/2027). */
export function parseGeocodeFirst(response: unknown): GeocodedPlace | null {
  if (typeof response !== "object" || response === null) return null;
  const features = (response as { features?: unknown }).features;
  if (!Array.isArray(features) || features.length === 0) return null;
  const first = features[0] as {
    geometry?: { coordinates?: unknown };
    properties?: { label?: unknown };
  };
  const coords = first.geometry?.coordinates;
  if (!Array.isArray(coords) || typeof coords[0] !== "number" || typeof coords[1] !== "number") {
    return null;
  }
  const label = typeof first.properties?.label === "string" ? first.properties.label : "";
  return { label, lng: coords[0], lat: coords[1] };
}
