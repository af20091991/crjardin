import { getCoverage } from "../src/lib/meteo-arome.server";
import { AROME_VARIABLES, candidateRuns, gridBox } from "../src/lib/meteo-arome";

async function tokenOf(): Promise<string> {
  const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
  const res = await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", {
    method: "POST",
    headers: { Authorization: `Basic ${secret}` },
  });
  return ((await res.json()) as { access_token: string }).access_token;
}

const token = await tokenOf();
const box = gridBox(43.6108, 3.8767);
const run = candidateRuns(new Date(), 1)[0];
const cases: [string, string, boolean][] = [
  ["temp", AROME_VARIABLES.temperature, true],
  ["hum", AROME_VARIABLES.humidity, true],
  ["precip", AROME_VARIABLES.precipitation, false],
  ["cloud", AROME_VARIABLES.cloud, false],
  ["snow", AROME_VARIABLES.snow, false],
];
for (const [name, variable, h2] of cases) {
  const errs: string[] = [];
  let ok = 0;
  const hours = [1, 2, 10, 25, 40, 51];
  for (const hour of hours) {
    try {
      const b = await getCoverage(token, variable, run, hour, box, h2);
      ok++;
      if (hour === 2) console.log("SAMPLE", name, "h2 bytes", b.length, b.slice(0, 4).join(","));
    } catch (e) {
      errs.push(`h${hour}:${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.log("VAR", name, "ok", ok, "/", hours.length, errs.slice(0, 3).join(" | "));
}
