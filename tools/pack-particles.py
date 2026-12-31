"""Packs Kenney's CC0 Particle Pack sprites into the one texture spell-fx.js uses.

    python3 tools/pack-particles.py <path to a World of ClaudeCraft public/vfx>

Tiles go row by row, in the order of TILE in src/effects/spell-fx.js. Only brightness is
kept, because the game tints every sprite. The shockwave ring is drawn here.
"""
import math
import sys
from pathlib import Path

from PIL import Image

TILES = [
    'circle_05', 'dirt_02', 'fire_01', 'flame_03',
    'flare_01', 'light_01', None, 'magic_01',
    'magic_04', 'slash_02', 'smoke_05', 'spark_04',
    'spark_06', 'star_07', 'trace_05', 'twirl_01',
]
CELL, INSET = 256, 4
SIZE = CELL - INSET * 2


def shockwave():
    """A thin bright front with a soft wake trailing behind it."""
    tile = Image.new('L', (SIZE, SIZE))
    half = SIZE / 2
    for y in range(SIZE):
        for x in range(SIZE):
            r = math.hypot(x + 0.5 - half, y + 0.5 - half) / half
            front = math.exp(-((r - 0.87) / 0.028) ** 2)
            wake = max(0.0, (r - 0.45) / 0.42) ** 2.6 * 0.34 if r < 0.87 else 0.0
            tile.putpixel((x, y), min(255, round(255 * (front + wake))))
    return tile


def sprite(path):
    image = Image.open(path).convert('RGBA')
    flat = Image.new('RGBA', image.size, (0, 0, 0, 255))
    flat.alpha_composite(image)
    return flat.convert('L').resize((SIZE, SIZE), Image.LANCZOS)


source = Path(sys.argv[1])
atlas = Image.new('L', (CELL * 4, CELL * 4))
for index, name in enumerate(TILES):
    tile = sprite(source / f'{name}.png') if name else shockwave()
    atlas.paste(tile, ((index % 4) * CELL + INSET, (index // 4) * CELL + INSET))
output = Path(__file__).parent.parent / 'public/assets/vfx/particles.webp'
atlas.save(output, quality=82, method=6)
print(output, output.stat().st_size)
