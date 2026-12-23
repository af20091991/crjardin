// Pilot Pro — application Windows.
// Lance le serveur Node embarqué (build TanStack Start) sur 127.0.0.1 et affiche PP dans une fenêtre.
// Les données sont celles de la base de production : toute modification en ligne apparaît ici.
// Hors ligne, l'application démarre et affiche les dernières données connues (cache IndexedDB).
const { app, BrowserWindow, shell, dialog, net, ipcMain } = require("electron");
const { autoUpdater } = require("electron-updater");
const { spawn } = require("node:child_process");
const path = require("node:path");
const fs = require("node:fs");

// Port fixe : l'origine (127.0.0.1:PORT) doit rester identique d'un lancement à l'autre,
// sinon la session et le cache IndexedDB seraient perdus à chaque démarrage.
const PORT = 47315;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const START_TIMEOUT_MS = 30000;

let serverProcess = null;
let mainWindow = null;

function resourceRoot() {
  return app.isPackaged ? process.resourcesPath : path.join(__dirname, "..");
}

function readConfig() {
  // config.json est généré par la CI (URL et clé publique, jamais de clé service_role).
  return JSON.parse(fs.readFileSync(path.join(__dirname, "config.json"), "utf8"));
}

function serverEntry() {
  // Build packagé : resources/app/.output/server/index.mjs ; dev : ../.output/server/index.mjs
  const packaged = path.join(process.resourcesPath, "app", ".output", "server", "index.mjs");
  const dev = path.join(resourceRoot(), ".output", "server", "index.mjs");
  return app.isPackaged ? packaged : dev;
}

function startServer() {
  const cfg = readConfig();
  const entry = serverEntry();
  if (!fs.existsSync(entry)) throw new Error(`Serveur introuvable : ${entry}`);
  serverProcess = spawn(process.execPath, [entry], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: "1",
      HOST: "127.0.0.1",
      PORT: String(PORT),
      NODE_ENV: "production",
      SUPABASE_URL: cfg.supabaseUrl,
      SUPABASE_PUBLISHABLE_KEY: cfg.supabasePublishableKey,
    },
    stdio: ["ignore", "pipe", "pipe"],
    windowsHide: true,
  });
  serverProcess.stderr.on("data", (d) => console.error(String(d)));
  serverProcess.on("exit", (code) => {
    serverProcess = null;
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadFile(path.join(__dirname, "error.html"));
    }
    console.error(`Serveur arrêté (code ${code})`);
  });
}

function waitForServer() {
  const deadline = Date.now() + START_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = net.request({ method: "GET", url: `${ORIGIN}/` });
      req.on("response", (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() > deadline) reject(new Error("Le serveur local ne répond pas."));
        else setTimeout(attempt, 300);
      });
      req.end();
    };
    attempt();
  });
}

function isAppUrl(url) {
  try {
    return new URL(url).origin === ORIGIN;
  } catch {
    return false;
  }
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: "Pilot Pro",
    backgroundColor: "#F9F7F2",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // Les liens externes (Google Maps, documentation, etc.) s'ouvrent dans le navigateur par défaut.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (!isAppUrl(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (!isAppUrl(url)) {
      event.preventDefault();
      shell.openExternal(url);
    }
  });

  // Bouton « Mettre à jour » injecté dans la page (bureau uniquement, aucun effet sur le web).
  mainWindow.webContents.on("did-finish-load", () => {
    if (isAppUrl(mainWindow.webContents.getURL())) {
      mainWindow.webContents.executeJavaScript(UPDATE_BUTTON_SCRIPT).catch(() => undefined);
    }
  });
}

// Script exécuté dans la page : ajoute un bouton discret en bas à droite.
const UPDATE_BUTTON_SCRIPT = `(() => {
  if (document.getElementById("pp-desktop-update-btn") || !window.ppDesktop) return;
  const btn = document.createElement("button");
  btn.id = "pp-desktop-update-btn";
  btn.type = "button";
  btn.textContent = "Mettre à jour";
  btn.title = "Vérifier s'il existe une nouvelle version de Pilot Pro";
  Object.assign(btn.style, {
    position: "fixed", right: "16px", bottom: "16px", zIndex: "2147483647",
    padding: "6px 12px", borderRadius: "8px", border: "1px solid #4F8E33",
    background: "#FFFFFF", color: "#4F8E33", font: "600 12px Inter, system-ui, sans-serif",
    cursor: "pointer", boxShadow: "0 1px 4px rgba(0,0,0,0.12)"
  });
  btn.addEventListener("click", () => {
    btn.disabled = true;
    btn.textContent = "Recherche…";
    window.ppDesktop.checkForUpdates().finally(() => {
      btn.disabled = false;
      btn.textContent = "Mettre à jour";
    });
  });
  document.body.appendChild(btn);
})();`;

// Mise à jour automatique : vérifie les releases GitHub au démarrage puis toutes les 4 heures.
// Hors ligne, la vérification échoue silencieusement et l'application fonctionne normalement.
function setupAutoUpdate() {
  if (!app.isPackaged) return;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on("update-downloaded", async (info) => {
    const { response } = await dialog.showMessageBox(mainWindow, {
      type: "info",
      buttons: ["Redémarrer maintenant", "Plus tard"],
      defaultId: 0,
      cancelId: 1,
      title: "Pilot Pro",
      message: `Pilot Pro ${info.version} est prête à être installée.`,
      detail: "La mise à jour sera installée au redémarrage de l'application.",
    });
    if (response === 0) autoUpdater.quitAndInstall();
  });
  autoUpdater.on("error", (error) => console.error("Mise à jour :", error?.message ?? error));
  const check = () => autoUpdater.checkForUpdates().catch(() => undefined);
  check();
  setInterval(check, 4 * 60 * 60 * 1000);

  // Vérification manuelle déclenchée par le bouton : retour explicite à l'utilisateur.
  ipcMain.handle("pp:check-updates", async () => {
    const parent = mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined;
    const showInfo = (message) =>
      dialog.showMessageBox(parent, { type: "info", title: "Pilot Pro", message, buttons: ["OK"] });
    try {
      const result = await autoUpdater.checkForUpdates();
      const remote = result?.updateInfo?.version;
      if (!remote || remote === app.getVersion()) {
        await showInfo(`Pilot Pro est à jour (version ${app.getVersion()}).`);
      }
      // Si une version plus récente existe, elle est téléchargée automatiquement
      // et la boîte « Redémarrer maintenant » s'affiche (voir update-downloaded).
    } catch (error) {
      await dialog.showMessageBox(parent, {
        type: "error",
        title: "Pilot Pro",
        message: "Impossible de vérifier les mises à jour.",
        detail: "Vérifiez votre connexion internet puis réessayez.",
        buttons: ["OK"],
      });
      console.error("Mise à jour :", error?.message ?? error);
    }
  });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    createWindow();
    try {
      startServer();
      await waitForServer();
      await mainWindow.loadURL(ORIGIN);
      setupAutoUpdate();
    } catch (error) {
      await dialog.showErrorBox("Pilot Pro", String(error.message ?? error));
      await mainWindow.loadFile(path.join(__dirname, "error.html"));
    }
  });

  app.on("window-all-closed", () => app.quit());
  app.on("before-quit", () => {
    if (serverProcess) serverProcess.kill();
  });
}
