import os, re, collections, urllib.request, urllib.parse, json, base64
secret = os.environ["METEOFRANCE_APPLICATION_ID"]
req = urllib.request.Request(
    "https://portail-api.meteofrance.fr/token?grant_type=client_credentials",
    method="POST",
    headers={"Authorization": "Basic " + secret.strip()},
)
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
url = base + "?service=WCS&version=2.0.1&request=GetCapabilities"
xml = urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + token}), timeout=120).read().decode()
ids = re.findall(r"<wcs:CoverageId>([^<]+)</wcs:CoverageId>", xml) or re.findall(r"CoverageId>([^<]+)<", xml)
families = collections.Counter(i.split("___")[0] for i in ids)
print("COVERAGES", len(ids))
for name, n in sorted(families.items()):
    print("FAMILY", n, name)
runs = sorted({i.split("___")[-1] for i in ids})
print("RUNS", runs[-3:])
