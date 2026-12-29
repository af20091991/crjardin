# Compteur de temps : Claude (PC) et GPT (navigateur)

## Claude : script sur votre PC

1. Installer Node.js (version LTS) depuis https://nodejs.org
2. Copier le dossier `scripts/dev-time` sur votre PC (par exemple dans `Documents\PP-dev-time`).
3. Ouvrir PowerShell dans ce dossier et lancer :
   `powershell -ExecutionPolicy Bypass -File .\installer-demarrage-windows.ps1`
4. Saisir la clé `DEV_TIME_SECRET` quand elle est demandée.
5. Vérifier : le raccourci **« PP - Compteur temps Claude »** est dans le dossier Démarrage
   (`Win + R`, taper `shell:startup`). Il apparaît aussi dans le Gestionnaire des tâches, onglet Démarrage.

Rattrapage (premier passage) : `node pp-claude-time.mjs --depuis=2026-12-23`.

Test sans envoi : `node pp-claude-time.mjs --dry-run`. Journal : `%LOCALAPPDATA%\pp-dev-time\journal.log`.

Règles : seules les sessions Claude Code sont mesurées (écart ≤ 30 min = travail continu,
10 h maximum par jour). Le comptage démarre au jour de l'installation : les jours antérieurs
sont déjà au compteur (forfait et rattrapage), donc non recomptés.

## GPT : extension Firefox

Dossier : `extensions/pp-gpt-time`. Mesure le temps où l'onglet chatgpt.com ou claude.ai est visible et utilisé
(aucun contenu de conversation n'est lu ni transmis). Envoie avec les sources `gpt` (ChatGPT) et `claude-web` (Claude web).

Installation (Firefox Developer Edition ou Nightly, qui acceptent les extensions non signées) :

1. Ouvrir `about:debugging#/runtime/this-firefox`
2. « Charger un module temporaire » et choisir `manifest.json` dans le dossier.
3. Ouvrir la page de réglages de l'extension, saisir la clé `DEV_TIME_SECRET`, enregistrer.

Limite : un module temporaire disparaît à chaque redémarrage de Firefox. Pour un usage permanent,
il faut le faire signer (AMO, distribution « non listée »).
