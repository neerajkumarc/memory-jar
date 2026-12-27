"""Generate warm, cozy Memory Jar app icon & splash screen source PNGs.

Uses the real 3D rendered jar from screenshots/qa/phase3-desktop.png (1920x1080)
for an authentic studio-quality icon and splash.
"""

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "screenshots" / "qa" / "phase3-desktop.png"
OUT = ROOT / "resources"
OUT.mkdir(parents=True, exist_ok=True)


def make_radial_bg(size: int, center_rgb, edge_rgb) -> Image.Image:
    base = Image.new("RGB", (size, size), edge_rgb)
    # Build smooth low-res gradient and upscale cleanly
    small = 256
    grad = Image.new("RGB", (small, small))
    px = grad.load()
    cx = (small - 1) / 2.0
    cy = (small - 1) / 2.0
    max_d = (cx * cx + cy * cy) ** 0.5
    for y in range(small):
        for x in range(small):
            d = ((x - cx) ** 2 + (y - cy) ** 2) ** 0.5 / max_d
            t = min(1.0, max(0.0, d ** 1.35))
            r = int(center_rgb[0] * (1 - t) + edge_rgb[0] * t)
            g = int(center_rgb[1] * (1 - t) + edge_rgb[1] * t)
            b = int(center_rgb[2] * (1 - t) + edge_rgb[2] * t)
            px[x, y] = (r, g, b)
    return grad.resize((size, size), Image.Resampling.BICUBIC)


def main():
    if not SRC.exists():
        raise FileNotFoundError(f"Source screenshot not found: {SRC}")

    src = Image.open(SRC).convert("RGB")
    w, h = src.size

    # Crop a crisp square centered on the hero jar in the 1920x1080 render
    side = int(min(w, h) * 0.86)
    cx = int(w * 0.50)
    cy = int(h * 0.49)
    left = max(0, min(w - side, cx - side // 2))
    top = max(0, min(h - side, cy - side // 2))
    jar_square = src.crop((left, top, left + side, top + side))

    # 1) resources/icon-only.png (1024x1024 RGB, NO alpha for App Store)
    icon_only = jar_square.resize((1024, 1024), Image.Resampling.LANCZOS)
    icon_only.save(OUT / "icon-only.png", format="PNG", optimize=True)

    # 2) resources/icon-background.png (1024x1024 RGB warm cream/amber radial gradient)
    icon_bg = make_radial_bg(1024, (248, 240, 226), (222, 200, 174))
    icon_bg.save(OUT / "icon-background.png", format="PNG", optimize=True)

    # 3) resources/icon-foreground.png (1024x1024 RGBA safe-zone centered)
    fg_size = 660  # stays comfortably inside Android adaptive icon 66% safe zone
    fg_crop = jar_square.resize((fg_size, fg_size), Image.Resampling.LANCZOS)
    mask = Image.new("L", (fg_size, fg_size), 0)
    draw = ImageDraw.Draw(mask)
    draw.rounded_rectangle((0, 0, fg_size - 1, fg_size - 1), radius=140, fill=255)
    mask = mask.filter(ImageFilter.GaussianBlur(radius=1.5))

    icon_fg = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
    offset = (1024 - fg_size) // 2
    icon_fg.paste(fg_crop.convert("RGBA"), (offset, offset), mask)
    icon_fg.save(OUT / "icon-foreground.png", format="PNG", optimize=True)

    # 4) resources/splash.png (2732x2732 RGB warm cream #f5ede0 centered jar mark)
    splash = make_radial_bg(2732, (248, 242, 232), (235, 222, 204))
    mark_size = 680
    mark = jar_square.resize((mark_size, mark_size), Image.Resampling.LANCZOS)
    mark_mask = Image.new("L", (mark_size, mark_size), 0)
    mdraw = ImageDraw.Draw(mark_mask)
    mdraw.rounded_rectangle((0, 0, mark_size - 1, mark_size - 1), radius=148, fill=255)
    mark_mask = mark_mask.filter(ImageFilter.GaussianBlur(radius=2.0))

    sx = (2732 - mark_size) // 2
    sy = (2732 - mark_size) // 2
    splash.paste(mark, (sx, sy), mark_mask)
    splash.save(OUT / "splash.png", format="PNG", optimize=True)

    for name in ("icon-only.png", "icon-background.png", "icon-foreground.png", "splash.png"):
        p = OUT / name
        im = Image.open(p)
        print(f"{name}: {im.size[0]}x{im.size[1]} {im.mode} ({p.stat().st_size // 1024} KB)")


if __name__ == "__main__":
    main()
