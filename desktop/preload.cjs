// Aucune API Node exposée à la page : seule la vérification manuelle des mises à jour est exposée.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("ppDesktop", {
  checkForUpdates: () => ipcRenderer.invoke("pp:check-updates"),
});
