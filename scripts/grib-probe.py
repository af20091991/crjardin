
import base64

print("BASE64 :", base64.b64encode(data).decode())
import io

df = arome.get_coverage(
    indicator="TEMPERATURE__SPECIFIC_HEIGHT_LEVEL_ABOVE_GROUND",
    lat=(43.6, 43.625),
    lon=(3.85, 3.875),
    forecast_horizons=[dt.timedelta(days=1)],
)
print("REFERENCE :", df[["latitude", "longitude", "t_2m"]].to_csv(index=False).replace("\n", " | "))
