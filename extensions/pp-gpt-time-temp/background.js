/* global browser */
// Accumule le temps actif par source (ChatGPT → gpt, Claude web → claude-web) et par jour,
// puis l'envoie à PP par tranches. Clés de stockage : « source|jour ».
// Stockage : days (secondes mesurées), sent (secondes déjà envoyées), config (clé, adresse).
const DAY_CAP_S = 36000; // 10 h maximum par jour et par source
const CHUNK_S = 14400; // 4 h maximum par déclaration
const KEEP_DAYS = 14;
const FLUSH_MIN = 5;

const SOURCES = {
  "chatgpt.com": { source: "gpt", label: "ChatGPT" },
  "claude.ai": { source: "claude-web", label: "Claude (web)" },
};

const today = () => new Date().toLocaleDateString("sv-SE");

function sourceOf(url) {
  try {
    const host = new URL(url).hostname;
    return Object.keys(SOURCES).find((h) => host === h || host.endsWith("." + h));
  } catch {
    return undefined;
  }
}

// Les anciennes clés (sans source) étaient toutes du ChatGPT.
function parseKey(key) {
  const i = key.indexOf("|");
  if (i < 0) return { source: "gpt", day: key };
  return { source: key.slice(0, i), day: key.slice(i + 1) };
}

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
  for (const key of Object.keys(days).sort()) {
    const { source, day } = parseKey(key);
    const label = Object.values(SOURCES).find((s) => s.source === source)?.label ?? source;
    let remaining = (days[key] ?? 0) - (sent[key] ?? 0);
    while (remaining > 0) {
      const seconds = Math.min(remaining, CHUNK_S);
      try {
        const res = await fetch(endpoint, {
          method: "POST",
          headers: { "content-type": "application/json", "x-dev-time-key": config.secret },
          body: JSON.stringify({
            seconds,
            description: `${label} ${day} (mesure navigateur)`,
            source,
          }),
        });
        if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
      } catch (e) {
        return { ok: false, reason: String(e) };
      }
      sent[key] = (sent[key] ?? 0) + seconds;
      remaining -= seconds;
      await browser.storage.local.set({ sent });
    }
  }
  const cutoff = new Date(Date.now() - KEEP_DAYS * 86400000).toLocaleDateString("sv-SE");
  for (const map of [days, sent])
    for (const k of Object.keys(map)) if (parseKey(k).day < cutoff) delete map[k];
  await browser.storage.local.set({ days, sent });
  return { ok: true };
}

// Un seul écouteur : plusieurs écouteurs feraient répondre le premier, pas le bon.
browser.runtime.onMessage.addListener(async (msg, sender) => {
  if (msg?.type === "active") {
    const source = sourceOf(sender?.url);
    if (!source) return;
    const key = `${SOURCES[source].source}|${today()}`;
    const { days } = await load();
    days[key] = Math.min((days[key] ?? 0) + Number(msg.seconds || 0), DAY_CAP_S);
    await browser.storage.local.set({ days });
    return;
  }
  if (msg?.type === "flush-now") return flush();
  if (msg?.type === "transfer") return transferPending();
  if (msg?.type === "status") {
    const { days, sent } = await load();
    const d = today();
    let mesure = 0;
    let envoye = 0;
    for (const k of Object.keys(days)) {
      if (parseKey(k).day !== d) continue;
      mesure += days[k] ?? 0;
      envoye += sent[k] ?? 0;
    }
    return { today: mesure, sentToday: envoye };
  }
});

// Transfert : le temps non encore envoyé est remis à la version définitive, qui l'enverra.
// Le temps est marqué « envoyé » ici seulement après réponse OK de la version définitive.
const FINAL_ID = "pp-gpt-time@delagraineaujardin.com";
async function transferPending() {
  const { days, sent } = await load();
  const entries = [];
  for (const key of Object.keys(days)) {
    const pending = (days[key] ?? 0) - (sent[key] ?? 0);
    if (pending > 0) {
      const { source, day } = parseKey(key);
      entries.push({ key, source, day, seconds: pending });
    }
  }
  if (entries.length === 0) return { ok: true, moved: 0 };
  let res;
  try {
    res = await browser.runtime.sendMessage(FINAL_ID, {
      type: "import",
      batchId: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      entries: entries.map(({ source, day, seconds }) => ({ source, day, seconds })),
    });
  } catch (e) {
    return { ok: false, reason: "Version définitive absente ou désactivée : " + String(e) };
  }
  if (!res?.ok) return { ok: false, reason: res?.reason || "Refus de la version définitive" };
  for (const e of entries) sent[e.key] = (sent[e.key] ?? 0) + e.seconds;
  await browser.storage.local.set({ sent });
  return { ok: true, moved: entries.length };
}
