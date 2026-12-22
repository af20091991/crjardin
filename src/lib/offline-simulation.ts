// Mode hors ligne simulé : outil de test du mode bureau.
// Quand il est activé (réglage propre au navigateur), les appels vers la base
// et vers les fonctions serveur échouent comme le ferait une coupure réseau.
// L'application reste chargée, les lectures passent par le cache, et les
// écritures sont mises en file d'attente puis envoyées à la désactivation.
const STORAGE_KEY = "pp-offline-simulation";

export function isOfflineSimulationOn(): boolean {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Active ou désactive la simulation puis recharge la page pour l'appliquer proprement. */
export function setOfflineSimulation(on: boolean): void {
  try {
    if (on) window.localStorage.setItem(STORAGE_KEY, "1");
    else window.localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Stockage indisponible : la simulation ne peut pas être changée.
    return;
  }
  window.location.reload();
}

/** Vrai si la requête doit échouer en mode simulé : base Supabase ou fonctions serveur. */
export function shouldBlockRequest(url: string, simulated: boolean, pageHref: string): boolean {
  if (!simulated) return false;
  try {
    const target = new URL(url, pageHref);
    if (target.hostname.endsWith(".supabase.co")) return true;
    return target.origin === new URL(pageHref).origin && target.pathname.startsWith("/_serverFn");
  } catch {
    return false;
  }
}

/** Installe le filtre sur fetch uniquement si la simulation est active au démarrage. */
export function installOfflineSimulation(): void {
  if (typeof window === "undefined" || !isOfflineSimulationOn()) return;
  const original = window.fetch.bind(window);
  window.fetch = (input: RequestInfo | URL, init?: RequestInit) => {
    const url = input instanceof Request ? input.url : String(input);
    if (shouldBlockRequest(url, true, window.location.href)) {
      return Promise.reject(new TypeError("Failed to fetch (mode hors ligne simulé)"));
    }
    return original(input, init);
  };
}
