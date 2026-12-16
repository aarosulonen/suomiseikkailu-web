"""Prepare local browser data from the Windows game disc."""

import json
import subprocess
import sys
from pathlib import Path

import export_assets
import extract_iso
import recolor_bitmaps


ROOT = Path(__file__).resolve().parents[1]
PROJECTOR = ROOT / "projectorrays-0.2.0.exe"


def main():
    required = [extract_iso.ISO, PROJECTOR, export_assets.EXE]
    missing = [str(path.relative_to(ROOT)) for path in required if not path.is_file()]
    if missing:
        raise SystemExit("Missing setup files: " + ", ".join(missing) + ". See README.md.")

    extract_iso.main()
    manifest = json.loads((ROOT / "disc/manifest.json").read_text(encoding="utf-8"))
    if not any(item["name"].upper() == "MAIN.DXR" for item in manifest):
        raise SystemExit("Could not find MAIN.DXR. Check that SUOMI.iso is the Windows game disc.")
    for item in manifest:
        source = ROOT / "disc" / item["name"]
        target = ROOT / "recovered" / source.stem
        target.mkdir(parents=True, exist_ok=True)
        print(f"Decompiling {source.name}", flush=True)
        subprocess.run(
            [PROJECTOR, "decompile", source, "-o", target, "--dump-scripts", "--dump-chunks"],
            check=True,
        )

    export_assets.main()
    recolor_bitmaps.main()
    for script in ("build_catalog.py", "build_web_data.py"):
        subprocess.run([sys.executable, ROOT / "tools" / script], check=True)
    print("Setup complete. Run npm start to play.")


if __name__ == "__main__":
    main()
