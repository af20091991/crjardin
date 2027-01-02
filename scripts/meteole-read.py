import glob
import os

import meteole

root = os.path.dirname(meteole.__file__)
print("files:", sorted(os.path.relpath(p, root) for p in glob.glob(os.path.join(root, "**", "*.py"), recursive=True)))
for name in sorted(glob.glob(os.path.join(root, "**", "*.py"), recursive=True)):
    with open(name, encoding="utf-8", errors="replace") as fh:
        lines = fh.read().splitlines()
    for i, line in enumerate(lines):
        if "def _get_coverage" in line or "def get_coverage(" in line:
            print("=====", os.path.relpath(name, root), "line", i + 1)
            print("\n".join(lines[i : i + 45]))
