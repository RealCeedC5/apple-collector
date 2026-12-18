#!/usr/bin/env python3
"""
Apple Collector - pixel-art sprite generator.

Every sprite in assets/sprites and assets/backgrounds is produced by this
script from hand-tuned shapes and fixed palettes, so the art stays
consistent and can be regenerated or tweaked at any time:

    pip install pillow numpy
    python3 tools/generate_sprites.py

The output is deterministic (seeded RNG).
"""
import math
import os
import random

import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
ASSETS = os.path.normpath(os.path.join(HERE, "..", "assets"))
SPRITES = os.path.join(ASSETS, "sprites")
BACKGROUNDS = os.path.join(ASSETS, "backgrounds")


def hx(h, a=255):
    h = h.lstrip("#")
    return (int(h[0:2], 16), int(h[2:4], 16), int(h[4:6], 16), a)


CLEAR = (0, 0, 0, 0)


class Spr:
    """Tiny RGBA pixel canvas."""

    def __init__(self, w, h):
        self.w, self.h = w, h
        self.a = np.zeros((h, w, 4), np.uint8)

    def px(self, x, y, c):
        x, y = int(x), int(y)
        if 0 <= x < self.w and 0 <= y < self.h:
            self.a[y, x] = c

    def solid(self, x, y):
        return 0 <= x < self.w and 0 <= y < self.h and self.a[y, x, 3] > 0

    def rect(self, x, y, w, h, c):
        for j in range(int(y), int(y + h)):
            for i in range(int(x), int(x + w)):
                self.px(i, j, c)

    def fill_fn(self, fn):
        """fn(cx, cy, i, j) -> colour or None, sampled at pixel centres."""
        for j in range(self.h):
            for i in range(self.w):
                c = fn(i + 0.5, j + 0.5, i, j)
                if c is not None:
                    self.a[j, i] = c

    def outline(self, c, diag=False, only_empty=True):
        src = self.a[:, :, 3] > 0
        nb = [(1, 0), (-1, 0), (0, 1), (0, -1)]
        if diag:
            nb += [(1, 1), (-1, -1), (1, -1), (-1, 1)]
        out = []
        for j in range(self.h):
            for i in range(self.w):
                if src[j, i]:
                    continue
                for dx, dy in nb:
                    x, y = i + dx, j + dy
                    if 0 <= x < self.w and 0 <= y < self.h and src[y, x]:
                        out.append((i, j))
                        break
        for i, j in out:
            self.a[j, i] = c

    def blit(self, o, x, y):
        for j in range(o.h):
            for i in range(o.w):
                if o.a[j, i, 3] > 0:
                    self.px(x + i, y + j, tuple(int(v) for v in o.a[j, i]))

    def line(self, x0, y0, x1, y1, c):
        x0, y0, x1, y1 = int(x0), int(y0), int(x1), int(y1)
        dx, dy = abs(x1 - x0), -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.px(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def img(self):
        return Image.fromarray(self.a, "RGBA")


def point_in_poly(x, y, pts):
    inside = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi + 1e-9) + xi:
            inside = not inside
        j = i
    return inside


def fill_poly(s, pts, c):
    s.fill_fn(lambda x, y, i, j: c if point_in_poly(x, y, pts) else None)


def clear_poly(s, pts):
    s.fill_fn(lambda x, y, i, j: CLEAR if point_in_poly(x, y, pts) else None)


def fill_ellipse(s, cx, cy, rx, ry, c):
    s.fill_fn(lambda x, y, i, j: c if ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1 else None)


def fill_ring(s, cx, cy, r0, r1, c, amin=None, amax=None):
    def fn(x, y, i, j):
        d = math.hypot(x - cx, y - cy)
        if r0 <= d <= r1:
            if amin is not None:
                a = math.degrees(math.atan2(y - cy, x - cx))
                if not (amin <= a <= amax):
                    return None
            return c
        return None

    s.fill_fn(fn)


def sheet(frames, cols=None):
    cols = cols or len(frames)
    w, h = frames[0].w, frames[0].h
    rows = (len(frames) + cols - 1) // cols
    out = Spr(w * cols, h * rows)
    for k, f in enumerate(frames):
        out.blit(f, (k % cols) * w, (k // cols) * h)
    return out


def save(s, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    s.img().save(path)
    print("wrote", os.path.relpath(path, ASSETS), f"{s.w}x{s.h}")


# --------------------------------------------------------------------------
# Palettes
# --------------------------------------------------------------------------
OUT_DARK = hx("#2b170b")
CREAM = hx("#fff1d6")

LEAF = [hx("#2f6b1f"), hx("#4fa02f"), hx("#8ad24f")]
LEAF_OUT = hx("#173512")
STEM = hx("#5a3418")
STEM_HI = hx("#8f5f33")

APPLES = {
    "red": dict(
        r=6.3,
        ramp=["#5c0f20", "#9e1f30", "#d8383a", "#f26450", "#ff9c7c"],
        hi="#fff4e6",
        out="#36081a",
    ),
    "green": dict(
        r=5.3,
        ramp=["#1d4a1f", "#3b7d2c", "#69b33c", "#9ad850", "#d6f590"],
        hi="#fcffe8",
        out="#10300f",
    ),
    "gold": dict(
        r=8.1,
        ramp=["#6b380c", "#a9641a", "#e2a42b", "#ffd24a", "#fff1a0"],
        hi="#ffffff",
        out="#3b1f05",
    ),
}

LIGHT = (-0.55, -0.68, 0.48)
_l = math.sqrt(sum(v * v for v in LIGHT))
LIGHT = tuple(v / _l for v in LIGHT)


# --------------------------------------------------------------------------
# Apples
# --------------------------------------------------------------------------
APPLE_CELL = 24
APPLE_CX, APPLE_CY = 12.0, 13.0


def apple(t, sx=1.0, sy=1.0, leaf=0.0, scale=1.0, cell=APPLE_CELL, cx=APPLE_CX, cy=APPLE_CY):
    s = Spr(cell, cell)
    r = t["r"] * scale
    rx, ry = r * 1.07 * sx, r * 0.97 * sy
    ramp = [hx(c) for c in t["ramp"]]
    hi = hx(t["hi"])
    notch = r >= 4.0

    def inside(x, y):
        dx, dy = (x - cx) / rx, (y - cy) / ry
        if dx * dx + dy * dy > 1.0:
            return None
        if notch and dy < -0.74 and abs(dx) < 0.2:
            return None
        return dx, dy

    def fn(x, y, i, j):
        p = inside(x, y)
        if p is None:
            return None
        dx, dy = p
        nz = math.sqrt(max(0.0, 1 - dx * dx - dy * dy))
        d = dx * LIGHT[0] + dy * LIGHT[1] + nz * LIGHT[2]
        dist = math.sqrt(dx * dx + dy * dy)
        # specular highlight
        hx_, hy_ = (x - (cx - 0.4 * rx)) / (0.3 * rx), (y - (cy - 0.42 * ry)) / (0.24 * ry)
        if hx_ * hx_ + hy_ * hy_ <= 1.0 and r >= 3.0:
            return hi
        if d > 0.78:
            k = 4
        elif d > 0.5:
            k = 3
        elif d > 0.12:
            k = 2
        elif d > -0.3:
            k = 1
        else:
            k = 0
        # reflected rim light on the lower right edge
        if dist > 0.8 and dx + dy > 0.95 and k == 0:
            k = 1
        # stem cavity shading
        if notch and dy < -0.5 and abs(dx) < 0.32 and k > 1:
            k -= 1
        return ramp[k]

    s.fill_fn(fn)
    s.outline(hx(t["out"]))

    if r >= 3.0:
        # stem
        top = cy - ry + 0.5
        st_len = max(2, int(round(3 * scale)))
        for k in range(st_len):
            x = int(cx) + (1 if k == st_len - 1 and scale > 0.7 else 0)
            y = int(top) - k
            s.px(x, y, STEM)
            if k == 0:
                s.px(x - 1, y, STEM_HI) if not s.solid(x - 1, y) else None
        # leaf
        if scale >= 0.55:
            ang = math.radians(-28 + leaf * 22)
            lx0, ly0 = int(cx) + 1.5, top - st_len * 0.55
            L, W = 5.6 * scale, 2.3 * scale
            ca, sa = math.cos(ang), math.sin(ang)
            leaf_spr = Spr(cell, cell)

            def lf(x, y, i, j):
                ux, uy = x - lx0, y - ly0
                u = ux * ca + uy * sa
                v = -ux * sa + uy * ca
                if u < 0 or u > L:
                    return None
                half = W * math.sin(math.pi * u / L) ** 0.8
                if abs(v) > half:
                    return None
                if v < -half * 0.2:
                    return LEAF[2]
                if v > half * 0.45:
                    return LEAF[0]
                return LEAF[1]

            leaf_spr.fill_fn(lf)
            # outline only on empty pixels
            src = leaf_spr.a[:, :, 3] > 0
            for j in range(cell):
                for i in range(cell):
                    if src[j, i] or s.solid(i, j):
                        continue
                    for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                        x, y = i + ddx, j + ddy
                        if 0 <= x < cell and 0 <= y < cell and src[y, x]:
                            s.px(i, j, LEAF_OUT)
                            break
            s.blit(leaf_spr, 0, 0)
    return s


def apple_shadow(t, cell=APPLE_CELL):
    s = Spr(cell, cell)
    r = t["r"]
    fill_ellipse(s, cell / 2, cell / 2, r * 1.15, r * 0.62, hx("#000000"))
    return s


def make_apples():
    order = ["red", "green", "gold"]
    frames = []
    for name in order:
        t = APPLES[name]
        row = [
            apple(t),  # 0 idle
            apple(t, leaf=-1),  # 1 leaf sway
            apple(t, leaf=1),  # 2 leaf sway
            apple(t, sx=1.2, sy=0.82),  # 3 squash wide
            apple(t, sx=0.84, sy=1.17),  # 4 squash tall
            apple(t, scale=0.8),  # 5..8 shrink (collect / fall)
            apple(t, scale=0.6),
            apple(t, scale=0.42),
            apple(t, scale=0.26),
        ]
        frames += row
    save(sheet(frames, 9), os.path.join(SPRITES, "apples.png"))
    save(sheet([apple_shadow(APPLES[n]) for n in order], 3), os.path.join(SPRITES, "apple_shadows.png"))
    # big apple for the title / favicon
    big = apple(APPLES["red"], scale=2.15, cell=32, cx=16.0, cy=17.5)
    save(big, os.path.join(SPRITES, "apple_big.png"))
    big.img().save(os.path.join(ASSETS, "..", "favicon.png"))


# --------------------------------------------------------------------------
# Wood floor + walls
# --------------------------------------------------------------------------
def hash01(i, j, seed=0):
    n = (i * 374761393 + j * 668265263 + seed * 2246822519) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65535.0


def make_floor():
    W, H = 384, 224
    rnd = random.Random(1234)
    tones = [
        ["#a46a33", "#bc8243", "#cf9752", "#e2b06c"],
        ["#ab7139", "#c38a48", "#d69f59", "#e8ba76"],
        ["#9f6530", "#b77c3f", "#ca9050", "#dcaa68"],
        ["#a86d35", "#c08645", "#d39b55", "#e5b672"],
    ]
    tones = [[hx(c) for c in t] for t in tones]
    seam = hx("#6b411f")
    seam_hi = hx("#ebc489")
    bevel = hx("#9a6232")
    img = np.zeros((H, W, 4), np.uint8)
    for row in range(H // 16):
        x = -rnd.randint(0, 120)
        while x < W:
            seg = rnd.randint(70, 170)
            tone = rnd.choice(tones)
            ph = rnd.uniform(0, 100)
            knots = []
            if rnd.random() < 0.55:
                knots.append((rnd.uniform(x + 12, x + seg - 12), row * 16 + rnd.uniform(5, 11)))
            for gx in range(max(0, x), min(W, x + seg)):
                lx = gx - x
                for ly in range(16):
                    gy = row * 16 + ly
                    if ly == 0:
                        c = seam
                    elif ly == 1:
                        c = seam_hi if hash01(gx, gy, 3) > 0.35 else tone[3]
                    elif ly == 15:
                        c = bevel if hash01(gx, gy, 4) > 0.3 else tone[1]
                    elif lx == 0:
                        c = seam
                    elif lx == 1:
                        c = tone[3]
                    elif lx == seg - 1:
                        c = tone[0]
                    else:
                        g = math.sin((ly * 0.85 + 1.7 * math.sin(lx * 0.043 + ph) + 0.7 * math.sin(lx * 0.12 + ph * 2.3)) * 1.35)
                        c = tone[2]
                        if g > 0.88:
                            c = tone[1]
                        elif g < -0.93:
                            c = tone[3]
                        h = hash01(gx, gy, 9)
                        if h > 0.975:
                            c = tone[1]
                        for kx, ky in knots:
                            d = math.hypot((gx + 0.5 - kx) / 2.6, gy + 0.5 - ky)
                            if d < 1.1:
                                c = seam
                            elif d < 2.0:
                                c = tone[0]
                            elif d < 3.2 and int(d * 1.6) % 2 == 0:
                                c = tone[1]
                    img[gy, gx] = c
            x += seg
    s = Spr(W, H)
    s.a = img
    save(s, os.path.join(BACKGROUNDS, "wood_floor.png"))


def wall_tile(mask, pal, grain=True):
    """mask bits: 1=N wall, 2=E wall, 4=S wall, 8=W wall (neighbour is solid)."""
    n, e, s_, w = bool(mask & 1), bool(mask & 2), bool(mask & 4), bool(mask & 8)
    t = Spr(16, 16)
    top, top_d, top_l, front, front_d, out = pal
    face_bottom = 15 if s_ else 10
    for y in range(16):
        for x in range(16):
            c = top
            if grain:
                if y in (4, 8) and ((x + y * 3) % 11) < 6:
                    c = top_d
                elif y == 6 and ((x * 5 + 3) % 13) < 3:
                    c = top_d
                elif y == 3 and ((x * 7 + 1) % 9) == 0:
                    c = top_l
            if y > face_bottom:
                # front face (visible south side)
                c = front
                if (x + (1 if y % 2 else 0)) % 5 == 0:
                    c = front_d
                if y == 15:
                    c = out
            elif not s_ and y == face_bottom:
                c = top_l
            t.px(x, y, c)
    if not n:
        for x in range(16):
            t.px(x, 0, out)
            t.px(x, 1, top_l)
    if not w:
        for y in range(16):
            t.px(0, y, out)
            if 1 <= y <= face_bottom and (n or y > 0):
                t.px(1, y, top_l if y <= face_bottom else front)
    if not e:
        for y in range(16):
            t.px(15, y, out)
            if y <= face_bottom:
                t.px(14, y, top_d)
    if not n:
        t.px(0, 0, out)
        t.px(15, 0, out)
    if not s_:
        for x in range(16):
            t.px(x, 15, out)
    return t


def make_walls():
    wood = [hx(c) for c in ["#865227", "#6f421f", "#b0723c", "#4f2c13", "#3d220e", "#22120a"]]
    rubber = [hx(c) for c in ["#45b8ac", "#36978d", "#8fe8dc", "#25766e", "#1c5c56", "#0c302c"]]
    tiles = [wall_tile(m, wood) for m in range(16)] + [wall_tile(m, rubber, grain=False) for m in range(16)]
    save(sheet(tiles, 16), os.path.join(SPRITES, "walls.png"))


# --------------------------------------------------------------------------
# Board pieces
# --------------------------------------------------------------------------
def make_hole(size, r):
    s = Spr(size, size)
    c = size / 2
    rim = hx("#3a2212")
    lip = hx("#e8c07e")
    inner_wall = hx("#4a2a14")
    inner_wall2 = hx("#3a200f")
    bottom = hx("#160b05")

    def fn(x, y, i, j):
        d = math.hypot(x - c, y - c)
        if d > r:
            return None
        dy = y - c
        if d > r - 1.0:
            return lip if dy > 1.5 else rim
        # inner far wall visible at the top
        wall_edge = -r * 0.15 + 0.35 * math.sqrt(max(0, r * r - (x - c) ** 2))
        if dy < -wall_edge + 0.5:
            return inner_wall if dy < -r * 0.55 else inner_wall2
        return bottom

    s.fill_fn(fn)
    return s


def make_spikes():
    frames = []
    for glint in (0, 1):
        s = Spr(16, 16)
        plate = hx("#5d6676")
        plate_d = hx("#454c59")
        plate_l = hx("#7d8798")
        out = hx("#1f232b")
        s.rect(0, 0, 16, 16, plate)
        for x in range(16):
            s.px(x, 0, plate_l)
            s.px(x, 15, plate_d)
        for y in range(16):
            s.px(0, y, plate_l)
            s.px(15, y, plate_d)
        for cx0, cy0 in ((4, 4), (11, 4), (4, 11), (11, 11)):
            # pyramid 7x7 centred on (cx0, cy0)
            for j in range(-3, 4):
                for i in range(-3, 4):
                    x, y = cx0 + i, cy0 + j
                    if abs(i) == 3 or abs(j) == 3:
                        s.px(x, y, out)
                        continue
                    if abs(j) >= abs(i):
                        c = hx("#eef3f8") if j < 0 else hx("#5f6a7a")
                    else:
                        c = hx("#c3ccd6") if i < 0 else hx("#8b96a6")
                    if i == 0 and j == 0:
                        c = hx("#ffffff")
                    s.px(x, y, c)
            if glint and (cx0, cy0) == (4, 4):
                s.px(cx0, cy0 - 1, hx("#ffffff"))
                s.px(cx0 - 1, cy0, hx("#ffffff"))
            if glint and (cx0, cy0) == (11, 11):
                s.px(cx0 + 1, cy0, hx("#ffffff"))
        frames.append(s)
    save(sheet(frames, 2), os.path.join(SPRITES, "spikes.png"))


def make_bumper():
    frames = []
    for hit in (0, 1):
        s = Spr(22, 22)
        c = 11
        r = 8.6 if not hit else 9.8
        ring_l = hx("#ffc2dc") if not hit else hx("#ffffff")
        ring = hx("#ff5fa2") if not hit else hx("#ff9ccb")
        ring_d = hx("#b8306e") if not hit else hx("#ff5fa2")
        inner = hx("#fff1e0") if not hit else hx("#ffffff")
        inner_d = hx("#f2c9b6") if not hit else hx("#ffe3f0")
        core = hx("#ff5fa2") if not hit else hx("#ffd84a")

        def fn(x, y, i, j):
            dx, dy = x - c, y - c
            d = math.hypot(dx, dy)
            if d > r:
                return None
            if d > r - 2.6:
                k = (dx * LIGHT[0] + dy * LIGHT[1]) / max(d, 0.01)
                if k > 0.45:
                    return ring_l
                if k < -0.45:
                    return ring_d
                return ring
            if d < 2.2:
                return core
            if dx + dy > 3.0:
                return inner_d
            return inner

        s.fill_fn(fn)
        s.outline(hx("#5a1030"))
        frames.append(s)
    save(sheet(frames, 2), os.path.join(SPRITES, "bumper.png"))


def make_blackhole():
    frames = []
    N = 8
    size = 40
    c = 20
    cols = {
        "core": hx("#050208"),
        "deep": hx("#1a0f2e"),
        "mid": hx("#3b1f5e"),
        "arm": hx("#6a3fa0"),
        "glow": hx("#b38bff"),
        "spark": hx("#f0e0ff"),
    }
    for f in range(N):
        s = Spr(size, size)
        rot = f * (2 * math.pi / 3) / N

        def fn(x, y, i, j):
            dx, dy = x - c, y - c
            d = math.hypot(dx, dy)
            if d > 19:
                return None
            th = math.atan2(dy, dx)
            sw = math.sin(3 * (th - rot) + 3.4 * math.log(d + 1.0))
            if d < 3.2:
                return cols["core"]
            if d < 5.5:
                return cols["deep"] if sw < 0.6 else cols["mid"]
            if d > 15.5:
                # dithered outer halo
                if (i + j) % 2 == 0 and sw > -0.1:
                    return cols["mid"] if d < 17.5 else (cols["deep"] if sw > 0.4 else None)
                return None
            if sw > 0.72:
                return cols["glow"] if d < 10 else cols["arm"]
            if sw > 0.15:
                return cols["arm"] if d < 12 else cols["mid"]
            if sw > -0.45:
                return cols["mid"]
            return cols["deep"]

        s.fill_fn(fn)
        # a couple of orbiting sparkles
        for k in range(3):
            a = rot * 1.5 + k * 2 * math.pi / 3
            rr = 11 + 2 * math.sin(a * 2)
            s.px(int(c + math.cos(a) * rr), int(c + math.sin(a) * rr), cols["spark"])
        frames.append(s)
    save(sheet(frames, N), os.path.join(SPRITES, "blackhole.png"))


def make_basket():
    W, H = 38, 34
    cx, cy = 19, 13  # centre of the opening
    back = Spr(W, H)
    front = Spr(W, H)
    rim_a = hx("#f2cd8c")
    rim_b = hx("#c98a45")
    rim_d = hx("#8a5426")
    out = hx("#3a200c")
    inner_top = hx("#7a4a20")
    inner_mid = hx("#5e3716")
    inner_bot = hx("#43260e")
    weave_l = hx("#e3a85e")
    weave_m = hx("#bf8040")
    weave_d = hx("#8a5426")
    weave_gap = hx("#5e3716")
    RX, RY = 15.5, 7.2
    body_top, body_bot = cy, 31

    def in_rim(x, y):
        d = ((x - cx) / RX) ** 2 + ((y - cy) / RY) ** 2
        return d <= 1.0, d

    def body_half_w(y):
        t = (y - body_top) / (body_bot - body_top)
        return RX - 3.2 * t

    # back layer: inner opening + far rim
    def back_fn(x, y, i, j):
        inside, d = in_rim(x, y)
        if not inside:
            return None
        if d > 0.62:
            if y >= cy:
                return None
            k = int((math.atan2((y - cy) / RY, (x - cx) / RX) * 8) % 2)
            return rim_a if k == 0 and y < cy - 4 else (rim_b if k == 0 else rim_d)
        # interior
        if y < cy - 2.5:
            ww = (i // 3 + j) % 2
            return inner_top if ww else inner_mid
        if y < cy + 1.5:
            return inner_mid
        return inner_bot

    back.fill_fn(back_fn)

    def front_fn(x, y, i, j):
        inside, d = in_rim(x, y)
        if inside and d > 0.62 and y >= cy:
            k = int((math.atan2((y - cy) / RY, (x - cx) / RX) * 8) % 2)
            return rim_a if k == 0 else rim_b
        if inside:
            return None
        if y < body_top or y > body_bot + 1:
            return None
        hw = body_half_w(y)
        # rounded bottom
        bot_c = body_bot - 2.5
        if y > bot_c:
            e = ((x - cx) / hw) ** 2 + ((y - bot_c) / 3.5) ** 2
            if e > 1.0:
                return None
        elif abs(x - cx) > hw:
            return None
        # weave pattern
        row = int((y - body_top) // 3)
        off = 3 if row % 2 else 0
        cx_ = int((x + off) // 6)
        lx = (x + off) - cx_ * 6
        ly = (y - body_top) - row * 3
        if lx < 1.0:
            c = weave_gap
        elif ly < 1.0:
            c = weave_l
        elif ly < 2.0:
            c = weave_m
        else:
            c = weave_d
        # side shading
        rel = (x - cx) / hw
        if rel > 0.7 and c == weave_l:
            c = weave_m
        if rel > 0.82:
            c = weave_d if c != weave_gap else weave_gap
        if rel < -0.8 and c == weave_m:
            c = weave_l
        return c

    front.fill_fn(front_fn)
    # outline the union of both layers, drawing onto the front layer
    union = Spr(W, H)
    union.blit(back, 0, 0)
    union.blit(front, 0, 0)
    src = union.a[:, :, 3] > 0
    for j in range(H):
        for i in range(W):
            if src[j, i]:
                continue
            for ddx, ddy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                x, y = i + ddx, j + ddy
                if 0 <= x < W and 0 <= y < H and src[y, x]:
                    (back if j < cy else front).px(i, j, out)
                    break
    save(sheet([back, front], 2), os.path.join(SPRITES, "basket.png"))


def make_crate():
    s = Spr(16, 16)
    out = hx("#2e1a0c")
    frame = hx("#c98d4c")
    frame_l = hx("#e6b06c")
    frame_d = hx("#8a5629")
    panel = hx("#a46a33")
    panel_d = hx("#7f4f25")
    s.rect(1, 1, 14, 14, panel)
    for k in range(1, 15, 4):
        for y in range(1, 15):
            s.px(k + 3, y, panel_d)
    # X brace
    for k in range(3, 13):
        s.px(k, k, frame)
        s.px(k + 1, k, frame_l)
        s.px(k, 15 - k, frame)
        s.px(k + 1, 15 - k, frame_d)
    # frame
    for k in range(1, 15):
        s.px(k, 1, frame_l)
        s.px(k, 2, frame)
        s.px(k, 13, frame)
        s.px(k, 14, frame_d)
        s.px(1, k, frame_l)
        s.px(2, k, frame)
        s.px(13, k, frame)
        s.px(14, k, frame_d)
    for x, y in ((2, 2), (13, 2), (2, 13), (13, 13)):
        s.px(x, y, hx("#3a2a1e"))
    for k in range(16):
        s.px(k, 0, out)
        s.px(k, 15, out)
        s.px(0, k, out)
        s.px(15, k, out)
    save(s, os.path.join(SPRITES, "crate.png"))


def make_ball():
    s = Spr(14, 14)
    ramp = [hx(c) for c in ["#1d2f6b", "#2c55b0", "#4a86f0", "#8fbcff"]]
    c, r = 7.0, 5.6

    def fn(x, y, i, j):
        dx, dy = (x - c) / r, (y - c) / r
        if dx * dx + dy * dy > 1:
            return None
        nz = math.sqrt(max(0, 1 - dx * dx - dy * dy))
        d = dx * LIGHT[0] + dy * LIGHT[1] + nz * LIGHT[2]
        if (x - (c - 2)) ** 2 + (y - (c - 2.2)) ** 2 < 2.0:
            return hx("#ffffff")
        # stripe
        if abs(dy + dx * 0.4) < 0.16:
            return hx("#ffd84a") if d > 0.2 else hx("#c9952a")
        if d > 0.7:
            return ramp[3]
        if d > 0.3:
            return ramp[2]
        if d > -0.2:
            return ramp[1]
        return ramp[0]

    s.fill_fn(fn)
    s.outline(hx("#0c1533"))
    save(s, os.path.join(SPRITES, "ball.png"))


def make_hub():
    s = Spr(12, 12)
    c, r = 6.0, 4.8

    def fn(x, y, i, j):
        dx, dy = x - c, y - c
        d = math.hypot(dx, dy)
        if d > r:
            return None
        if abs(dx) < 0.6 and abs(dy) < 3.0 or abs(dy) < 0.6 and abs(dx) < 3.0:
            return hx("#3b4250")
        k = (dx * LIGHT[0] + dy * LIGHT[1]) / max(d, 0.01)
        if d > r - 1.5:
            return hx("#e9eef4") if k > 0.3 else (hx("#6b7482") if k < -0.3 else hx("#aab3bf"))
        return hx("#c6ced8")

    s.fill_fn(fn)
    s.outline(hx("#1d222b"))
    save(s, os.path.join(SPRITES, "hub.png"))


def make_cursor():
    frames = []
    for active in (0, 1):
        s = Spr(20, 20)
        red = hx("#e8433f")
        red_l = hx("#ff8a7a")
        red_d = hx("#9a2630")
        tip = hx("#e6ebf2")
        tip_d = hx("#9aa4b0")
        cx, cy = 10, 9
        # horseshoe: ring top half + legs, opening downward
        for j in range(20):
            for i in range(20):
                x, y = i + 0.5, j + 0.5
                dx, dy = x - cx, y - cy
                d = math.hypot(dx, dy)
                ring = 2.2 <= d <= 5.6 and dy <= 0.5
                leg = (2.2 <= abs(dx) <= 5.6) and 0.5 < dy <= 6.0
                if ring or leg:
                    if leg and dy > 3.5:
                        c = tip if dx < 0 else tip_d
                    else:
                        c = red_l if (dx < -1 and dy < 1) or (dy < -3.5 and dx < 2) else (red_d if dx > 3.5 else red)
                    s.px(i, j, c)
        s.outline(OUT_DARK)
        if active:
            spark = hx("#fff3a0")
            for (x0, y0, x1, y1) in ((2, 15, 4, 17), (17, 15, 15, 17), (10, 18, 10, 19), (1, 10, 2, 10), (18, 10, 19, 10)):
                s.line(x0, y0, x1, y1, spark)
        frames.append(s)
    save(sheet(frames, 2), os.path.join(SPRITES, "cursor.png"))


# --------------------------------------------------------------------------
# UI icons (16x16 cells) and stars
# --------------------------------------------------------------------------
def star_points(cx, cy, ro, ri, rot=-90):
    pts = []
    for k in range(10):
        r = ro if k % 2 == 0 else ri
        a = math.radians(rot + k * 36)
        pts.append((cx + math.cos(a) * r, cy + math.sin(a) * r))
    return pts


def make_star(size, ro, ri, full=True):
    s = Spr(size, size)
    cx, cy = size / 2, size / 2 + size * 0.04
    pts = star_points(cx, cy, ro, ri)
    if full:
        base, light, dark = hx("#ffd84a"), hx("#fff3a0"), hx("#e39a24")
    else:
        base, light, dark = hx("#6e4321"), hx("#83552c"), hx("#55331a")

    def fn(x, y, i, j):
        if not point_in_poly(x, y, pts):
            return None
        dx, dy = x - cx, y - cy
        if dx * 0.7 + dy < -size * 0.12 and dx < size * 0.1:
            return light
        if dx * 0.6 + dy > size * 0.16:
            return dark
        return base

    s.fill_fn(fn)
    s.outline(OUT_DARK)
    if full and size >= 16:
        s.px(int(cx - ro * 0.25), int(cy - ro * 0.3), hx("#ffffff"))
    return s


def icon(draw, color=CREAM):
    s = Spr(16, 16)
    draw(s, color)
    s.outline(OUT_DARK)
    return s


def ic_pause(s, c):
    s.rect(4, 3, 3, 10, c)
    s.rect(9, 3, 3, 10, c)


def ic_play(s, c):
    fill_poly(s, [(4.5, 2.5), (4.5, 13.5), (12.5, 8)], c)


def ic_restart(s, c):
    fill_ring(s, 8, 8.5, 3.0, 5.3, c, -360, 360)
    clear_poly(s, [(8, 8.5), (16, 0), (16, 8.5)])
    fill_poly(s, [(8.5, 0.5), (8.5, 7.0), (12.5, 3.7)], c)


def ic_home(s, c):
    fill_poly(s, [(8, 1.5), (14.5, 8), (12.5, 8), (12.5, 14), (3.5, 14), (3.5, 8), (1.5, 8)], c)
    s.rect(7, 10, 2, 4, CLEAR)


def speaker(s, c, ox=0):
    s.rect(2 + ox, 6, 3, 4, c)
    fill_poly(s, [(4.5 + ox, 6), (8.5 + ox, 2.5), (8.5 + ox, 13.5), (4.5 + ox, 10)], c)


def ic_sound_on(s, c):
    speaker(s, c, -1)
    fill_ring(s, 8, 8, 3.2, 4.2, c, -50, 50)
    fill_ring(s, 8, 8, 5.4, 6.4, c, -55, 55)


def ic_sound_off(s, c):
    speaker(s, c, -1)
    for k in range(5):
        s.px(10 + k, 5 + k, c)
        s.px(14 - k, 5 + k, c)


def notes(s, c):
    s.rect(6, 3, 1, 9, c)
    s.rect(12, 2, 1, 9, c)
    fill_poly(s, [(6, 2.6), (13, 1.5), (13, 4.2), (6, 5.3)], c)
    fill_ellipse(s, 4.6, 11.6, 2.3, 1.8, c)
    fill_ellipse(s, 10.6, 10.6, 2.3, 1.8, c)


def ic_music_on(s, c):
    notes(s, c)


def ic_music_off(s, c):
    notes(s, c)
    for k in range(14):
        s.px(1 + k, 14 - k, hx("#e8433f"))
        s.px(2 + k, 14 - k, hx("#e8433f"))


def ic_lock(s, c):
    fill_ring(s, 8, 7, 2.2, 3.9, c, -180, 0)
    s.rect(4, 7, 2, 1, c)
    s.rect(10, 7, 2, 1, c)
    s.rect(3, 7, 10, 7, c)
    s.rect(7, 9, 2, 3, CLEAR)


def ic_gear(s, c):
    fill_ellipse(s, 8, 8, 4.8, 4.8, c)
    for k in range(8):
        a = math.radians(k * 45)
        x, y = 8 + math.cos(a) * 5.4, 8 + math.sin(a) * 5.4
        s.rect(int(x - 0.5), int(y - 0.5), 2, 2, c)
    fill_ellipse(s, 8, 8, 1.8, 1.8, CLEAR)


def ic_grid(s, c):
    for y in (2, 6, 10):
        for x in (2, 6, 10):
            s.rect(x, y, 3, 3, c)


def ic_back(s, c):
    fill_poly(s, [(1.5, 8), (7.5, 2), (7.5, 5.5), (14.5, 5.5), (14.5, 10.5), (7.5, 10.5), (7.5, 14)], c)


def ic_next(s, c):
    fill_poly(s, [(14.5, 8), (8.5, 2), (8.5, 5.5), (1.5, 5.5), (1.5, 10.5), (8.5, 10.5), (8.5, 14)], c)


def ic_clock(s, c):
    fill_ellipse(s, 8, 8, 6.2, 6.2, c)
    d = hx("#6e4321")
    s.rect(7, 4, 2, 5, d)
    s.rect(8, 7, 3, 2, d)


def ic_check(s, c):
    fill_poly(s, [(1.5, 8.5), (4, 6), (6.5, 8.5), (12, 3), (14.5, 5.5), (6.5, 13.5)], c)


def ic_shake(s, c):
    s.rect(5, 3, 6, 10, c)
    for y in (4, 7, 10):
        s.px(2, y, c)
        s.px(3, y + 1, c)
        s.px(13, y, c)
        s.px(12, y + 1, c)


def make_icons():
    draws = [ic_pause, ic_play, ic_restart, ic_home, ic_sound_on, ic_sound_off, ic_music_on,
             ic_music_off, ic_lock, ic_gear, ic_grid, ic_back, ic_next, ic_clock, ic_check, ic_shake]
    frames = [icon(d) for d in draws]
    # coloured icons
    a = apple(APPLES["red"], scale=0.86, cell=16, cx=8.0, cy=9.0)
    frames.append(a)  # 16 apple
    frames.append(make_star(16, 7.2, 3.1, True))  # 17 star full
    frames.append(make_star(16, 7.2, 3.1, False))  # 18 star empty
    save(sheet(frames, 8), os.path.join(SPRITES, "icons.png"))
    save(sheet([make_star(10, 4.6, 2.0, True), make_star(10, 4.6, 2.0, False)], 2), os.path.join(SPRITES, "stars_small.png"))
    save(sheet([make_star(32, 14.5, 6.2, True), make_star(32, 14.5, 6.2, False)], 2), os.path.join(SPRITES, "stars_big.png"))


def make_tablecloth():
    s = Spr(16, 16)
    none_ = [hx("#f6e6c4"), hx("#efdcb6")]
    one = [hx("#d8695c"), hx("#cc5d51")]
    both = [hx("#a83434"), hx("#982c2e")]
    for y in range(16):
        for x in range(16):
            k = (x < 8) + (y < 8)
            pal = [none_, one, both][k]
            v = 1 if (x + y * 3) % 4 == 0 else 0
            s.px(x, y, pal[v])
    save(s, os.path.join(BACKGROUNDS, "tablecloth.png"))


def main():
    make_apples()
    make_floor()
    make_walls()
    save(make_hole(16, 7.2), os.path.join(SPRITES, "hole.png"))
    save(make_hole(32, 14.5), os.path.join(SPRITES, "hole_big.png"))
    make_spikes()
    make_bumper()
    make_blackhole()
    make_basket()
    make_crate()
    make_ball()
    make_hub()
    make_cursor()
    make_icons()
    make_tablecloth()


if __name__ == "__main__":
    main()
