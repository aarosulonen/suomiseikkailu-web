# Reverse engineering Suomi-seikkailu

The browser prototype reconstructs gameplay from a Windows release of *Suomi-seikkailu*. The investigation combines decompiled Lingo, Director resource metadata, screenshots and player recollections. The [setup guide](README.md#prepare-the-game-media) lists the tools and commands needed to reproduce the extraction.

## 1. Read the disc image

[extract_iso.py](tools/extract_iso.py) reads the ISO 9660 directory in `SUOMI.iso` without mounting the image. It extracts the Windows release’s `.CST`, `.CXT`, `.DIR` and `.DXR` files from the disc root into `disc/`. The manifest at `disc/manifest.json` records file sizes and SHA-256 hashes.

The extractor assumes the directory layout of this disc and reads only the root directory. Director distributes protected movies and cast libraries as `.DXR` and `.CXT` files. Recovering readable scripts and usable media requires further processing.

## 2. Recover Director resources and Lingo

[ProjectorRays](https://github.com/ProjectorRays/ProjectorRays) 0.2.0 decompiles each Director file into a separate `recovered/<name>/` directory. The export script relies on this layout.

| Output | Purpose |
| --- | --- |
| Editable `.dir` or `.cst` file | Input to Director Cast Ripper |
| `.ls` and `.lasm` files from `--dump-scripts` | Lingo and assembly listings for analysis |
| `chunks/` from `--dump-chunks` | Raw resources, including the colour palette at `recovered/MAIN/MAIN/chunks/CLUT-106.bin` |

After media export, [collect_lingo.py](tools/collect_lingo.py) copies nonempty Lingo files into the local `lingo/` directory and indexes them in `lingo/manifest.json`. Follow the [script extraction instructions](README.md#inspect-the-original-game-logic) to generate these files from your own ISO. The reference export contains 66 scripts totalling 3,699 lines.

The local files `3_f_initialization.ls` and `4_f_settings.ls` in `lingo/MAIN/MAIN/` establish the starting state. The [gameplay notes](GAMEPLAY.md#recovered-scripts) describe the map, interaction, dialogue and event handlers.

Decompilation loses original comments, some names and the authoring structure. The scripts alone reveal only part of the Director timeline, so animation timing and scene composition require additional visual evidence.

## 3. Export and catalogue media

[export_assets.py](tools/export_assets.py) runs [Director Cast Ripper D12](https://github.com/n0samu/DirectorCastRipper) on the recovered movies and libraries. It writes each library to `assets/exported/<library>/` and records results in `assets/exported/summary.json`.

A Director cast member is a resource such as an image, sound, text field or script. Each library’s `Members.csv` identifies members by number, name and type. For images, the registration point defines the anchor used to position a sprite.

### Palette and transparency

The original bitmaps use an 8-bit indexed palette. Cast Ripper exports BMP indices in reverse order relative to the game’s colour lookup table. [recolor_bitmaps.py](tools/recolor_bitmaps.py) reverses the mapping, applies the recovered palette and writes PNG files.

For town characters, animation frames and selected interface elements, the converter makes white or patterned backgrounds connected to the image boundary transparent. This approximates Director’s drawing behaviour. Some images still need individual adjustments, and eight catalogued bitmaps yielded no usable image data.

### Reference export

[build_catalog.py](tools/build_catalog.py) matches the CSV records to PNG, WAV, TXT and Lingo files. It stores file paths, registration points and available audio durations in [asset-catalog.json](asset-catalog.json).

| Resource | Count |
| --- | ---: |
| Cast members | 2,478 |
| PNG images | 900 |
| WAV recordings | 953 |
| UTF-8 text files | 537 |

Counts may vary with the disc release and tool versions.

## 4. Compile browser data

[build_web_data.py](tools/build_web_data.py) reads the exported fields referenced by the catalog and writes [game-data.json](web/game-data.json).

| Director source | Browser data |
| --- | --- |
| `MAIN.scr_twn` | Towns, characters, positions and dialogue references |
| `MAIN.scr_mov` | Routes, travel modes, speeds and map coordinates |
| `MAIN.scr_possible_all` | Travel options |
| `MAIN.settings_1` through `MAIN.settings_12` | Starting scenarios |
| `DLG_OBJ` fields | Dialogue pages, reply conditions and effects |
| Cast metadata | Media paths, sprite dimensions and registration points |

One correction reconciles conflicting evidence in a ticket offer. In Turku, the recovered Helsinki ticket repeats the payment and route from the preceding Vaasa ticket. The compiler uses the destination and fare spoken in the Helsinki recording. Keeping the correction in the compiler preserves the exported field for comparison.

## 5. Reconstruct the browser runtime

[app.js](web/app.js) reads the compiled data, draws the map and town scenes, handles player choices and plays locally exported media. The browser runs JavaScript independently of Director and Lingo. The [local server](server.mjs) serves the browser files at the site root and the media under `/assets/exported/`.

The repository includes the browser code, extraction tools, cast catalog and compiled game data. The disc image, downloaded executables, recovered scripts, intermediate Director files and exported media stay on the developer’s machine. See [Rebuild the game data](README.md#rebuild-the-game-data) for the generation order.
