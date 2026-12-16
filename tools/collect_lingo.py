"""Keep the recovered Lingo scripts together for the JavaScript rewrite."""

from __future__ import annotations

import json
import shutil
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "assets" / "exported"
DEST = ROOT / "lingo"


def main():
    scripts = []
    for script in sorted(SOURCE.rglob("*.ls")):
        if script.stat().st_size <= 1:
            continue
        relative = script.relative_to(SOURCE)
        target = DEST / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(script, target)
        scripts.append({
            "file": relative.as_posix(),
            "lines": len(script.read_text(encoding="utf-8", errors="replace").splitlines()),
        })
    if not scripts:
        raise SystemExit("No Lingo scripts found. Export the game media from your ISO first.")
    (DEST / "manifest.json").write_text(
        json.dumps(scripts, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
    )
    print(f"Collected {len(scripts)} Lingo scripts ({sum(x['lines'] for x in scripts)} lines).")


if __name__ == "__main__":
    main()
