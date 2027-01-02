import { AROME_BASE_URL, AROME_VARIABLES, candidateRuns, coverageId, gridBox, hourlyCoverageId } from "../src/lib/meteo-arome";
const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
const tok = (await (await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", { method: "POST", headers: { Authorization: `Basic ${secret}` } })).json()) as { access_token: string };
const box = gridBox(43.6108, 3.8767);
const run = candidateRuns(new Date(), 1)[0];
const tests: [string, string, string][] = [
  ["temp_range", coverageId(AROME_VARIABLES.temperature, run), "subset=height(2)&subset=time(3600,183600)"],
  ["precip_range", hourlyCoverageId(AROME_VARIABLES.precipitation, run), "subset=time(3600,183600)"],
  ["cloud_range", coverageId(AROME_VARIABLES.cloud, run), "subset=time(3600,183600)"],
];
for (const [name, cov, sub] of tests) {
  const url = `${AROME_BASE_URL}/GetCoverage?service=WCS&version=2.0.1&coverageid=${cov}&format=application/wmo-grib&${sub}&subset=lat(${box.latMin},${box.latMax})&subset=long(${box.lonMin},${box.lonMax})`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${tok.access_token}` } });
  const bytes = new Uint8Array(await res.arrayBuffer());
  const text = new TextDecoder("latin1").decode(bytes);
  console.log("RANGE", name, res.status, "bytes", bytes.length, "GRIB_markers", text.split("GRIB").length - 1, res.status !== 200 ? text.slice(0, 120) : "");
}
