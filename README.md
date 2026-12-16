# Suomi-seikkailu for the web

A playable browser prototype of *Suomi-seikkailu*, a Finnish detective game originally built with Macromedia Director 6. Players coordinate three detectives across 41 towns, interview witnesses and manage travel budgets to catch the Professor.

The project reconstructs the game in JavaScript using evidence from 66 decompiled Lingo scripts. Python tools convert Director resources into browser assets and structured game data. A local Express server delivers the game, and the browser handles gameplay, audio, saves and chase replays.

[Gameplay and controls](GAMEPLAY.md) · [Reverse engineering and data formats](REVERSE_ENGINEERING.md)

## Project status

The prototype supports 12 starting scenarios, 227 travel routes and 147 conversations. The interface, dialogue and voice recordings are in Finnish. The opening and closing news broadcasts and town animations use media extracted from the original disc.

Work in progress includes animation timing, special clues and the presentation of police faxes. The reconstruction uses [screenshots of the original game](https://videonauhanaikaa.blogspot.com/2020/02/suomi-seikkailu.html) as a visual reference for town scenes and dialogue layouts.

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

The test suite runs independently of the original disc and exported media. It covers ticket purchases, travel eligibility, replay timing, saved games and HTTP delivery, including partial audio requests.

```powershell
npm ci
npm test
```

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
