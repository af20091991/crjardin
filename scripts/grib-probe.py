import os, re, json, urllib.request, urllib.error
secret = os.environ["MF_APP_ID"]
req = urllib.request.Request("https://portail-api.meteofrance.fr/token?grant_type=client_credentials", method="POST", headers={"Authorization": "Basic " + secret.strip()})
token = json.load(urllib.request.urlopen(req, timeout=30))["access_token"]
base = "https://public-api.meteofrance.fr/public/arome/1.0/wcs/MF-NWP-HIGHRES-AROME-0025-FRANCE-WCS"
H = {"Authorization": "Bearer " + token}
def get(url):
    try:
        return urllib.request.urlopen(urllib.request.Request(url, headers=H), timeout=120).read().decode("utf-8", "replace")
    except urllib.error.HTTPError as e:
        return "HTTP %d %s" % (e.code, e.read()[:200].decode("utf-8", "replace"))
cov = "TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND___2027-01-02T00.00.00Z"
for u in [base + "/DescribeCoverage?service=WCS&version=2.0.1&coverageid=" + cov]:
    x = get(u)
    print("DESC", u[-60:], len(x))
    t = re.sub(r"\s+", " ", x)
    i = t.find("<gml:domainSet>")
    print("DOMAIN", t[i:i+1800])
    j = t.find("<gmlrgrid:SequenceRule")
    print("RULE", t[j:j+400] if j>=0 else "none")
    k = t.find("<gml:rangeSet")
    print("RANGE", t[k:k+300])
