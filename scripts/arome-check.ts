import { fetchAromeForecast } from "../src/lib/meteo-arome.server";

const t0 = Date.now();
const result = await fetchAromeForecast(43.6108, 3.8767);
console.log("DURATION_S", Math.round((Date.now() - t0) / 1000));
if (!result.ok) {
  console.log("RESULT_FAIL", result.reason);
  process.exit(1);
}
const days = Object.values(result.forecast.days);
const all = days.flatMap((d) => d.hours);
console.log("RESULT_OK days", days.length, "hours", all.length);
console.log("COUNT temp", all.filter((h) => h.temperature !== null).length, "hum", all.filter((h) => h.humidity !== null).length, "rain", all.filter((h) => h.precipitation !== null).length, "cat", all.filter((h) => h.category !== null).length);
console.log("MISSING_T", all.filter((h) => h.temperature === null).map((h) => h.time).join(" "));
console.log("RAIN_VALUES", [...new Set(all.map((h) => h.precipitation))].join(","));
for (const d of days) console.log("DAY", d.date, "max", d.temperatureMax, "min", d.temperatureMin, "cat", d.category, "rain", d.precipitationSum, "hours", d.hours.length);
