#!/usr/bin/env python3
"""Generate Memory Jar iOS & Android icon and splash assets from resources/ masters."""
import os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES_DIR = os.path.join(ROOT, 'resources')

ICON_ONLY = os.path.join(RES_DIR, 'icon-only.png')
ICON_FG = os.path.join(RES_DIR, 'icon-foreground.png')
ICON_SRC = os.path.join(RES_DIR, 'source-icon.jpg')

# Cohesive warm linen splash surface matching Memory Jar HTML boot loader (#e7dfd4 -> #ead6be)
LINEN_TOP = np.array([240.0, 233.0, 222.0], dtype=np.float32)
LINEN_BOT = np.array([228.0, 215.0, 198.0], dtype=np.float32)


def make_linen_canvas(width, height):
    """Build a subtle warm-linen gradient matching the app boot loader."""
    t = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    grad = LINEN_TOP[None, :] * (1.0 - t) + LINEN_BOT[None, :] * t
    arr = np.repeat(grad[:, None, :], width, axis=1)
    return Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGB')


def extract_jar_mark(fg_img):
    """Crop the transparent jar mark including full soft shadow fade-out (no clipped edge)."""
    alpha = fg_img.split()[3]
    bbox = alpha.point(lambda a: 255 if a > 0 else 0).getbbox()
    if bbox is None:
        return fg_img
    return fg_img.crop(bbox)


def build_splash(width, height, jar_mark, frac):
    """Center the crisp standalone jar mark on warm linen with generous breathing room."""
    canvas = make_linen_canvas(width, height)
    jw, jh = jar_mark.size
    target_h = int(round(min(width, height) * frac))
    scale = target_h / float(jh)
    nw, nh = max(1, int(round(jw * scale))), max(1, int(round(jh * scale)))
    scaled = jar_mark.resize((nw, nh), Image.LANCZOS)
    ox = (width - nw) // 2
    oy = (height - nh) // 2
    canvas.paste(scaled, (ox, oy), scaled)
    return canvas


def main():
    if os.path.exists(ICON_ONLY):
        icon_full = Image.open(ICON_ONLY).convert('RGB')
    else:
        icon_full = Image.open(ICON_SRC).convert('RGB')
    if icon_full.size != (1024, 1024):
        icon_full = icon_full.resize((1024, 1024), Image.LANCZOS)
        icon_full.save(ICON_ONLY, 'PNG', optimize=True)

    icon_fg = Image.open(ICON_FG).convert('RGBA')
    jar_mark = extract_jar_mark(icon_fg)

    # Master splash (2732x2732 RGB — ~26% height fits iPhone & iPad cleanly under aspectFill)
    splash = build_splash(2732, 2732, jar_mark, frac=0.26)
    splash.save(os.path.join(RES_DIR, 'splash.png'), 'PNG', optimize=True)

    # Install iOS Assets.xcassets
    ios_icon = os.path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
    icon_full.save(ios_icon, 'PNG', optimize=True)
    for name in ('splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png'):
        splash.save(os.path.join(ROOT, 'ios/App/App/Assets.xcassets/Splash.imageset', name), 'PNG', optimize=True)

    # Install Android mipmap-* & drawable*
    android_res = os.path.join(ROOT, 'android/app/src/main/res')
    for root_dir, _, files in os.walk(android_res):
        for fname in files:
            if not fname.endswith('.png'):
                continue
            path = os.path.join(root_dir, fname)
            with Image.open(path) as existing:
                ew, eh = existing.size
            if fname == 'ic_launcher.png':
                icon_full.resize((ew, eh), Image.LANCZOS).save(path, 'PNG', optimize=True)
            elif fname == 'ic_launcher_foreground.png':
                icon_fg.resize((ew, eh), Image.LANCZOS).save(path, 'PNG', optimize=True)
            elif fname == 'ic_launcher_round.png':
                base = icon_full.resize((ew, eh), Image.LANCZOS).convert('RGBA')
                mask = Image.new('L', (ew * 4, eh * 4), 0)
                ImageDraw.Draw(mask).ellipse([0, 0, ew * 4 - 1, eh * 4 - 1], fill=255)
                mask = mask.resize((ew, eh), Image.LANCZOS)
                out = Image.new('RGBA', (ew, eh), (0, 0, 0, 0))
                out.paste(base, (0, 0), mask)
                out.save(path, 'PNG', optimize=True)
            elif fname == 'splash.png':
                frac = 0.44 if ew > eh else 0.36
                build_splash(ew, eh, jar_mark, frac=frac).save(path, 'PNG', optimize=True)

    print('Updated all iOS and Android icon/splash assets cleanly.')


if __name__ == '__main__':
    main()
