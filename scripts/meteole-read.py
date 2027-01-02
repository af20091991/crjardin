import os

import meteole

path = os.path.join(os.path.dirname(meteole.__file__), "forecast.py")
lines = open(path, encoding="utf-8", errors="replace").read().splitlines()
start = next(i for i, l in enumerate(lines) if "subset = [" in l and "f\"time(" in lines[i + 3])
print("\n".join(lines[start : start + 60]))
