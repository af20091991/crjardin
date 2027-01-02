import { getCoverage } from "../src/lib/meteo-arome.server";
import { AROME_VARIABLES, candidateRuns, gridBox, hourlyCoverageId } from "../src/lib/meteo-arome";
const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
const tok = (await (await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", { method: "POST", headers: { Authorization: `Basic ${secret}` } })).json()) as { access_token: string };
const box = gridBox(43.6108, 3.8767);
const run = candidateRuns(new Date(), 1)[0];
for (const [name, v] of [["precip", AROME_VARIABLES.precipitation], ["snow", AROME_VARIABLES.snow]] as const) {
  const errs: string[] = [];
  let ok = 0;
  for (const hour of [1, 2, 10, 25, 40, 51]) {
    try {
      const b = await getCoverage(tok.access_token, hourlyCoverageId(v, run), hour, box, false);
      ok++;
      if (hour === 2) console.log("SAMPLE", name, b.length);
    } catch (e) {
      errs.push(`h${hour}:${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log("VAR", name, "ok", ok, "/ 6", errs.slice(0, 3).join(" | "));
}
