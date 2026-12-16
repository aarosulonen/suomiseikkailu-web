# Suomi-seikkailu for the web

A playable browser prototype of *Suomi-seikkailu*, a Finnish detective game originally built with Macromedia Director 6. Players coordinate three detectives across 41 towns, interview witnesses and manage travel budgets to catch the Professor.

The project reconstructs the game in JavaScript using evidence from 66 decompiled Lingo scripts. Python tools convert Director resources into browser assets and structured game data. A local Express server delivers the game, and the browser handles gameplay, audio, saves and chase replays.

[Gameplay and controls](GAMEPLAY.md) · [Reverse engineering and data formats](REVERSE_ENGINEERING.md)

## Project status

The prototype supports 12 starting scenarios, 227 travel routes and 147 conversations. The interface, dialogue and voice recordings are in Finnish. The opening and closing news broadcasts and town animations use media extracted from the original disc.

Work in progress includes animation timing, special clues and the presentation of police faxes. The reconstruction uses [screenshots of the original game](https://videonauhanaikaa.blogspot.com/2020/02/suomi-seikkailu.html) as a visual reference for town scenes and dialogue layouts.

## Run locally

Use Node.js 26 LTS and run the following commands from the repository root. **Playing requires the original images and audio.** On a fresh clone, complete the [media setup](#prepare-the-game-media) first. If you already have `assets/exported/`, you can start here.

```powershell
npm ci
npm start
```

Open <http://127.0.0.1:8765/>. The server listens on the local loopback interface. Press **Ctrl+C** to stop it. For subsequent sessions, run `npm start`.

## Run the tests

The test suite runs independently of the original disc and exported media. It covers ticket purchases, travel eligibility, replay timing, saved games and HTTP delivery, including partial audio requests.

```powershell
npm ci
npm test
```

## Prepare the game media

The extraction workflow targets Windows and PowerShell. Install Python 3.9 or later. The extraction scripts use the Python standard library. If Windows cannot find `python`, use `py -3` instead.

Place the following files relative to the repository root.

| Requirement | Local path |
| --- | --- |
| ISO image made from your own legally acquired game disc | `SUOMI.iso` |
| [ProjectorRays 0.2.0 for Windows](https://github.com/ProjectorRays/ProjectorRays/releases) | `projectorrays-0.2.0.exe` |
| [Director Cast Ripper D12](https://github.com/n0samu/DirectorCastRipper/releases) | `tools/DirectorCastRipper_D12/DirectorCastRipper.exe` |

Run these commands from the repository root to extract the Director files, recover scripts and palettes, export the media and convert indexed bitmaps to PNG.

```powershell
python .\tools\extract_iso.py

Get-ChildItem .\disc -File | Where-Object { $_.Extension -in @('.CST', '.CXT', '.DIR', '.DXR') } | ForEach-Object {
    $target = Join-Path .\recovered $_.BaseName
    New-Item -ItemType Directory -Force $target | Out-Null
    & .\projectorrays-0.2.0.exe decompile $_.FullName -o $target --dump-scripts --dump-chunks
    if ($LASTEXITCODE -ne 0) { throw "ProjectorRays failed to process $($_.Name)" }
}

python .\tools\export_assets.py
python .\tools\recolor_bitmaps.py
```

Check that each export in `assets/exported/summary.json` reports `"exit_code": 0`. Verify that the palette at `recovered/MAIN/MAIN/chunks/CLUT-106.bin` and the map at `assets/exported/INTFACE/INTFACE/5_map.png` exist. Then [start the server](#run-locally).

Git excludes the ISO, downloaded tools, intermediate files in `disc/` and `recovered/`, exported media in `assets/` and recovered scripts in `lingo/`.

## Inspect the original game logic

The browser runs JavaScript. To study the decompiled Lingo, complete the media export from your own ISO, then run the following command.

```powershell
python .\tools\collect_lingo.py
```

This optional step collects scripts in `lingo/` and writes a local index to `lingo/manifest.json`. The [gameplay notes](GAMEPLAY.md#recovered-scripts) identify the files that implement each mechanic.

## Rebuild the game data

The repository includes the [cast catalog](asset-catalog.json) and [browser data](web/game-data.json). If you change the extraction or data conversion process, regenerate them in this order after exporting the media.

```powershell
python .\tools\build_catalog.py
python .\tools\build_web_data.py
```

The final command overwrites `web/game-data.json`. Review the generated changes before committing.
