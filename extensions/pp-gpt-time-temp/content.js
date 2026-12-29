/* global browser */
// Détecte l'activité réelle de l'utilisateur sur ChatGPT et envoie un signal toutes les 15 s.
// Aucun contenu de conversation n'est lu ni transmis : seulement « actif / inactif ».
const TICK_MS = 15000;
const IDLE_MS = 120000;
let lastActivity = 0;

for (const type of ["mousemove", "keydown", "scroll", "pointerdown", "touchstart"]) {
  window.addEventListener(
    type,
    () => {
      lastActivity = Date.now();
    },
    { passive: true },
  );
}

setInterval(() => {
  const visible = document.visibilityState === "visible";
  const recent = Date.now() - lastActivity < IDLE_MS;
  if (visible && recent) {
    browser.runtime.sendMessage({ type: "active", seconds: TICK_MS / 1000 }).catch(() => {});
  }
}, TICK_MS);
