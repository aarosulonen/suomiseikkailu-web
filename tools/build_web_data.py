"""Build compact browser data from the recovered Director cast members."""

from __future__ import annotations

import json
import re
import struct
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CATALOG = json.loads((ROOT / "asset-catalog.json").read_text(encoding="utf-8"))


def field(library: str, name: str) -> str:
    member = next(
        x for x in CATALOG if x["library"] == library and x["name"].lower() == name.lower()
    )
    return (ROOT / member["files"][0]).read_text(encoding="utf-8-sig")


def numbers(value: str) -> list[int]:
    return [int(match) for match in re.findall(r"-?\d+", value)]


towns = []
for line in field("MAIN", "scr_twn").splitlines():
    cells = [cell.strip() for cell in line.split(",")]
    if len(cells) < 12:
        continue
    actors = []
    for i in range(int(cells[11])):
        start = 12 + i * 4
        actors.append(
            {
                "sprite": int(cells[start]),
                "x": int(cells[start + 1]),
                "y": int(cells[start + 2]),
                "dialog": int(cells[start + 3]),
            }
        )
    towns.append(
        {
            "id": int(cells[0]),
            "name": cells[1],
            "x": int(cells[2]),
            "y": int(cells[3]) + int(cells[4]) * 10,
            "scene": int(cells[0]),
            "sceneMember": int(cells[0]),
            "actors": actors,
        }
    )

routes = []
for line in field("MAIN", "scr_mov").splitlines():
    cells = numbers(line)
    if len(cells) < 9:
        continue
    routes.append(
        {
            "id": cells[0],
            "from": cells[1],
            "to": cells[2],
            "mode": cells[3],
            "speed": cells[4],
            "points": [cells[i : i + 2] for i in range(5, len(cells) - 1, 2)],
        }
    )

possible = []
for line in field("MAIN", "scr_possible_all").splitlines():
    possible.append(numbers(line))

dialogs = {}
for member in CATALOG:
    if member["library"] != "DLG_OBJ" or member["type"] != "field" or not member["files"]:
        continue
    lines = (ROOT / member["files"][0]).read_text(encoding="utf-8-sig").splitlines()
    pages = []
    for start in range(0, len(lines), 18):
        block = lines[start : start + 18]
        if len(block) < 2 or not block[0].strip():
            continue
        replies = []
        for index in range(5):
            offset = 2 + index * 3
            if offset + 2 >= len(block) or not block[offset + 1].strip():
                continue
            replies.append(
                {
                    "condition": block[offset].strip(),
                    "text": block[offset + 1].strip(),
                    "effect": block[offset + 2].strip(),
                }
            )
        pages.append(
            {
                "text": block[0].strip(),
                "sound": block[1].split(",", 1)[0].strip(),
                "actor": block[1].split(",", 1)[1].strip() if "," in block[1] else "",
                "replies": replies,
            }
        )
    if pages:
        dialogs[str(member["number"])] = pages

# The Turku seller's Helsinki ticket repeats the preceding Vaasa ticket's
# payment and route in the recovered data. Keep the spoken destination and fare.
helsinki_ticket = dialogs["135"][2]["replies"][0]
assert "Helsinkiin" in dialogs["135"][2]["text"]
helsinki_ticket["effect"] = "money,-55,movement,171,link,#movement"

assets = {}
actor_frames = {}
town_frames = {}
map_frames = {}
success_frames = {}
intro_frames = {}
for member in CATALOG:
    if not member["files"]:
        continue
    path = next((p for p in member["files"] if p.lower().endswith((".png", ".wav"))), None)
    if path:
        assets[f'{member["library"].lower()}:{member["name"].lower()}'] = "../" + path.replace("\\", "/")
        assets[f'{member["library"].lower()}:#{member["number"]}'] = "../" + path.replace("\\", "/")
        if member["library"] in ("ACTORS", "TWN_OBJ", "MAP_OBJ", "SUCCESS", "INTRO") and path.lower().endswith(".png"):
            point = numbers(member["registrationPoint"])
            png = (ROOT / path).read_bytes()
            width, height = struct.unpack_from(">II", png, 16)
            frame = [point[0], point[1], width, height]
            if member["library"] == "ACTORS":
                actor_frames[member["name"].lower()] = frame
            else:
                if member["library"] == "TWN_OBJ":
                    town_frames[member["number"]] = frame
                elif member["library"] == "MAP_OBJ":
                    map_frames[member["number"]] = frame
                elif member["library"] == "SUCCESS":
                    success_frames[member["number"]] = frame
                else:
                    intro_frames[member["number"]] = frame

scenarios = []
for crime in range(1, 13):
    lines = field("MAIN", f"settings_{crime}").splitlines()
    scenarios.append(
        {
            "id": crime,
            "detectives": numbers(lines[7])[:3],
            "criminal": numbers(lines[7])[5],
            "time": int(lines[14]),
            "townData": [numbers(line) for line in lines[15:56]],
        }
    )

data = {
    "towns": towns,
    "routes": routes,
    "possible": possible,
    "dialogs": dialogs,
    "assets": assets,
    "actorFrames": actor_frames,
    "townFrames": town_frames,
    "mapFrames": map_frames,
    "successFrames": success_frames,
    "introFrames": intro_frames,
    "scenarios": scenarios,
}
output = ROOT / "web" / "game-data.json"
output.parent.mkdir(exist_ok=True)
output.write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(
    f"{output.relative_to(ROOT)}: {len(towns)} towns, {len(routes)} routes, "
    f"{len(dialogs)} dialogues, {len(assets)} asset keys, {len(scenarios)} scenarios"
)
