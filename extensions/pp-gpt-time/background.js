/* global browser */
// Accumule le temps actif par jour, puis l'envoie à PP par tranches (jamais deux fois).
// Stockage : days (secondes mesurées), sent (secondes déjà envoyées), config (clé, adresse).
const DAY_CAP_S = 36000; // 10 h maximum par jour
const CHUNK_S = 14400; // 4 h maximum par déclaration
const KEEP_DAYS = 14;
const FLUSH_MIN = 5;

const today = () => new Date().toLocaleDateString("sv-SE");

async function load() {
  const {
    days = {},
    sent = {},
    config = {},
  } = await browser.storage.local.get(["days", "sent", "config"]);
  return { days, sent, config };
}

browser.runtime.onInstalled.addListener(() =>
  browser.alarms.create("flush", { periodInMinutes: FLUSH_MIN }),
);
browser.alarms.onAlarm.addListener((a) => {
  if (a.name === "flush") flush();
});

// Envoi : seule la différence entre mesuré et déjà envoyé part, et `sent` n'avance qu'après une réponse OK.
async function flush() {
  const { days, sent, config } = await load();
  if (!config.secret) return { ok: false, reason: "Clé non configurée" };
  const endpoint = config.endpoint || "https://pp.delagraineaujardin.com/api/public/dev-time";
  for (const day of Object.keys(days).sort()) {
    let remaining = (days[day] ?? 0) - (sent[day] ?? 0);
    while (remaining > 0) {
      const seconds = Math.min(remaining, CHUNK_S);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json", "x-dev-time-key": config.secret },
          body: JSON.stringify({
            seconds,
            description: `ChatGPT ${day} (mesure navigateur)`,
            source: "gpt",
          }),
        });
        if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      } catch (e) {
        return { ok: false, reason: String(e) };
      }
      sent[day] = (sent[day] ?? 0) + seconds;
      remaining -= seconds;
      await browser.storage.local.set({ sent });
    }
  }
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toLocaleDateString("sv-SE");
  for (const map of [days, sent]) for (const k of Object.keys(map)) if (k < cutoff) delete map[k];
  await browser.storage.local.set({ days, sent });
  return { ok: true };
}

// Un seul écouteur : plusieurs écouteurs feraient répondre le premier, pas le bon.
browser.runtime.onMessage.addListener(async (msg) => {
  if (msg?.type === "active") {
    const { days } = await load();
    const d = today();
    days[d] = Math.min((days[d] ?? 0) + Number(msg.seconds || 0), DAY_CAP_S);
    await browser.storage.local.set({ days });
    return;
  }
  if (msg?.type === "flush-now") return flush();
  if (msg?.type === "status") {
    const { days, sent } = await load();
    return { today: days[today()] ?? 0, sentToday: sent[today()] ?? 0 };
  }
});
