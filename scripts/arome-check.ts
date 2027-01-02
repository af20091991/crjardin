const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
const tok = (await (await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", { method: "POST", headers: { Authorization: `Basic ${secret}` } })).json()) as { access_token: string };
const xml = await (await fetch("https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS/GetCapabilities?service=WCS&version=2.0.1", { headers: { Authorization: `Bearer ${tok.access_token}` } })).text();
const ids = [...xml.matchAll(/CoverageId>([^<]+)</g)].map((m) => m[1]);
const runs = [...new Set(ids.map((i) => i.split("___").pop()!))].sort();
const last = runs[runs.length - 1];
for (const fam of ["TOTAL_PRECIPITATION__", "TOTAL_SNOW"]) {
  const list = ids.filter((i) => i.startsWith(fam) && i.endsWith(last));
  console.log("FAM", fam, "count_last_run", list.length);
  for (const i of list.slice(0, 8)) console.log("ID", i);
}
