#!/usr/bin/env python3
"""Generate the PWA icons as PNG files using only the Python standard library.

The icon is a retro Championship Manager style badge: dark green pitch stripes,
a golden ring and a black-and-white football.
"""

import math
import os
import struct
import zlib

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, "public", "icons")


def clamp_byte(value: float) -> int:
    return max(0, min(255, int(round(value))))


def write_png(path: str, width: int, height: int, rows: list[list[tuple[int, int, int, int]]]) -> None:
    raw = bytearray()
    for row in rows:
        raw.append(0)
        for r, g, b, a in row:
            raw.extend((r, g, b, a))

    def chunk(tag: bytes, data: bytes) -> bytes:
        body = struct.pack(">I", len(data)) + tag + data
        return body + struct.pack(">I", zlib.crc32(tag + data) & 0xFFFFFFFF)

    header = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = (
        b"\x89PNG\r\n\x1a\n"
        + chunk(b"IHDR", header)
        + chunk(b"IDAT", zlib.compress(bytes(raw), 9))
        + chunk(b"IEND", b"")
    )
    with open(path, "wb") as handle:
        handle.write(png)


def pentagon(cx: float, cy: float, radius: float, rotation_deg: float):
    points = []
    for i in range(5):
        angle = math.radians(rotation_deg + i * 72)
        points.append((cx + radius * math.cos(angle), cy + radius * math.sin(angle)))
    xs = [p[0] for p in points]
    ys = [p[1] for p in points]
    return points, (min(xs), min(ys), max(xs), max(ys))


def in_polygon(x: float, y: float, poly) -> bool:
    inside = False
    count = len(poly)
    j = count - 1
    for i in range(count):
        xi, yi = poly[i]
        xj, yj = poly[j]
        if ((yi > y) != (yj > y)) and (x < (xj - xi) * (y - yi) / (yj - yi) + xi):
            inside = not inside
        j = i
    return inside


def lerp(a: float, b: float, t: float) -> float:
    return a + (b - a) * t


def render_icon(size: int, ball_scale: float = 1.0, supersample: int = 2):
    big = size * supersample
    center = big / 2.0
    ball_radius = 0.29 * big * ball_scale
    ring_outer = ball_radius * 1.16
    ring_inner = ring_outer - ball_radius * 0.10
    outline_outer = ring_outer + ball_radius * 0.055

    # Patches: one central pentagon plus five outer pentagons clipped by the ball.
    patches = []
    patches.append(pentagon(center, center, ball_radius * 0.34, -90))
    for k in range(5):
        angle_deg = -90 + 36 + k * 72
        angle = math.radians(angle_deg)
        px = center + ball_radius * 0.84 * math.cos(angle)
        py = center + ball_radius * 0.84 * math.sin(angle)
        patches.append(pentagon(px, py, ball_radius * 0.36, angle_deg + 180))

    pixels = [[(0, 0, 0, 255) for _ in range(big)] for _ in range(big)]

    for py in range(big):
        ty = py / (big - 1)
        # Vertical gradient: #4a7736 -> #2c5122 -> #244519
        if ty < 0.55:
            local = ty / 0.55
            base_r = lerp(74, 44, local)
            base_g = lerp(119, 81, local)
            base_b = lerp(54, 34, local)
        else:
            local = (ty - 0.55) / 0.45
            base_r = lerp(44, 36, local)
            base_g = lerp(81, 69, local)
            base_b = lerp(34, 25, local)
        stripe = int(py * 24 / big) % 2 == 0
        row = pixels[py]
        for px in range(big):
            r, g, b = base_r, base_g, base_b
            if stripe:
                r += 5
                g += 8
                b += 4
            dx = px - center
            dy = py - center
            dist = math.hypot(dx, dy)

            if dist <= outline_outer:
                if dist > ring_outer:
                    r, g, b = 22, 39, 14
                elif dist > ring_inner:
                    # Gold ring with a light top and dark bottom.
                    shade = (dy / ring_outer + 1.0) / 2.0
                    r = lerp(255, 200, shade)
                    g = lerp(233, 150, shade)
                    b = lerp(120, 30, shade)
                    if dist < ring_inner + ball_radius * 0.03:
                        r += 20
                        g += 20
                        b += 15
                else:
                    t = dist / ball_radius
                    if t > 0.935:
                        r, g, b = 20, 34, 14
                    else:
                        # Ball shading: bright top-left, slightly darker edge.
                        light = 1.0 - 0.10 * t - 0.06 * max(0.0, (dx + dy) / (ball_radius * 2))
                        r = clamp_byte(250 * light)
                        g = clamp_byte(252 * light)
                        b = clamp_byte(242 * light)
                        for poly, (min_x, min_y, max_x, max_y) in patches:
                            if min_x <= px <= max_x and min_y <= py <= max_y:
                                if in_polygon(px, py, poly):
                                    r, g, b = 27, 42, 20
                                    break
            row[px] = (clamp_byte(r), clamp_byte(g), clamp_byte(b), 255)

    if supersample == 1:
        return size, size, pixels

    out = []
    factor = supersample * supersample
    for y in range(size):
        row = []
        for x in range(size):
            ar = ag = ab = 0
            for sy in range(supersample):
                src = pixels[y * supersample + sy]
                for sx in range(supersample):
                    pr, pg, pb, _ = src[x * supersample + sx]
                    ar += pr
                    ag += pg
                    ab += pb
            row.append((ar // factor, ag // factor, ab // factor, 255))
        out.append(row)
    return size, size, out


def main() -> None:
    os.makedirs(OUT_DIR, exist_ok=True)
    targets = [
        ("icon-192.png", 192, 1.0, 3),
        ("icon-512.png", 512, 1.0, 2),
        ("icon-maskable-512.png", 512, 0.8, 2),
        ("apple-touch-icon.png", 180, 0.95, 3),
    ]
    for name, size, scale, supersample in targets:
        width, height, rows = render_icon(size, scale, supersample)
        path = os.path.join(OUT_DIR, name)
        write_png(path, width, height, rows)
        print(f"wrote {os.path.relpath(path, ROOT)} ({width}x{height})")


if __name__ == "__main__":
    main()
