import glob
import os

import meteole

root = os.path.dirname(meteole.__file__)
for name in sorted(glob.glob(os.path.join(root, "**", "*.py"), recursive=True)):
    with open(name, encoding="utf-8", errors="replace") as fh:
        src = fh.read()
    if "GetCoverage" in src or "subset" in src or "coverageid" in src.lower():
        print("=====", os.path.relpath(name, root))
        print(src[:9000])
