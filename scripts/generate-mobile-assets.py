#!/usr/bin/env python3
"""Generate Memory Jar iOS & Android icon and splash assets from resources/ masters."""
import os
import numpy as np
from PIL import Image, ImageDraw

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RES_DIR = os.path.join(ROOT, 'resources')

ICON_ONLY = os.path.join(RES_DIR, 'icon-only.png')
ICON_BG = os.path.join(RES_DIR, 'icon-background.png')
ICON_FG = os.path.join(RES_DIR, 'icon-foreground.png')
ICON_SRC = os.path.join(RES_DIR, 'source-icon.jpg')

# Cohesive warm linen splash surface matching Memory Jar HTML boot loader (#e7dfd4 -> #ead6be)
LINEN_TOP = np.array([240.0, 233.0, 222.0], dtype=np.float32)
LINEN_BOT = np.array([228.0, 215.0, 198.0], dtype=np.float32)

# Approved lighter-peach icon surface
PEACH_TOP = np.array([253.0, 245.0, 239.0], dtype=np.float32)
PEACH_BOT = np.array([246.0, 224.0, 211.0], dtype=np.float32)
PEACH_SURFACE = np.array([233.0, 207.0, 191.0], dtype=np.float32)


def make_linen_canvas(width, height):
    """Build a subtle warm-linen gradient matching the app boot loader."""
    t = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]
    grad = LINEN_TOP[None, :] * (1.0 - t) + LINEN_BOT[None, :] * t
    arr = np.repeat(grad[:, None, :], width, axis=1)
    return Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGB')


def make_peach_canvas(width, height):
    """Build the approved lighter-peach icon background with surface tint and glow."""
    x = np.linspace(0.0, 1.0, width, dtype=np.float32)[None, :]
    y = np.linspace(0.0, 1.0, height, dtype=np.float32)[:, None]

    base = PEACH_TOP[None, None, :] * (1.0 - y[..., None]) + PEACH_BOT[None, None, :] * y[..., None]
    surf = 1.0 / (1.0 + np.exp(-(y - 0.775) * 20.0))
    arr = base * (1.0 - surf[..., None]) + PEACH_SURFACE[None, None, :] * surf[..., None]
    glow = np.exp(-(((x - 0.5) / 0.6) ** 2 + ((y - 0.45) / 0.55) ** 2)) * 0.07
    arr = arr * (1.0 - glow[..., None]) + 255.0 * glow[..., None]
    return Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGB')


def extract_shadow_free_jar(fg_img):
    """Remove the detached ground shadow below the glass bottom contour and crop to alpha bbox.

    Returns (cropped_mark, bbox) where bbox is the crop box on the 1024x1024 canvas so the
    mark can be restored at its original alignment for Android adaptive foreground icons.
    """
    if fg_img.size != (1024, 1024):
        fg_img = fg_img.resize((1024, 1024), Image.LANCZOS)
    arr = np.asarray(fg_img.convert('RGBA'), dtype=np.float32).copy()
    h, w = arr.shape[:2]
    x = np.arange(w, dtype=np.float32)[None, :]
    y = np.arange(h, dtype=np.float32)[:, None]

    cx, cy, rx, ry = 536.0, 748.0, 192.0, 38.0
    term = np.clip(1.0 - ((x - cx) / rx) ** 2, 0.0, 1.0)
    yb = cy + ry * np.sqrt(term)
    fade = np.clip((yb + 4.0 - y) / 8.0, 0.0, 1.0)
    arr[:, :, 3] *= fade

    clean = Image.fromarray(np.clip(np.rint(arr), 0, 255).astype(np.uint8), 'RGBA')
    bbox = clean.split()[3].point(lambda a: 255 if a > 0 else 0).getbbox()
    if bbox is None:
        return clean, (0, 0, 1024, 1024)
    return clean.crop(bbox), bbox


def build_peach_icon(jar_mark):
    """Compose the 1024x1024 peach icon with the shadow-free jar mark."""
    canvas = make_peach_canvas(1024, 1024)
    jw, jh = jar_mark.size
    target_h = 755
    scale = target_h / float(jh)
    nw, nh = max(1, int(round(jw * scale))), max(1, int(round(jh * scale)))
    scaled = jar_mark.resize((nw, nh), Image.LANCZOS)
    ox = (1024 - nw) // 2
    oy = 105
    canvas.paste(scaled, (ox, oy), scaled)
    return canvas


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
    icon_fg = Image.open(ICON_FG).convert('RGBA')
    jar_mark, jar_bbox = extract_shadow_free_jar(icon_fg)

    # Build peach master icon and background from scratch (deterministic)
    icon_bg = make_peach_canvas(1024, 1024)
    icon_bg.save(ICON_BG, 'PNG', optimize=True)
    icon_full = build_peach_icon(jar_mark)
    icon_full.save(ICON_ONLY, 'PNG', optimize=True)
    icon_full.save(ICON_SRC, 'JPEG', quality=95)

    # Shadow-free Android foreground restored to original coordinates on 1024 canvas
    foreground_clean = Image.new('RGBA', (1024, 1024), (0, 0, 0, 0))
    foreground_clean.paste(jar_mark, (jar_bbox[0], jar_bbox[1]))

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
                foreground_clean.resize((ew, eh), Image.LANCZOS).save(path, 'PNG', optimize=True)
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
