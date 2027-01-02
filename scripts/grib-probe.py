import os, re, json, urllib.request, urllib.error
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", method="POST", headers={"Authorization": "Basic " + secret.strip()})
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
H = {"Authorization": "Bearer " + token}
def get(url):
    try:
        b = urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=120).read()
        return "OK %d %s" % (len(b), b[:4])
    except urllib.error.HTTPError as e:
        return "HTTP %d %s" % (e.code, e.read()[:90])
cov = "TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___2027-01-02T00.00.00Z"
d = re.sub(r"\s+", " ", get.__globals__["urllib"].request.urlopen(urllib.request.Request(base + "/DescribeCoverage?service=WCS&version=2.0.1&coverageid=" + cov, headers=H), timeout=120).read().decode())
i = d.find('axisLabels="lat long height time"')
print("TIMEAXIS", d[i:i+120] if i>=0 else "none")
for m in re.finditer(r'offsetVector srsDimension="4" axisLabels="[^"]*time"[^>]*>([^<]*)<', d):
    print("VEC", m.group(1))
body = "service=WCS&version=2.0.1&coverageid=" + cov + "&format=application/wmo-grib"
variants = {
  "A_current": "&subset=height(2)&subset=time(86400)&subset=lat(43.6,43.625)&subset=long(3.85,3.875)",
  "B_noheight": "&subset=time(86400)&subset=lat(43.6,43.625)&subset=long(3.85,3.875)",
  "C_time3600": "&subset=height(2)&subset=time(3600)&subset=lat(43.6,43.625)&subset=long(3.85,3.875)",
  "D_iso": "&subset=height(2)&subset=time(\"2027-01-03T00:00:00Z\")&subset=lat(43.6,43.625)&subset=long(3.85,3.875)",
  "E_single": "&subset=height(2)&subset=time(86400)&subset=lat(43.6)&subset=long(3.85)",
  "F_order": "&subset=long(3.85,3.875)&subset=lat(43.6,43.625)&subset=height(2)&subset=time(86400)",
}
import base64, hashlib
FIX = "R1JJQv//AAIAAAAAAAAAuwAAABUBAFUAAA8AAQfrAQIJAAAAAQAAAEgDAAAAAAQAAAAABv///////////////////wAAAAIAAAACAAAAAP////8CmaooADq/EDACmUiAADsguAAAYagAAGGoAAAAACIEAAAAAAAAAv/MAAAAAQAAABhnAAAAAAL///////8AAAAVBQAAAAQAAEOLpDCAEAAAEAAAAAAGBv8AAAANBwSAVQAAAIdANzc3Nw=="
def raw(hours):
    u = base + "/GetCoverage?" + body + "&subset=height(2)&subset=time(%d)&subset=lat(43.6,43.625)&subset=long(3.85,3.875)" % (hours * 3600)
    try:
        return urllib.request.urlopen(urllib.request.Request(u, headers=H), timeout=120).read()
    except urllib.error.HTTPError as e:
        return ("HTTP %d" % e.code).encode()
g = raw(24)
print("SAME_AS_FIXTURE", g == base64.b64decode(FIX), len(g), hashlib.sha256(g).hexdigest()[:12])
for hh in [1, 2, 24, 51, 52, 53]:
    b = raw(hh)
    print("HOUR", hh, len(b), b[:4])
