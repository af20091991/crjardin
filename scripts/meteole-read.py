import glob
import zipfile

z = zipfile.ZipFile(glob.glob("pkg/*.whl")[0])
for name in z.namelist():
    if not name.endswith(".py"):
        continue
    src = z.read(name).decode("utf-8", "replace")
    if "GetCoverage" in src or "subset" in src or "coverageid" in src.lower():
        print("=====", name)
        print(src[:9000])
