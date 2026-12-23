#!/usr/bin/env node
// Source unique du numéro de version : la première entrée de src/lib/changelog.ts (APP_VERSION).
// Usage :
//   node scripts/sync-versions.mjs --print   → affiche la version (semver X.Y.Z)
//   node scripts/sync-versions.mjs --check   → échoue si mobile/desktop ne correspondent pas
//   node scripts/sync-versions.mjs --write   → écrit la version partout
// Le code de build Android (latestBuild) est volontairement NON modifié ici : il ne doit
// augmenter que lorsqu'une nouvelle APK est réellement publiée.
import { readFileSync, writeFileSync } from "node:fs";

const mode = process.argv[2] ?? "--check";
const changelog = readFileSync("src/lib/changelog.ts", "utf8");
const start = changelog.indexOf("export const CHANGELOG");
const match = changelog.slice(start).match(/version:\s*"([^"]+)"/);
if (!match) {
  console.error("Version introuvable dans src/lib/changelog.ts");
  process.exit(1);
}
const raw = match[1];
const version = raw.split(".").length === 2 ? `${raw}.0` : raw; // semver pour npm / electron-builder
if (!/^\d+\.\d+\.\d+$/.test(version)) {
  console.error(`Version invalide : ${raw}`);
  process.exit(1);
}

if (mode === "--print") {
  console.log(version);
  process.exit(0);
}

const targets = [
  {
    file: "public/mobile-version.json",
    read: (j) => j.versionName,
    write: (j) => (j.versionName = raw),
  },
  { file: "mobile/package.json", read: (j) => j.version, write: (j) => (j.version = version) },
  { file: "desktop/package.json", read: (j) => j.version, write: (j) => (j.version = version) },
];

let mismatches = 0;
for (const t of targets) {
  const json = JSON.parse(readFileSync(t.file, "utf8"));
  const current = t.read(json);
  const expected = t.file.endsWith("mobile-version.json") ? raw : version;
  if (mode === "--check") {
    if (current !== expected) {
      mismatches++;
      console.error(`${t.file} : ${current} (attendu ${expected})`);
    }
  } else if (mode === "--write") {
    t.write(json);
    writeFileSync(t.file, JSON.stringify(json, null, 2) + "\n");
    console.log(`${t.file} → ${expected}`);
  }
}

if (mode === "--check") {
  if (mismatches) {
    console.error("Versions désynchronisées : lancer `node scripts/sync-versions.mjs --write`.");
    process.exit(1);
  }
  console.log(`Versions synchronisées : ${raw} (${version})`);
}
