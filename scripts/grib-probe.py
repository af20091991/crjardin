import os, re, json, time, urllib.request, urllib.error
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", method="POST", headers={"Authorization": "Basic " + secret.strip()})
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
H = {"Authorization": "Bearer " + token}
time.sleep(150)
def get(url):
    try:
        r = urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=120)
        b = r.read()
        return "OK %d %s" % (len(b), b[:4])
    except urllib.error.HTTPError as e:
        return "HTTP %d %s" % (e.code, e.read()[:160])
run = "2027-01-02T00.00.00Z"
for var in ["TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND", "RELATIVE_HUMIDITY__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND", "TOTAL_PRECIPITATION__GROUND_OR_WATER_SURFACE", "TOTAL_CLOUD_COVER__GROUND_OR_WATER_SURFACE"]:
    cov = var + "___" + run
    print("VAR", var[:20], get(base + "?service=WCS&version=2.0.1&coverageid=" + cov + "&format=application/wmo-grib&subset=height(2)&subset=time(86400)&subset=lat(43.6,43.625)&subset=long(3.85,3.875)"))
print("CAP", get(base + "/GetCapabilities?service=WCS&version=2.0.1")[:40])
