// E-Jumpy — Routage OpenRouteService : construction de la requête et lecture du résultat (logique pure).
// Format vérifié le 02/01/2027 par le workflow ors-check (HTTP 200) :
//   réponse JSON avec « routes[0].summary » = { distance (m), duration (s) }.
// Aucun appel réseau ici : la clé API reste côté serveur.

export const ORS_DIRECTIONS_URL = "https://api.heigit.org/openrouteservice/v2/directions";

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
