#!/usr/bin/env node
/* global fetch, console, process */
// PP - Compteur temps Claude : mesure le temps de session de Claude Code sur ce PC
// et l'envoie au compteur de développement de Pilot Pro (source « claude »).
//
// Méthode : les horodatages des échanges (fichiers ~/.claude/projects/**/*.jsonl) sont
// triés ; un écart ≤ 30 min entre deux échanges compte comme du travail continu.
// Seuls les nombres de secondes sont envoyés, jamais le contenu des conversations.
//
// Rattrapage : --depuis=AAAA-MM-JJ (premier passage uniquement) compte à partir de cette date.
// Usage :
//   node pp-claude-time.mjs            envoi unique
//   node pp-claude-time.mjs --loop     envoi toutes les 30 min (lancé au démarrage de Windows)
//   node pp-claude-time.mjs --dry-run  affiche les calculs sans rien envoyer
// Variable requise : DEV_TIME_SECRET (clé du compteur).

import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

const ENDPOINT =
  process.env.PP_DEV_TIME_URL || "https://pp.delagraineaujardin.com/api/public/dev-time";
const SECRET = process.env.DEV_TIME_SECRET || "";
const PROJECTS = join(homedir(), ".claude", "projects");
const STATE_DIR = join(process.env.LOCALAPPDATA || homedir(), "pp-dev-time");
const STATE_FILE = join(STATE_DIR, "state.json");
const LOG_FILE = join(STATE_DIR, "journal.log");

const GAP_MS = 30 * 60 * 1000;
const DAY_CAP_S = 10 * 3600;
const CHUNK_S = 4 * 3600;
const WINDOW_MS = 14 * 86400000;
const LOOP_MS = 30 * 60 * 1000;

const dryRun = process.argv.includes("--dry-run");
const depuisArg = process.argv.find((a) => a.startsWith("--depuis="))?.slice("--depuis=".length);
const loop = process.argv.includes("--loop");

function log(message) {
  mkdirSync(STATE_DIR, { recursive: true });
  const line = `${new Date().toISOString()} ${message}`;
  appendFileSync(LOG_FILE, line + "\n");
  console.log(line);
}

const localDay = (ms) => new Date(ms).toLocaleDateString("sv-SE");

function loadState() {
  if (!existsSync(STATE_FILE)) return { start: depuisArg || localDay(Date.now()), sent: {} };
  return JSON.parse(readFileSync(STATE_FILE, "utf8"));
}

function saveState(state) {
  mkdirSync(STATE_DIR, { recursive: true });
  writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function* jsonlFiles(dir, minMtime) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* jsonlFiles(path, minMtime);
    else if (entry.name.endsWith(".jsonl") && statSync(path).mtimeMs >= minMtime) yield path;
  }
}

function collectTimestamps() {
  const minMtime = Date.now() - WINDOW_MS;
  const stamps = [];
  for (const file of jsonlFiles(PROJECTS, minMtime)) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const ms = Date.parse(JSON.parse(line).timestamp);
        if (Number.isFinite(ms) && ms >= minMtime) stamps.push(ms);
      } catch {
        // ligne illisible : ignorée
      }
    }
  }
  return stamps.sort((a, b) => a - b);
}

// Secondes de travail par jour local, plafonnées à 10 h.
function workSecondsByDay(stamps) {
  const byDay = new Map();
  for (let i = 1; i < stamps.length; i++) {
    const gap = stamps[i] - stamps[i - 1];
    if (gap > GAP_MS) continue;
    const day = localDay(stamps[i - 1]);
    byDay.set(day, (byDay.get(day) ?? 0) + Math.round(gap / 1000));
  }
  for (const [day, s] of byDay) byDay.set(day, Math.min(s, DAY_CAP_S));
  return byDay;
}

async function send(seconds, day) {
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "content-type": "application/json", "x-dev-time-key": SECRET },
    body: JSON.stringify({
      seconds,
      description: `Claude Code ${day} (mesure automatique)`,
      source: "claude",
    }),
  });
  return res.ok;
}

async function run() {
  const state = loadState();
  if (!existsSync(STATE_FILE) && !dryRun) saveState(state); // fige le jour de départ
  const computed = workSecondsByDay(collectTimestamps());
  const days = [...computed.keys()].filter((d) => d >= state.start).sort();

  if (dryRun) {
    for (const d of days)
      log(
        `[dry-run] ${d} : ${(computed.get(d) / 3600).toFixed(2)} h calculées, ${((state.sent[d] ?? 0) / 3600).toFixed(2)} h déjà envoyées`,
      );
    return;
  }
  if (!SECRET) {
    log("DEV_TIME_SECRET absent : rien envoyé. Lancez l'installation.");
    return;
  }

  for (const d of days) {
    let remaining = computed.get(d) - (state.sent[d] ?? 0);
    while (remaining > 0) {
      const seconds = Math.min(remaining, CHUNK_S);
      let ok = false;
      try {
        ok = await send(seconds, d);
      } catch (error) {
        log(`Réseau indisponible pour ${d} : ${error.message}`);
        return;
      }
      if (!ok) {
        log(`Refus du serveur pour ${d} : rien d'ajouté, nouvelle tentative au prochain passage`);
        return;
      }
      state.sent[d] = (state.sent[d] ?? 0) + seconds;
      remaining -= seconds;
      saveState(state);
      log(`Envoyé ${(seconds / 3600).toFixed(2)} h pour ${d}`);
    }
  }
  saveState(state);
}

if (loop) {
  const tick = () => run().catch((error) => log(`Erreur : ${error.message}`));
  tick();
  setInterval(tick, LOOP_MS);
} else {
  run().catch((error) => log(`Erreur : ${error.message}`));
}
