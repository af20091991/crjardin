// Captures d'écran PP à plusieurs largeurs, pour contrôle visuel des PR.
// Usage : node scripts/ci/pp-responsive-captures.mjs <url-de-base> <dossier-sortie>
// Pages publiques seulement, sauf si PP_TEST_EMAIL / PP_TEST_PASSWORD sont fournis
// (étape de connexion non encore implémentée : voir la PR).
// NODE_PATH ne s'applique pas aux imports ESM : le module est donné par chemin absolu.
const { chromium } = await import(process.env.PLAYWRIGHT_MODULE ?? "playwright");
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [baseUrl = "http://localhost:4173", outDir = "captures"] = process.argv.slice(2);
const WIDTHS = [360, 768, 1024, 1366, 1920];
const PAGES = ["/"];

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
const failures = [];

for (const width of WIDTHS) {
  const page = await browser.newPage({ viewport: { width, height: 900 } });
  for (const path of PAGES) {
    const name = `${path === "/" ? "accueil" : path.replace(/\W+/g, "-")}-${width}.png`;
    try {
      const response = await page.goto(baseUrl + path, {
        waitUntil: "networkidle",
        timeout: 30000,
      });
      if (!response || response.status() >= 400) throw new Error(`HTTP ${response?.status()}`);
      await page.screenshot({ path: join(outDir, name), fullPage: true });
    } catch (error) {
      failures.push(`${name}: ${error.message}`);
    }
  }
  await page.close();
}

await browser.close();
if (failures.length) {
  console.error("Captures en échec :\n" + failures.join("\n"));
  process.exit(1);
}
console.log(`Captures générées dans ${outDir}`);
