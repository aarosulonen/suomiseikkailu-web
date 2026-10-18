"""Convert Director BMP exports to PNG with the game's CLUT colors.

Director Cast Ripper writes BMP indexes in reverse CLUT order (0 is black,
255 is white). The CLUT stores the same colors in Director order (0 is white,
255 is black), so its entries must be reversed before writing a PNG palette.
"""

from __future__ import annotations

import struct
import zlib
import re
from collections import deque
from pathlib import Path


ROOT = Path(__file__).resolve().parent.parent
PALETTE_FILE = ROOT / "recovered" / "MAIN" / "MAIN" / "chunks" / "CLUT-106.bin"
BITMAPS = ROOT / "assets" / "exported"


def chunk(kind: bytes, data: bytes) -> bytes:
    body = kind + data
    return struct.pack(">I", len(data)) + body + struct.pack(">I", zlib.crc32(body))


def sprite_pixels(rows: list[bytes], palette: bytes, checker_matte: bool = False) -> bytes:
    """Remove the edge-connected white and checkerboard matte from a sprite."""
    height, width = len(rows), len(rows[0])
    transparent = bytearray(width * height)
    pending = deque()

    def checker_black(x: int, y: int) -> bool:
        if not checker_matte or rows[y][x] != 0:
            return False
        neighbors = [(x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)]
        diagonals = [(x - 1, y - 1), (x + 1, y - 1), (x - 1, y + 1), (x + 1, y + 1)]
        white_sides = sum(0 <= a < width and 0 <= b < height and rows[b][a] == 255 for a, b in neighbors)
        black_corners = sum(0 <= a < width and 0 <= b < height and rows[b][a] == 0 for a, b in diagonals)
        return white_sides >= 2 and black_corners >= 1

    def add(x: int, y: int) -> None:
        position = y * width + x
        if (rows[y][x] == 255 or checker_black(x, y)) and not transparent[position]:
            transparent[position] = 1
            pending.append((x, y))

    for x in range(width):
        add(x, 0)
        add(x, height - 1)
    for y in range(height):
        add(0, y)
        add(width - 1, y)
    while pending:
        x, y = pending.popleft()
        if x > 0:
            add(x - 1, y)
        if x + 1 < width:
            add(x + 1, y)
        if y > 0:
            add(x, y - 1)
        if y + 1 < height:
            add(x, y + 1)

    pixels = bytearray()
    for y, row in enumerate(rows):
        pixels.append(0)  # PNG filter: none
        for x, index in enumerate(row):
            pixels.extend(palette[index * 3:index * 3 + 3])
            pixels.append(0 if transparent[y * width + x] else 255)
    return bytes(pixels)


def main():
    clut = PALETTE_FILE.read_bytes()
    if len(clut) != 256 * 6:
        raise ValueError(f"Unexpected Director palette length: {len(clut)}")
    palette = bytes(value for i in range(255, -1, -1) for value in (clut[6*i], clut[6*i+2], clut[6*i+4]))
    count = 0
    for path in BITMAPS.rglob("*.bmp"):
        bmp = path.read_bytes()
        if bmp[:2] != b"BM":
            raise ValueError(f"Not BMP: {path}")
        offset = struct.unpack_from("<I", bmp, 10)[0]
        width, height = struct.unpack_from("<ii", bmp, 18)
        bpp = struct.unpack_from("<H", bmp, 28)[0]
        compression = struct.unpack_from("<I", bmp, 30)[0]
        if not (width > 0 and height != 0 and bpp == 8 and compression == 0):
            raise ValueError(f"Unsupported BMP format: {path}")
        stride = (width + 3) & ~3
        rows = [bmp[offset + i*stride : offset + i*stride + width] for i in range(abs(height))]
        if height > 0:
            rows.reverse()
        if any(len(row) != width for row in rows):
            raise ValueError(f"Truncated BMP: {path}")
        member = int(path.stem.split("_", 1)[0])
        is_actor_sprite = path.parent.name.upper() == "ACTORS" and bool(re.fullmatch(r"(?:a[123]00[1-4]|[ap]\d+m[1-4]|capt[123]00[1-7]|capt0001m[1-4])", path.stem.split("_", 1)[-1], re.I))
        is_detective_map_sprite = path.parent.name.upper() == "MAP_OBJ_DECOMPILED" and any(1 <= member - 100 * detective <= 72 for detective in range(3))
        is_success_sprite = path.parent.name.upper() == "SUCCESS_DECOMPILED" and bool(re.fullmatch(r"(?:studiom[1-5]|police01m[1-6])", path.stem.split("_", 1)[-1], re.I))
        is_intro_sprite = path.parent.name.upper() == "INTRO" and bool(re.fullmatch(r"(?:studiom[1-5]|reporterm[1-5])", path.stem.split("_", 1)[-1], re.I))
        is_overlay_sprite = (
            (path.parent.name.upper() == "TWN_OBJ" and 51 <= member <= 152)
            or (path.parent.name.upper() == "INTFACE" and 8 <= member <= 25)
            or is_actor_sprite
            or is_detective_map_sprite
            or is_success_sprite
            or is_intro_sprite
        )
        pixels = sprite_pixels(rows, palette, checker_matte=True) if is_overlay_sprite else b"".join(b"\0" + row for row in rows)
        png = b"\x89PNG\r\n\x1a\n"
        png += chunk(b"IHDR", struct.pack(">IIBBBBB", width, abs(height), 8, 6 if is_overlay_sprite else 3, 0, 0, 0))
        if not is_overlay_sprite:
            png += chunk(b"PLTE", palette)
        png += chunk(b"IDAT", zlib.compress(pixels, 9))
        png += chunk(b"IEND", b"")
        path.with_suffix(".png").write_bytes(png)
        count += 1
    print(f"Converted {count} BMP files to palette-corrected PNG, with transparent sprites and interface icons.")


if __name__ == "__main__":
    main()
