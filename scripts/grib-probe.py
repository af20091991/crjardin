import os, re, collections, json, urllib.request
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request(
    "https://portail-api.meteofrance.fr/token?grant_type=client_credentials",
    method="POST",
    headers={"Authorization": "Basic " + secret.strip()},
)
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
url = base + "?service=WCS&version=2.0.1&request=GetCapabilities"
xml = urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + token}), timeout=120).read().decode()
ids = re.findall(r"CoverageId>([^<]+)<", xml)
print("COVERAGES", len(ids))
fam = collections.Counter(i.split("___")[0] for i in ids)
for name, n in sorted(fam.items()):
    print("FAMILY", n, name)
print("RUNS", sorted({i.split("___")[-1] for i in ids})[-2:])
print("SAMPLE", [i for i in ids if "HUMIDITY" in i or "CLOUD" in i or "PRECIP" in i][:12])
