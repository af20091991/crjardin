// Distance domicile → chantier pour le calcul d'empreinte, à partir de la fiche client PP.
// Règles : le nom du chantier doit correspondre sans ambiguïté à une seule fiche client avec adresse ;
// sinon aucune distance n'est proposée (la saisie manuelle reste possible).

import { MAPPING_ORIGIN_ADDRESS, routeFromOrigin } from "@/lib/mapping";
import { geocodeAddress } from "@/lib/maps.functions";
import type { ClientMatch } from "@/lib/empreinte-client-match";

export interface OneWayDistance {
  km: number;
  kind: "route" | "estimate";
}

/** Distance routière aller (km) entre deux adresses. */
export async function routeDistanceKm(
  fromAddress: string,
  toAddress: string,
): Promise<OneWayDistance | null> {
  const origin = await geocodeAddress({ data: { address: fromAddress } });
  const dest = await geocodeAddress({ data: { address: toAddress } });
  if (!origin || !dest) return null;
  const info = await routeFromOrigin(
    { lat: origin.lat, lng: origin.lng },
    { lat: dest.lat, lng: dest.lng },
  );
  return { km: Math.round((info.distanceMeters / 1000) * 10) / 10, kind: info.kind };
}

/** Distance routière aller (km) entre l'adresse de référence et l'adresse client. */
export function oneWayDistanceKm(clientAddress: string): Promise<OneWayDistance | null> {
  return routeDistanceKm(MAPPING_ORIGIN_ADDRESS, clientAddress);
}
