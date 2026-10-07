"""Index exported Director cast members and their browser-friendly assets."""

from __future__ import annotations

import csv
import json
import re
import wave
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
ASSETS = ROOT / "assets" / "exported"
OUTPUT = ROOT / "asset-catalog.json"
NUMBER = re.compile(r"^(\d+)(?:_|\.)")
KINDS = {".png", ".wav", ".txt", ".ls"}


def main():
    catalog = []
    for csv_file in sorted(ASSETS.rglob("Members.csv")):
        library = csv_file.relative_to(ASSETS).parts[0]
        files_by_number = {}
        for asset in csv_file.parent.iterdir():
            if not asset.is_file() or asset.suffix.lower() not in KINDS:
                continue
            match = NUMBER.match(asset.name)
            if match:
                files_by_number.setdefault(int(match.group(1)), []).append(asset)
        with csv_file.open(encoding="utf-8-sig", newline="") as stream:
            for member in csv.DictReader(stream):
                try:
                    number = int(member["Number"])
                except (KeyError, ValueError):
                    continue
                paths = files_by_number.get(number, [])
                entry = {
                    "library": library,
                    "number": number,
                    "type": member.get("Type", ""),
                    "name": member.get("Name", ""),
                    "registrationPoint": member.get("Registration Point", ""),
                    "files": [path.relative_to(ROOT).as_posix() for path in sorted(paths)],
                }
                for path in paths:
                    if path.suffix.lower() == ".wav":
                        with wave.open(str(path), "rb") as audio:
                            entry["durationSeconds"] = round(audio.getnframes() / audio.getframerate(), 3)
                catalog.append(entry)
    OUTPUT.write_text(json.dumps(catalog, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(f"Indexed {len(catalog)} cast members in {OUTPUT.name}.")


if __name__ == "__main__":
    main()
