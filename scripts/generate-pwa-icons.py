#!/usr/bin/env python3
"""Generate the app icons from scripts/assets/icon-source.jpg with Pillow.

The source is a crowned football badge on a green sunburst. The white corners
outside the rounded frame are replaced by the dark green background, and the
maskable icon keeps the safe padding required by Android.
"""

import os

from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCE = os.path.join(ROOT, "scripts", "assets", "icon-source.jpg")
ICONS_DIR = os.path.join(ROOT, "public", "icons")
PUBLIC_DIR = os.path.join(ROOT, "public")
BACKGROUND = (12, 42, 22, 255)


def rounded_icon(source: Image.Image, size: int) -> Image.Image:
    image = source.resize((size, size), Image.LANCZOS).convert("RGBA")
    inset = max(1, int(round(size * 0.012)))
    radius = int(round(size * 0.215))
    mask = Image.new("L", (size, size), 0)
    ImageDraw.Draw(mask).rounded_rectangle(
        (inset, inset, size - 1 - inset, size - 1 - inset), radius=radius, fill=255
    )
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    canvas.paste(image, (0, 0), mask)
    return canvas


def maskable_icon(source: Image.Image, size: int) -> Image.Image:
    inner = rounded_icon(source, int(round(size * 0.8)))
    canvas = Image.new("RGBA", (size, size), BACKGROUND)
    offset = (size - inner.width) // 2
    canvas.paste(inner, (offset, offset), inner)
    return canvas


def main() -> None:
    if not os.path.exists(SOURCE):
        raise SystemExit(f"missing source icon: {SOURCE}")
    source = Image.open(SOURCE)
    os.makedirs(ICONS_DIR, exist_ok=True)
    targets = [
        (os.path.join(ICONS_DIR, "icon-192.png"), 192, False),
        (os.path.join(ICONS_DIR, "icon-512.png"), 512, False),
        (os.path.join(ICONS_DIR, "icon-maskable-512.png"), 512, True),
        (os.path.join(ICONS_DIR, "apple-touch-icon.png"), 180, False),
        (os.path.join(PUBLIC_DIR, "openfootmanager_icon.png"), 32, False),
    ]
    for path, size, maskable in targets:
        icon = maskable_icon(source, size) if maskable else rounded_icon(source, size)
        icon.save(path, "PNG", optimize=True)
        print(f"wrote {os.path.relpath(path, ROOT)} ({size}x{size})")


if __name__ == "__main__":
    main()
