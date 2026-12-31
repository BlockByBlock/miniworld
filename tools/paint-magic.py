"""Paints the textures behind the ability effects and the crypt floor.

    pip install numpy pillow
    python3 tools/paint-magic.py

Everything here is drawn by this script, so the output needs no credit.

public/assets/vfx/sigils.webp  sixteen ground designs, in the order of SIGIL in
                               src/effects/spell-shapes.js
public/assets/vfx/noise.webp   seamless noise: clouds in red, distance to the
                               nearest crack in green, fine grain in blue
"""
import math
import random
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw, ImageFilter

OUTPUT = Path(__file__).parent.parent / 'public/assets/vfx'
TILE = 512
SCALE = 4
FULL = TILE * SCALE
HALF = FULL / 2


class Pen:
    """Draws in units where the circle has radius 1, supersampled."""

    def __init__(self, seed):
        self.image = Image.new('L', (FULL, FULL))
        self.draw = ImageDraw.Draw(self.image)
        self.random = random.Random(seed)

    @staticmethod
    def at(angle, radius):
        return (HALF + math.sin(angle) * radius * HALF * 0.94, HALF - math.cos(angle) * radius * HALF * 0.94)

    def path(self, points, width, value=255):
        self.draw.line(points, fill=value, width=max(1, round(width * HALF)), joint='curve')

    def polar(self, points, width, value=255, closed=False):
        points = [self.at(angle, radius) for angle, radius in points]
        self.path(points + points[:2] if closed else points, width, value)

    def fill(self, points, value=255):
        self.draw.polygon([self.at(angle, radius) for angle, radius in points], fill=value)

    def ring(self, radius, width, value=255, start=0.0, end=math.tau):
        steps = max(8, int((end - start) * 60))
        self.polar([(start + (end - start) * i / steps, radius) for i in range(steps + 1)], width, value)

    def dots(self, count, radius, size, value=255, offset=0.0):
        for i in range(count):
            x, y = self.at(offset + math.tau * i / count, radius)
            r = size * HALF
            self.draw.ellipse((x - r, y - r, x + r, y + r), fill=value)

    def ticks(self, count, inner, outer, width, value=255, offset=0.0):
        for i in range(count):
            angle = offset + math.tau * i / count
            self.polar([(angle, inner), (angle, outer)], width, value)

    def star(self, points, step, radius, width, value=255, offset=0.0):
        for first in range(math.gcd(points, step)):
            self.polar([(offset + math.tau * (first + i * step) / points, radius) for i in range(points // math.gcd(points, step) + 1)], width, value)

    def spikes(self, count, inner, outer, spread, value=255, offset=0.0):
        for i in range(count):
            angle = offset + math.tau * i / count
            self.fill([(angle - spread, inner), (angle, outer), (angle + spread, inner)], value)

    def runes(self, count, radius, size, width, value=255):
        """Invented letters: a stem with two or three strokes."""
        for i in range(count):
            angle = math.tau * i / count
            def spot(u, v):
                return (angle + u * size / radius, radius + v * size)
            self.polar([spot(0, -1), spot(0, 1)], width, value)
            for _ in range(self.random.choice((2, 2, 3))):
                side = self.random.choice((-0.62, 0.62))
                self.polar([spot(0, self.random.uniform(-1, 1)), spot(side, self.random.uniform(-1, 1))], width, value)

    def done(self, glow=0.022, strength=0.55):
        soft = self.image.filter(ImageFilter.GaussianBlur(glow * HALF)).point(lambda v: min(255, int(v * strength * 2)))
        return ImageChops.lighter(self.image, soft).resize((TILE, TILE), Image.LANCZOS)


def fire():
    pen = Pen(1)
    pen.ring(0.97, 0.022); pen.ring(0.9, 0.008); pen.ring(0.72, 0.012)
    pen.runes(18, 0.81, 0.055, 0.011)
    pen.star(6, 2, 0.71, 0.014); pen.star(3, 1, 0.4, 0.01, 200, math.pi)
    pen.ring(0.4, 0.012); pen.ring(0.35, 0.006, 190)
    for i in range(12):  # Flames licking outward from the middle ring.
        a = math.tau * i / 12
        pen.fill([(a - 0.1, 0.41), (a - 0.03, 0.49), (a + 0.05, 0.6), (a + 0.05, 0.5), (a + 0.12, 0.41)], 230)
    pen.spikes(8, 0.05, 0.3, 0.17, 235); pen.dots(6, 0.71, 0.028, 255)
    return pen.done()


def frost():
    pen = Pen(2)
    pen.ring(0.97, 0.014); pen.ring(0.92, 0.006, 200); pen.runes(24, 0.85, 0.042, 0.009, 220)
    for i in range(6):
        a = math.tau * i / 6
        pen.polar([(a, 0), (a, 0.78)], 0.02)
        for r, reach in ((0.24, 0.13), (0.4, 0.19), (0.56, 0.15), (0.68, 0.08)):
            for side in (-1, 1):
                x, y = math.sin(a) * r, math.cos(a) * r
                b = a + side * math.pi / 3
                x2, y2 = x + math.sin(b) * reach, y + math.cos(b) * reach
                pen.polar([(a, r), (math.atan2(x2, y2), math.hypot(x2, y2))], 0.013)
        pen.fill([(a - 0.05, 0.74), (a, 0.83), (a + 0.05, 0.74), (a, 0.67)])
        m = a + math.pi / 6
        pen.fill([(m - 0.07, 0.5), (m, 0.68), (m + 0.07, 0.5), (m, 0.4)], 190)
    pen.star(6, 1, 0.3, 0.011, 230); pen.star(6, 1, 0.14, 0.01, 230)
    return pen.done()


def ward():
    pen = Pen(3)
    pen.ring(0.97, 0.024); pen.ring(0.79, 0.01); pen.runes(20, 0.88, 0.055, 0.011)
    pen.star(8, 1, 0.78, 0.012); pen.star(8, 3, 0.78, 0.009, 210); pen.star(8, 1, 0.42, 0.012, 230, math.pi / 8)
    for i in range(6):
        a = math.tau * i / 6
        cx, cy = math.sin(a) * 0.2, math.cos(a) * 0.2
        corners = [(cx + math.sin(math.tau * k / 6) * 0.115, cy + math.cos(math.tau * k / 6) * 0.115) for k in range(7)]
        pen.polar([(math.atan2(x, y), math.hypot(x, y)) for x, y in corners], 0.009, 230)
    pen.dots(8, 0.78, 0.03); pen.dots(8, 0.6, 0.014, 220, math.pi / 8)
    return pen.done()


def life():
    pen = Pen(4)
    pen.ring(0.96, 0.014); pen.ring(0.9, 0.007, 200)
    for layer, (count, inner, outer, bend, value) in enumerate(((12, 0.42, 0.87, 0.2, 200), (8, 0.18, 0.6, 0.27, 235), (6, 0.03, 0.34, 0.36, 255))):
        for i in range(count):
            a = math.tau * (i + layer * 0.5) / count
            edge = [(a + side * bend * math.sin(math.pi * t) * (1 - t * 0.35), inner + (outer - inner) * t) for side in (-1, 1) for t in np.linspace(0, 1, 16)]
            pen.polar(edge[:16], 0.012, value); pen.polar(edge[16:], 0.012, value)
            pen.polar([(a, inner), (a, inner + (outer - inner) * 0.7)], 0.006, value - 60)
    pen.dots(24, 0.93, 0.01)
    return pen.done()


def blood():
    pen = Pen(5)
    for i in range(90):  # A torn ring of uneven strokes.
        a = math.tau * i / 90 + pen.random.uniform(-0.03, 0.03)
        r = pen.random.uniform(0.8, 0.9)
        pen.polar([(a, r), (a + pen.random.uniform(0.08, 0.2), r + pen.random.uniform(-0.05, 0.07))], pen.random.uniform(0.008, 0.03), pen.random.randint(150, 255))
    pen.spikes(9, 0.72, 0.4, 0.09, 235, 0.2); pen.spikes(9, 0.84, 1.0, 0.05, 255, 0.2)
    pen.ring(0.72, 0.016)
    for shift in (-0.17, 0, 0.17):  # Three claw marks.
        points = [(shift + 0.2 * (t - 0.5) * 1.2 + 0.05 * math.sin(t * 3), 0.62 * (t - 0.5)) for t in np.linspace(0, 1, 14)]
        for k in range(13):
            (x, y), (x2, y2) = points[k], points[k + 1]
            pen.polar([(math.atan2(x, y), math.hypot(x, y)), (math.atan2(x2, y2), math.hypot(x2, y2))], 0.012 + 0.04 * math.sin(math.pi * k / 13))
    return pen.done()


def pack():
    pen = Pen(6)
    pen.ring(0.97, 0.018); pen.ring(0.76, 0.01)
    for i in range(8):  # Paw prints around the rim.
        a = math.tau * i / 8
        x, y = math.sin(a) * 0.865, math.cos(a) * 0.865
        for dx, dy, size in ((0, -0.028, 0.034), (-0.042, 0.014, 0.015), (-0.016, 0.036, 0.016), (0.016, 0.036, 0.016), (0.042, 0.014, 0.015)):
            c, s = math.cos(a), math.sin(a)
            px, py = x + dx * c + dy * s, y - dx * s + dy * c
            spot = pen.at(math.atan2(px, py), math.hypot(px, py)); r = size * HALF
            pen.draw.ellipse((spot[0] - r, spot[1] - r, spot[0] + r, spot[1] + r), fill=255)
    def shape(points, value):
        both = points + [(-x, y) for x, y in reversed(points)]
        pen.draw.polygon([(HALF + x * HALF * 0.7, HALF - y * HALF * 0.7) for x, y in both], fill=value)
    # A wolf's head, face on: tall ears, a ruff in points, a long muzzle.
    shape([(0, 0.4), (0.12, 0.46), (0.2, 0.5), (0.4, 1.0), (0.5, 0.52), (0.54, 0.3), (0.78, 0.1), (0.62, 0.02), (0.76, -0.2), (0.55, -0.2),
           (0.6, -0.44), (0.4, -0.38), (0.32, -0.62), (0.2, -0.6), (0.13, -0.92), (0, -0.98)], 235)
    shape([(0.27, 0.54), (0.39, 0.82), (0.43, 0.48)], 0)
    shape([(0.12, 0.02), (0.22, 0.16), (0.42, 0.24), (0.36, 0.08), (0.22, 0.0)], 0)
    shape([(0, 0.3), (0.05, 0.05), (0.08, -0.3), (0.03, -0.3), (0, 0.0)], 0)
    shape([(0, -0.5), (0.13, -0.46), (0.1, -0.6), (0.03, -0.68), (0.03, -0.8), (0, -0.8)], 0)
    shape([(0.15, -0.6), (0.27, -0.5), (0.24, -0.42), (0.13, -0.54)], 0)
    pen.ticks(48, 0.7, 0.74, 0.008, 200)
    return pen.done()


def glory():
    pen = Pen(7)
    pen.ring(0.7, 0.018); pen.ring(0.5, 0.01); pen.runes(16, 0.6, 0.058, 0.012)
    pen.spikes(16, 0.73, 0.98, 0.055, 255); pen.spikes(16, 0.73, 0.86, 0.04, 200, math.pi / 16)
    pen.star(8, 3, 0.49, 0.013); pen.spikes(8, 0.08, 0.36, 0.2, 245); pen.dots(8, 0.42, 0.016, 255, math.pi / 8)
    return pen.done()


def cracks():
    pen = Pen(8)
    def split(x, y, heading, length, width):
        walked = 0.0
        while walked < length and width > 0.0035 and math.hypot(x, y) < 0.94:
            heading += pen.random.uniform(-0.6, 0.6) + math.remainder(math.atan2(x, y) - heading, math.tau) * 0.45
            step = pen.random.uniform(0.035, 0.075)
            x2, y2 = x + math.sin(heading) * step, y + math.cos(heading) * step
            pen.polar([(math.atan2(x, y), math.hypot(x, y)), (math.atan2(x2, y2), math.hypot(x2, y2))], width, 255)
            x, y, walked, width = x2, y2, walked + step, width * 0.93
            if pen.random.random() < 0.22:
                split(x, y, heading + pen.random.choice((-1, 1)) * pen.random.uniform(0.55, 0.95), length * 0.42, width * 0.62)
    for i in range(9):
        angle = math.tau * i / 9 + pen.random.uniform(-0.12, 0.12)
        pen.polar([(0, 0), (angle, 0.1)], 0.05)
        split(math.sin(angle) * 0.1, math.cos(angle) * 0.1, angle, (0.95, 0.62, 0.8)[i % 3], (0.05, 0.034, 0.042)[i % 3])
    return pen.done(0.03, 0.6)


def rime():
    pen = Pen(9)
    def needle(x, y, heading, length, width, value, twigs):
        steps = 9
        for k in range(steps):
            a = [(x + math.sin(heading) * length * j / steps, y + math.cos(heading) * length * j / steps) for j in (k, k + 1)]
            pen.polar([(math.atan2(*end), math.hypot(*end)) for end in a], width * (1 - k / (steps + 2)), value)
            if twigs and k:
                for side in (-1, 1):
                    needle(*a[0], heading + side * math.pi / 3, length * 0.36 * (1 - k / (steps + 1)) * pen.random.uniform(0.75, 1.1), width * 0.55, value - 25, twigs - 1)
    for i in range(12):
        long = i % 2 == 0
        needle(0, 0, math.tau * i / 12, pen.random.uniform(0.9, 0.98) if long else pen.random.uniform(0.6, 0.72), 0.022 if long else 0.016, 255, 2 if long else 1)
    for _ in range(260):  # Loose frost between the needles.
        angle, radius = pen.random.uniform(0, math.tau), pen.random.uniform(0.25, 0.97)
        needle(math.sin(angle) * radius, math.cos(angle) * radius, pen.random.uniform(0, math.tau), pen.random.uniform(0.015, 0.05), 0.006, 170, 0)
    return pen.done(0.04, 0.6)


def void():
    pen = Pen(10)
    for radius, width, gaps in ((0.96, 0.02, 7), (0.78, 0.012, 5), (0.5, 0.012, 4)):
        for i in range(gaps):
            start = math.tau * i / gaps + radius * 3
            pen.ring(radius, width, 255, start, start + math.tau / gaps * 0.8)
    pen.runes(14, 0.87, 0.055, 0.012, 235)
    pen.spikes(12, 0.77, 0.56, 0.07, 240)
    pen.star(7, 3, 0.49, 0.012, 235)
    lid = [(0.36 * math.sin(math.pi * (t - 0.5)), side * 0.17 * math.cos(math.pi * (t - 0.5)) ** 0.8) for side in (1, -1) for t in np.linspace(0, 1, 24)]
    pen.polar([(math.atan2(x, y), math.hypot(x, y)) for x, y in lid], 0.02)
    pen.fill([(a, 0.1) for a in np.linspace(0, math.tau, 30)], 255)
    pen.draw.ellipse((HALF - 0.022 * HALF, HALF - 0.1 * HALF, HALF + 0.022 * HALF, HALF + 0.1 * HALF), fill=0)
    return pen.done()


def hush():
    pen = Pen(11)
    pen.ring(0.95, 0.02); pen.ring(0.55, 0.014)
    for side in (0, math.pi / 2, math.pi, 3 * math.pi / 2):
        for k, radius in enumerate((0.64, 0.73, 0.82)):
            pen.ring(radius, 0.014, 235 - k * 30, side - 0.42 + k * 0.05, side + 0.42 - k * 0.05)
    pen.polar([(math.pi / 4, 0.94), (math.pi / 4 + math.pi, 0.94)], 0.03)
    pen.star(4, 1, 0.54, 0.012, 220); pen.dots(4, 0.54, 0.035)
    return pen.done()


def scorch():
    size = TILE
    y, x = np.mgrid[0:size, 0:size]
    dx, dy = (x + 0.5) / size * 2 - 1, (y + 0.5) / size * 2 - 1
    radius, angle = np.hypot(dx, dy), np.arctan2(dx, dy)
    clouds = fbm(size, 6, 5, 31)
    rays = np.random.default_rng(4).random(257)
    rays[-1] = rays[0]  # where the circle closes
    streaks = np.interp((angle / math.tau + 0.5) * 256, np.arange(257), rays)
    edge = 0.55 + 0.28 * clouds + 0.2 * streaks
    mark = np.clip((edge - radius) / 0.3, 0, 1) * (0.55 + 0.45 * clouds)
    return Image.fromarray((np.clip(mark, 0, 1) * 255).astype(np.uint8))


def plane(points):
    """Turns x and y, with y up, into the angle and radius the pen uses."""
    return [(math.atan2(x, y), math.hypot(x, y)) for x, y in points]


def shield():
    pen = Pen(13)
    def outline(scale):
        top = [(-0.62, 0.62), (-0.3, 0.68), (0, 0.8), (0.3, 0.68), (0.62, 0.62)]
        right = [(0.62 * math.cos(t) ** 0.7, 0.62 - 1.5 * t / (math.pi / 2)) for t in np.linspace(0.05, math.pi / 2 - 0.001, 16)]
        return [(x * scale, (y + 0.06) * scale) for x, y in [*top, *right, *[(-x, y) for x, y in reversed(right)]]]
    pen.fill(plane(outline(1.12)), 70); pen.polar(plane(outline(1.12)), 0.03, closed=True)
    pen.polar(plane(outline(0.94)), 0.012, 220, closed=True)
    # A sun over a cross.
    pen.polar(plane([(0, 0.7), (0, -0.74)]), 0.045); pen.polar(plane([(-0.52, 0.2), (0.52, 0.2)]), 0.045)
    sun = []
    for i in range(16):
        a, r = math.tau * i / 16, 0.3 if i % 2 == 0 else 0.17
        sun.append((math.sin(a) * r, 0.2 + math.cos(a) * r))
    pen.draw.polygon([pen.at(a, r) for a, r in plane(sun)], fill=255)
    for x, y in ((-0.34, 0.48), (0.34, 0.48), (-0.27, -0.2), (0.27, -0.2)):
        cx, cy = pen.at(*plane([(x, y)])[0]); r = 0.035 * HALF
        pen.draw.ellipse((cx - r, cy - r, cx + r, cy + r), fill=230)
    return pen.done()


def thorns():
    pen = Pen(14)
    for wave, radius, width in ((0, 0.8, 0.034), (math.pi, 0.8, 0.028), (1.4, 0.44, 0.024)):
        lobes = 6 if radius > 0.5 else 5
        vine = [(math.tau * i / 240, radius + 0.075 * math.sin(lobes * math.tau * i / 240 + wave)) for i in range(241)]
        pen.polar(vine, width)
        for i in range(0, 240, 12 if radius > 0.5 else 24):
            a, r = vine[i]
            out = 1 if (i // 12) % 2 == 0 else -1
            pen.fill([(a - 0.045, r), (a + 0.075 * out, r + out * 0.15), (a + 0.045, r)])
    for i in range(5):  # Leaves around the middle.
        a = math.tau * i / 5
        pen.fill([(a, 0.08), (a - 0.3, 0.2), (a, 0.35), (a + 0.3, 0.2)], 170)
        pen.polar([(a, 0.08), (a, 0.33)], 0.012)
    return pen.done()


def arrows():
    pen = Pen(15)
    pen.ring(0.96, 0.02); pen.ring(0.88, 0.008, 200); pen.ring(0.34, 0.014)
    pen.ticks(48, 0.88, 0.93, 0.008, 190)
    for i in range(12):  # Arrows pointing at the middle.
        a = math.tau * i / 12
        far, near = (0.84, 0.42) if i % 2 == 0 else (0.8, 0.56)
        pen.polar([(a, far), (a, near)], 0.014)
        pen.fill([(a - 0.045 / near * 0.8, near + 0.09), (a, near - 0.02), (a + 0.045 / near * 0.8, near + 0.09)])
        for back in (0, 0.045, 0.09):
            pen.polar([(a - 0.05, far - back + 0.03), (a, far - back - 0.02), (a + 0.05, far - back + 0.03)], 0.01, 220)
    pen.star(4, 1, 0.33, 0.012, 230); pen.dots(1, 0, 0.05)
    return pen.done()


def mirror():
    pen = Pen(16)
    pen.ring(0.96, 0.014); pen.ring(0.86, 0.022); pen.runes(16, 0.91, 0.032, 0.008, 200)
    for i in range(8):  # Panes of a broken mirror.
        a, b = math.tau * i / 8, math.tau * (i + 1) / 8
        inner = 0.22 + 0.1 * (i % 2)
        pane = [(a + 0.03, inner), (a + 0.03, 0.8), (b - 0.03, 0.8), (b - 0.03, inner)]
        pen.fill(pane, 46 if i % 2 else 96); pen.polar(pane, 0.011, closed=True)
        pen.polar([(a + 0.16, 0.74), (a + 0.5, 0.46)], 0.009, 235)
    pen.star(8, 3, 0.24, 0.012); pen.dots(1, 0, 0.055)
    return pen.done()


def value_noise(size, cells, seed):
    """Smooth noise that repeats without a seam."""
    grid = np.random.default_rng(seed).random((cells, cells))
    t = np.arange(size) / size * cells
    low = t.astype(int)
    f = t - low
    f = f * f * f * (f * (f * 6 - 15) + 10)
    high = (low + 1) % cells
    rows = grid[low][:, low] * (1 - f)[None, :] + grid[low][:, high] * f[None, :]
    rows2 = grid[high][:, low] * (1 - f)[None, :] + grid[high][:, high] * f[None, :]
    return rows * (1 - f)[:, None] + rows2 * f[:, None]


def fbm(size, cells, octaves, seed):
    total, amplitude, weight = np.zeros((size, size)), 1.0, 0.0
    for octave in range(octaves):
        total += value_noise(size, cells * 2 ** octave, seed + octave) * amplitude
        weight += amplitude
        amplitude *= 0.5
    total /= weight
    return (total - total.min()) / (total.max() - total.min())


def crack_distance(size, count, seed):
    """Distance to the nearest border between cells: 0 on a crack."""
    points = np.random.default_rng(seed).random((count, 2))
    bend = np.stack([fbm(size, 6, 3, seed + 9), fbm(size, 6, 3, seed + 19)], -1) * 0.05
    axis = (np.arange(size) + 0.5) / size
    spots = np.stack(np.meshgrid(axis, axis), -1) + bend
    first = np.full((size, size), 9.0)
    second = np.full((size, size), 9.0)
    for px, py in points:
        delta = np.abs(spots % 1 - (px, py))
        delta = np.minimum(delta, 1 - delta)
        distance = np.hypot(delta[..., 0], delta[..., 1])
        second = np.where(distance < first, first, np.minimum(second, distance))
        first = np.minimum(first, distance)
    edge = second - first
    return np.clip(edge / np.percentile(edge, 92), 0, 1)


def save_noise():
    size = 512
    channels = [fbm(size, 4, 6, 1), np.sqrt(crack_distance(size, 34, 5)), fbm(size, 24, 4, 77)]
    image = Image.fromarray((np.stack(channels, -1) * 255).astype(np.uint8), 'RGB')
    image.save(OUTPUT / 'noise.webp', quality=88, method=6)


def save_sigils():
    designs = [fire(), frost(), ward(), life(), blood(), pack(), glory(), cracks(), rime(), void(), hush(), scorch(),
               shield(), thorns(), arrows(), mirror()]
    atlas = Image.new('L', (TILE * 4, TILE * 4))
    for index, design in enumerate(designs):
        atlas.paste(design, ((index % 4) * TILE, (index // 4) * TILE))
    atlas.convert('RGB').save(OUTPUT / 'sigils.webp', quality=72, method=6)
    return atlas


if __name__ == '__main__':
    OUTPUT.mkdir(parents=True, exist_ok=True)
    save_noise()
    sheet = save_sigils()
    for name in ('sigils.webp', 'noise.webp'):
        print(name, (OUTPUT / name).stat().st_size)
    import sys
    if len(sys.argv) > 1:
        sheet.save(sys.argv[1])
