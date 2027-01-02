import base64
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
df = arome.get_coverage(
    indicator="TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
    lat=(43.6, 43.625),
    lon=(3.85, 3.875),
    forecast_horizons=[dt.timedelta(days=1)],
)
data = captured["bytes"]
print("taille GRIB :", len(data), "octets")
print("BASE64 :", base64.b64encode(data).decode())
print("REFERENCE :", df[["latitude", "longitude", "t_2m"]].to_csv(index=False).replace("\n", " | "))
