import glob
import os

import meteole

root = os.path.dirname(meteole.__file__)
for name in sorted(glob.glob(os.path.join(root, "**", "*.py"), recursive=True)):
    with open(name, encoding="utf-8", errors="replace") as fh:
        lines = fh.read().splitlines()
    for i, line in enumerate(lines):
        if "subset" in line or "GetCoverage" in line or "_model_base_path =" in line or "BASE_ENTRY_POINT =" in line or "_entry_point =" in line:
            print("=====", os.path.relpath(name, root), "line", i + 1)
            print("\n".join(lines[max(0, i - 3) : i + 12]))
