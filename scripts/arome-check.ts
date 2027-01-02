import { fetchAromeForecast } from "../src/lib/meteo-arome.server";

const t0 = Date.now();
const first = await fetchAromeForecast(43.6108, 3.8767);
console.log("T1_S", Math.round((Date.now() - t0) / 1000));
const t1 = Date.now();
const second = await fetchAromeForecast(43.55, 3.62);
console.log("T2_MS", Date.now() - t1);
for (const [label, r] of [["P1", first], ["P2", second]] as const) {
  if (!r.ok) { console.log(label, "FAIL", r.reason); continue; }
  const all = Object.values(r.forecast.days).flatMap((d) => d.hours);
  const c = (f: (h: (typeof all)[number]) => boolean) => all.filter(f).length;
  console.log(label, "hours", all.length, "temp", c((h) => h.temperature !== null), "hum", c((h) => h.humidity !== null), "rain", c((h) => h.precipitation !== null), "cat", c((h) => h.category !== null));
  console.log(label, "Tmin/Tmax", Math.min(...all.map((h) => h.temperature ?? 99)), Math.max(...all.map((h) => h.temperature ?? -99)), "RHmax", Math.max(...all.map((h) => h.humidity ?? 0)));
}
