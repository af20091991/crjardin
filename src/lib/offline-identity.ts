// Identité locale pour le travail hors connexion.
// - Après une connexion réussie en ligne, on conserve l'identifiant du compte, son
//   statut d'approbation et ses rôles. Hors connexion, la garde d'accès s'appuie
//   sur ces informations au lieu de renvoyer vers la page de connexion.
// - L'e-mail saisi et validé est mémorisé pour ne plus le retaper. Le mot de passe
//   n'est JAMAIS stocké ici.
import { supabase } from "@/integrations/supabase/client";
import { isOfflineSimulationOn } from "@/lib/offline-simulation";

const IDENTITY_KEY = "pp-offline-identity";
const EMAIL_KEY = "pp-remembered-email";

export interface OfflineIdentity {
  userId: string;
  email: string;
  approved: boolean;
  roles: string[];
  savedAt: number;
}

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function writeJson(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Stockage indisponible (mode privé, quota) : l'identité n'est simplement pas conservée.
  }
}

function removeKey(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Sans effet.
  }
}

export function saveOfflineIdentity(identity: Omit<OfflineIdentity, "savedAt">): void {
  if (typeof window === "undefined") return;
  writeJson(IDENTITY_KEY, { ...identity, savedAt: Date.now() });
}

export function readOfflineIdentity(): OfflineIdentity | null {
  if (typeof window === "undefined") return null;
  const value = readJson<OfflineIdentity>(IDENTITY_KEY);
  if (!value || typeof value.userId !== "string" || !value.userId) return null;
  return { ...value, roles: Array.isArray(value.roles) ? value.roles : [] };
}

/** Appelé à la déconnexion volontaire : l'appareil ne doit plus ouvrir la session seul. */
export function clearOfflineIdentity(): void {
  if (typeof window === "undefined") return;
  removeKey(IDENTITY_KEY);
}

export function rememberLoginEmail(email: string): void {
  if (typeof window === "undefined") return;
  const clean = email.trim();
  if (clean) writeJson(EMAIL_KEY, clean);
}

export function readRememberedEmail(): string {
  if (typeof window === "undefined") return "";
  const value = readJson<string>(EMAIL_KEY);
  return typeof value === "string" ? value.trim() : "";
}

/**
 * Vrai si l'échec vient du réseau (ou d'une simulation hors ligne), et non d'un
 * refus du serveur : une session expirée ou invalide reste une vraie déconnexion.
 */
export function isNetworkFailure(error: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  if (isOfflineSimulationOn()) return true;
  const e = error as { status?: number; name?: string } | null;
  if (!e) return false;
  if (e.status === 401 || e.status === 403) return false;
  return e.name === "AuthRetryableFetchError" || e.status === 0;
}

/** Identifiant du compte : session en ligne, sinon identité locale (hors connexion). */
export async function currentUserIdOrOffline(): Promise<string | undefined> {
  const { data } = await supabase.auth.getSession();
  return data.session?.user.id ?? readOfflineIdentity()?.userId;
}
