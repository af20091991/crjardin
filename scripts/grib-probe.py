import os, re, collections, json, urllib.request, urllib.error
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request(
    "https://portail-api.meteofrance.fr/token?grant_type=client_credentials",
    method="POST",
    headers={"Authorization": "Basic " + secret.strip()},
)
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
xml = None
for suffix in ["?service=WCS&version=2.0.1", "/GetCapabilities?service=WCS&version=2.0.1", "?service=WCS&version=2.0.1&request=GetCapabilities"]:
    try:
        xml = urllib.request.urlopen(urllib.request.Request(base + suffix, headers={"Authorization": "Bearer " + token}), timeout=120).read().decode()
        print("OK", suffix)
        break
    except urllib.error.HTTPError as e:
        print("HTTP", e.code, suffix)
if xml is None:
    raise SystemExit(1)
ids = re.findall(r"CoverageId>([^<]+)<", xml)
print("COVERAGES", len(ids))
fam = collections.Counter(i.split("___")[0] for i in ids)
for name, n in sorted(fam.items()):
    print("FAMILY", n, name)
print("RUNS", sorted({i.split("___")[-1] for i in ids})[-2:])
