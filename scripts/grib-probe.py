import os, re, json, urllib.request, urllib.error, urllib.parse
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", method="POST", headers={"Authorization": "Basic " + secret.strip()})
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
xml = urllib.request.urlopen(urllib.request.Request(base + "/GetCapabilities?service=WCS&version=2.0.1", headers={"Authorization": "Bearer " + token}), timeout=120).read().decode()
ids = re.findall(r"CoverageId>([^<]+)<", xml)
temp = [i for i in ids if i.startswith("TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___")]
runs = sorted({i.split("___")[-1] for i in temp})
for r in runs[-4:]:
    print("RUN", r, sum(1 for i in temp if i.endswith("___" + r)))
for run in runs[-4:]:
  cov = "TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___" + run
  print("=== RUN", run)
  for hours in [1, 24, 36, 42, 48, 54, 60, 72, 96, 120]:
      q = [("service", "WCS"), ("version", "2.0.1"), ("coverageid", cov), ("format", "application/wmo-grib"),
           ("subset", "height(2)"), ("subset", f"time({hours*3600})"), ("subset", "lat(43.6,43.625)"), ("subset", "long(3.85,3.875)")]
      url = base + "?" + "&".join(f"{k}={v}" for k, v in q)
      if hours == 24: print("URLFULL", url.replace("&", " AMP "))
      try:
          r = urllib.request.urlopen(urllib.request.Request(url, headers={"Authorization": "Bearer " + token}), timeout=120)
          body = r.read()
          hdr = {k: v for k, v in r.headers.items() if "limit" in k.lower() or "quota" in k.lower() or "remain" in k.lower()}
          print("H", hours, "OK", len(body), hdr)
      except urllib.error.HTTPError as e:
          print("H", hours, "HTTP", e.code, e.read()[:600])
