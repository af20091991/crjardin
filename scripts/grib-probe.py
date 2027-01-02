import datetime as dt
import os
import struct

import requests
from meteole import AromeForecast

captured = {}
orig = requests.Session.send


def spy(self, request, **kwargs):
    response = orig(self, request, **kwargs)
    if "GetCoverage" in request.url:
        captured["bytes"] = response.content
    return response


requests.Session.send = spy
arome = AromeForecast(application_id=os.environ["MF_APP_ID"], precision=0.025, territory="FRANCE")
arome.get_coverage(
    indicator="TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
    lat=(43.6, 43.625),
    lon=(3.85, 3.875),
    forecast_horizons=[dt.timedelta(days=1)],
)
data = captured["bytes"]
print("taille GRIB :", len(data), "octets")
pos = 0
while pos < len(data):
    if data[pos:pos + 4] != b"GRIB":
        pos += 1
        continue
    total = struct.unpack(">Q", data[pos + 8:pos + 16])[0]
    sec = pos + 16
    while sec < pos + total - 4:
        length = struct.unpack(">I", data[sec:sec + 4])[0]
        num = data[sec + 4]
        if num == 3:
            print("section 3 : modele de grille =", struct.unpack(">H", data[sec + 12:sec + 14])[0], "; points =", struct.unpack(">I", data[sec + 6:sec + 10])[0])
        if num == 4:
            print("section 4 : produit =", struct.unpack(">H", data[sec + 7:sec + 9])[0])
        if num == 5:
            print("section 5 : codage des donnees =", struct.unpack(">H", data[sec + 9:sec + 11])[0])
        sec += length
    pos += total
    break
