const secret = process.env.METEOFRANCE_APPLICATION_ID!.trim();
const tok = (await (await fetch("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", { method: "POST", headers: { Authorization: `Basic ${secret}` } })).json()) as { access_token: string };
const xml = await (await fetch("https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS/GetCapabilities?service=WCS&version=2.0.1", { headers: { Authorization: `Bearer ${tok.access_token}` } })).text();
const ids = [...xml.matchAll(/CoverageId>([^<]+)</g)].map((m) => m[1]);
const pr = ids.filter((i) => i.startsWith("TOTAL_PRECIPITATION__GROUND") || i.startsWith("TOTAL_SNOW_PRECIPITATION__GROUND"));
console.log("PRCOUNT", pr.length);
for (const i of pr) console.log("PR", i);
