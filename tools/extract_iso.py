"""Extract the Windows Director archives from SUOMI.iso without mounting it."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
ISO = ROOT / "SUOMI.iso"
DEST = ROOT / "disc"
SECTOR = 2048
EXTENSIONS = {".CST", ".CXT", ".DIR", ".DXR"}


def records(data: bytes):
    pos = 0
    while pos < len(data):
        length = data[pos]
        if not length:
            pos = (pos // SECTOR + 1) * SECTOR
            continue
        record = data[pos : pos + length]
        pos += length
        if len(record) < 34:
            continue
        name = record[33 : 33 + record[32]].decode("ascii", "replace")
        if name in ("\0", "\1"):
            continue
        yield {
            "name": name.split(";")[0],
            "extent": int.from_bytes(record[2:6], "little"),
            "size": int.from_bytes(record[10:14], "little"),
            "directory": bool(record[25] & 2),
        }


def main():
    manifest = []
    DEST.mkdir(exist_ok=True)
    with ISO.open("rb") as src:
        src.seek(16 * SECTOR + 156)
        root = src.read(34)
        extent = int.from_bytes(root[2:6], "little")
        size = int.from_bytes(root[10:14], "little")
        src.seek(extent * SECTOR)
        for rec in records(src.read(size)):
            if rec["directory"] or Path(rec["name"]).suffix.upper() not in EXTENSIONS:
                continue
            if Path(rec["name"]).name != rec["name"] or ":" in rec["name"]:
                raise ValueError("Invalid Director filename in ISO")
            target = DEST / rec["name"]
            src.seek(rec["extent"] * SECTOR)
            remaining = rec["size"]
            digest = hashlib.sha256()
            with target.open("wb") as out:
                while remaining:
                    chunk = src.read(min(remaining, 1024 * 1024))
                    if not chunk:
                        raise EOFError(f"Truncated ISO entry: {rec['name']}")
                    out.write(chunk)
                    digest.update(chunk)
                    remaining -= len(chunk)
            rec["sha256"] = digest.hexdigest()
            manifest.append(rec)
            print(f"{rec['name']}: {rec['size']:,} bytes")
    (DEST / "manifest.json").write_text(
        json.dumps(manifest, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )


if __name__ == "__main__":
    main()
