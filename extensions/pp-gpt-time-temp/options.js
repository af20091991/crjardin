/* global browser */
const $ = (id) => document.getElementById(id);
const show = (text) => {
  $("status").textContent = text;
};
const fmt = (s) => `${(s / 3600).toFixed(2)} h`;

async function refresh() {
  const { config = {} } = await browser.storage.local.get("config");
  $("endpoint").value = config.endpoint || $("endpoint").value;
  const st = await browser.runtime.sendMessage({ type: "status" });
  show(`Aujourd'hui : ${fmt(st.today)} mesurées, ${fmt(st.sentToday)} envoyées.`);
}

$("save").addEventListener("click", async () => {
  await browser.storage.local.set({
    config: { secret: $("secret").value.trim(), endpoint: $("endpoint").value.trim() },
  });
  $("secret").value = "";
  show("Réglages enregistrés. Clé stockée localement, non affichée.");
});

$("send").addEventListener("click", async () => {
  const r = await browser.runtime.sendMessage({ type: "flush-now" });
  show(r.ok ? "Envoi effectué." : `Échec : ${r.reason}`);
  setTimeout(refresh, 300);
});

$("transfer").addEventListener("click", async () => {
  const r = await browser.runtime.sendMessage({ type: "transfer" });
  show(r.ok ? `Transfert effectué (${r.moved ?? 0} période(s)).` : `Échec : ${r.reason}`);
  setTimeout(refresh, 300);
});

refresh();
