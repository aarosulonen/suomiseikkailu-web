"""Export recovered Director cast members with Director Cast Ripper D12.

Requires the D12 release in tools/DirectorCastRipper_D12 and the decompiled
files produced by ProjectorRays in recovered/<disc file stem>/.
"""

from __future__ import annotations

import json
import subprocess
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
EXE = ROOT / "tools" / "DirectorCastRipper_D12" / "DirectorCastRipper.exe"
DEST = ROOT / "assets" / "exported"


def main():
    DEST.mkdir(parents=True, exist_ok=True)
    results = []
    for source_dir in sorted((ROOT / "recovered").iterdir()):
        if not source_dir.is_dir():
            continue
        files = list(source_dir.glob("*.cst")) + list(source_dir.glob("*.dir"))
        if len(files) != 1:
            raise SystemExit(f"{source_dir.name}: expected one decompiled Director file")
        source = files[0]
        target = DEST / source_dir.name
        target.mkdir(exist_ok=True)
        command = [
            str(EXE),
            "--cli",
            "--casts" if source.suffix.lower() == ".cst" else "--movies",
            str(source),
            "--output-folder",
            str(target),
            "--member-types",
            "all",
            "--formats",
            "bmp",
            "--include-names",
            "--dismiss-dialogs",
        ]
        print(f"EXPORT {source_dir.name}", flush=True)
        try:
            process = subprocess.run(command, capture_output=True, text=True, timeout=600)
            result = {
                "source": source.name,
                "exit_code": process.returncode,
                "stdout": process.stdout.strip(),
                "stderr": process.stderr.strip(),
            }
        except subprocess.TimeoutExpired as exc:
            result = {"source": source.name, "error": f"Timeout after {exc.timeout}s"}
        result["files"] = {}
        for exported in target.rglob("*"):
            if exported.is_file():
                key = exported.suffix.lower()
                result["files"][key] = result["files"].get(key, 0) + 1
        print(f"  {result['files']} {result.get('error', result.get('stderr', ''))}", flush=True)
        results.append(result)
        (DEST / "summary.json").write_text(
            json.dumps(results, indent=2, ensure_ascii=False) + "\n", encoding="utf-8"
        )
        if result.get("exit_code") != 0 or not result["files"].get(".csv"):
            raise SystemExit(f"Export failed for {source.name}. See assets/exported/summary.json.")


if __name__ == "__main__":
    main()
