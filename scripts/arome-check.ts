import { getCoverage } from "../src/lib/meteo-arome.server";
import { AROME_VARIABLES, coverageId, gridBox, candidateRuns, hourlyCoverageId } from "../src/lib/meteo-arome";
const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
const tok = (await (await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", { method: "POST", headers: { Authorization: `Basic ${secret}` } })).json()) as { access_token: string };
const box = gridBox(43.6108, 3.8767);
const runs = candidateRuns(new Date(), 2);
for (const run of runs) {
  const row: string[] = [];
  for (const hour of [22, 23, 24, 25, 28, 29, 30, 36]) {
    try {
      const b = await getCoverage(tok.access_token, coverageId(AROME_VARIABLES.temperature, run), hour, box, true);
      row.push(`${hour}:ok${b.length}`);
    } catch (e) {
      row.push(`${hour}:${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log("RUN", run.toISOString(), row.join(" "));
}
