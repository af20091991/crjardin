import { fetchAromeForecast } from "../src/lib/meteo-arome.server";

const result = await fetchAromeForecast(43.6108, 3.8767);
if (!result.ok) {
  console.log("RESULT_FAIL", result.reason);
  process.exit(1);
}
const days = Object.values(result.forecast.days);
console.log("RESULT_OK days", days.length, "hours", days.reduce((n, d) => n + d.hours.length, 0));
for (const d of days) {
  console.log("DAY", d.date, "max", d.temperatureMax, "min", d.temperatureMin, "rain", d.precipitationSum, "cat", d.category, "hours", d.hours.length);
}
for (const h of days[0].hours.slice(0, 4)) {
  console.log("HOUR", h.time, "T", h.temperature, "RH", h.humidity, "P", h.precipitation, "cat", h.category);
}
