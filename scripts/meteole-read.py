import glob

for name in sorted(glob.glob("pkg/meteole/**/*.py", recursive=True)):
    with open(name, encoding="utf-8", errors="replace") as fh:
        src = fh.read()
    if "GetCoverage" in src or "subset" in src or "coverageid" in src.lower():
        print("=====", name)
        print(src[:9000])
