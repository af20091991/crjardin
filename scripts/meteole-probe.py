import datetime as dt
import os

import requests
from meteole import AromeForecast

orig_send = requests.Session.send


def spy(self, request, **kwargs):
    print("URL envoyée :", request.url[:500])
    response = orig_send(self, request, **kwargs)
    print("Réponse :", response.status_code, response.headers.get("content-type"))
    return response


requests.Session.send = spy

arome = AromeForecast(application_id=os.environ["MF_APP_ID"], precision=0.025, territory="FRANCE")
print("Client :", type(arome._client).__name__)
try:
    df = arome.get_coverage(
        indicator="TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
        lat=(43.6, 43.62),
        lon=(3.86, 3.88),
        forecast_horizons=[dt.timedelta(days=1)],
    )
    print("OK lignes :", len(df))
    print(df.head(3).to_string())
except Exception as exc:
    print("EXC", type(exc).__name__, str(exc)[:400])
