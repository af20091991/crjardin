import { fetchAromeForecast } from "../src/lib/meteo-arome.server";

const result = await fetchAromeForecast(43.6108, 3.8767);
if (!result.ok) {
  console.log("RESULT_FAIL", result.reason);
  process.exit(1);
}
const days = Object.values(result.forecast.days);
const all = days.flatMap((d) => d.hours);
const count = (f: (h: (typeof all)[number]) => boolean) => all.filter(f).length;
console.log("RESULT_OK days", days.length, "hours", all.length);
console.log("COUNT temp", count((h) => h.temperature !== null), "hum", count((h) => h.humidity !== null), "rain", count((h) => h.precipitation !== null), "cat", count((h) => h.category !== null));
console.log("RAIN_MAX", Math.max(...all.map((h) => h.precipitation ?? 0)), "RAIN_SUM_DAYS", days.map((d) => d.precipitationSum).join("/"));
for (const d of days) console.log("DAY", d.date, "max", d.temperatureMax, "min", d.temperatureMin, "cat", d.category, "hours", d.hours.length);
console.log("MISSING_T", all.filter((h) => h.temperature === null).map((h) => h.time).join(" "));
console.log("MISSING_C", all.filter((h) => h.category === null).map((h) => h.time).join(" "));
