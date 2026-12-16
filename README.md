# Suomi-seikkailu for the web

[![CI](https://github.com/aarosulonen/suomiseikkailu-web/actions/workflows/ci.yml/badge.svg)](https://github.com/aarosulonen/suomiseikkailu-web/actions/workflows/ci.yml)

A browser reconstruction of a Finnish detective game originally built in Macromedia Director 6. Coordinate three detectives, interview witnesses and decide how to spend a limited travel budget as you pursue the Professor across Finland.

[Run locally](#run-locally) · [Run the tests](#run-the-tests) · [Gameplay](GAMEPLAY.md) · [Reverse engineering](REVERSE_ENGINEERING.md)

## From a CD-ROM to the browser

Director stored the game across movies, cast libraries and scripts. Reconstructing it involved two distinct tasks. Python tools recover the data and media from the player's disc. JavaScript implements the game loop using behaviour inferred from 66 decompiled Lingo scripts.

```mermaid
flowchart TD
    ISO[Local disc image] -->|Python ISO 9660 reader| Archives[Director movies and casts]
    Archives -->|ProjectorRays| Resources[Recovered resources]
    Resources -->|Director Cast Ripper| Export[Cast metadata, fields and media]
    Export -->|Palette and transparency conversion| Media[PNG images and WAV audio]
    Export -->|Catalog and data compiler| Data[Game data JSON]
    Media --> Server[Local Express server]
    Data --> Server
    Server --> Browser[Browser game]
```

The reference build contains **41 towns, 227 routes, 147 conversations and 12 starting scenarios**. The browser handles simulation, rendering, audio, saved games and chase replays. The interface and dialogue are in Finnish.

### Engineering highlights

- **Recovering artwork.** The bitmap exporter reverses the game's palette indices. The [image converter](tools/recolor_bitmaps.py) restores the colours and removes edge-connected backgrounds from selected sprites. [Media recovery notes](REVERSE_ENGINEERING.md#3-export-and-catalogue-media)
- **Determining whether a detective can travel.** A ticket may sit several conversation pages away. The [dialogue rules](web/dialog-rules.mjs) follow links, track the balance at each step and check whether an available route leaves the current town. A detective with no money can still find a free ride.
- **Replaying a chase.** The [travel simulation](web/travel.mjs) records route starts and arrivals. The [replay model](web/replay.mjs) reconstructs positions from those events, including trips interrupted by the end of a round. A separate [canvas renderer](web/replay-view.mjs) draws the trails.

## Project status

The game is a playable prototype. Animation timing, special clues and the presentation of police faxes remain under review. [Screenshots of the original game](https://videonauhanaikaa.blogspot.com/2020/02/suomi-seikkailu.html) provide a visual reference for town scenes and dialogue layouts.

## Run locally

Playing requires your own copy of the game disc. Setup generates the images, audio, dialogue, routes and scenarios locally. You can [run the tests](#run-the-tests) without the disc.

On Windows, install Node.js 26 LTS and Python 3.9 or later. Make sure PowerShell can find `python`. The extraction scripts use the Python standard library.

Place these files relative to the repository root.

| Requirement | Local path |
| --- | --- |
| ISO image made from your own legally acquired game disc | `SUOMI.iso` |
| [ProjectorRays 0.2.0 for Windows](https://github.com/ProjectorRays/ProjectorRays/releases) | `projectorrays-0.2.0.exe` |
| [Director Cast Ripper D12](https://github.com/n0samu/DirectorCastRipper/releases) | `tools/DirectorCastRipper_D12/DirectorCastRipper.exe` |

Run the following commands from the repository root in PowerShell.

```powershell
npm ci
npm run setup
npm start
```

Open <http://127.0.0.1:8765/>. Press **Ctrl+C** to stop the server. For subsequent sessions, run `npm start`.

[Setup](tools/setup.py) extracts the Director archives, decompiles the movies and cast libraries, exports the media, restores bitmap colours and generates `asset-catalog.json` and `web/game-data.json`. Git ignores these outputs, the ISO, external tools and intermediate files. If Python is available only through the Windows launcher, use `py -3 -B tools/setup.py` in place of `npm run setup`.

If media export fails, check `assets/exported/summary.json` for the failing library. Once the issue is resolved, run setup again.

## Run the tests

With Node.js 26 installed, you can run the test suite on a fresh clone. The tests use synthetic towns, routes and conversations and import the same modules as the browser. The HTTP tests run a temporary server and check module delivery, audio byte ranges and access to files outside the public directories.

```powershell
npm ci
npm test
```

[GitHub Actions](.github/workflows/ci.yml) runs the suite on Windows and Linux for pull requests and pushes to `main`. It also checks JavaScript and Python syntax. The full disc extraction runs locally and requires the original media and Windows tools.

## Inspect the original game logic

The browser runs JavaScript. To study the decompiled Lingo, complete the media export from your own ISO, then run the following command.

```powershell
python .\tools\collect_lingo.py
```

This optional step collects scripts in `lingo/` and writes a local index to `lingo/manifest.json`. The [gameplay notes](GAMEPLAY.md#recovered-scripts) identify the files that implement each mechanic.

## Rebuild the game data

If the media is already available in `assets/exported/`, you can rebuild both JSON files without repeating the disc extraction. Run these commands in order.

```powershell
python .\tools\build_catalog.py
python .\tools\build_web_data.py
```

The first command replaces the local cast catalog. The second uses that catalog to rebuild the browser data.
