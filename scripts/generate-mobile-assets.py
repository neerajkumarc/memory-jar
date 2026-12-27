#!/usr/bin/env python3
"""Generate borderless Memory Jar app icons & splash screens from resources/source-icon.jpg."""
import os
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SRC_PATH = os.path.join(ROOT, 'resources', 'source-icon.jpg')
RES_OUT = os.path.join(ROOT, 'resources')

src = Image.open(SRC_PATH).convert('RGB')
arr = np.array(src, dtype=np.float32)
h, w, _ = arr.shape

# Exact vertical warm-cream gradient sampled from inside the source squircle
top_rgb = np.median(arr[180:220, 400:850].reshape(-1, 3), axis=0)
mid_rgb = np.median(arr[580:640, 210:255].reshape(-1, 3), axis=0)
bot_rgb = np.median(arr[1010:1050, 400:850].reshape(-1, 3), axis=0)


def make_gradient(size_w, size_h):
    t = np.linspace(0.0, 1.0, size_h, dtype=np.float32)[:, None]
    out = np.where(
        t < 0.5,
        top_rgb[None, :] * (1 - t * 2) + mid_rgb[None, :] * (t * 2),
        mid_rgb[None, :] * (1 - (t - 0.5) * 2) + bot_rgb[None, :] * ((t - 0.5) * 2),
    )
    img_arr = np.repeat(out[:, None, :], size_w, axis=1)
    return Image.fromarray(np.clip(img_arr, 0, 255).astype(np.uint8), 'RGB')


# Blend out the outer mockup shadow & rounded corners cleanly into the cream gradient
mask = Image.new('L', (w, h), 0)
ImageDraw.Draw(mask).rounded_rectangle([206, 174, 1048, 1046], radius=220, fill=255)
mask = mask.filter(ImageFilter.GaussianBlur(radius=16))
blended = Image.composite(src, make_gradient(w, h), mask)

x0, y0, x1, y1 = 198, 164, 1056, 1056
side = max(x1 - x0, y1 - y0)
cx, cy = (x0 + x1) // 2, (y0 + y1) // 2
icon_full = blended.crop((cx - side // 2, cy - side // 2, cx + side // 2, cy + side // 2)).resize((1024, 1024), Image.LANCZOS)
icon_full.save(os.path.join(RES_OUT, 'icon-only.png'), 'PNG')

# Seamless gradient background matching icon_full
icon_bg = make_gradient(1024, 1024)
icon_bg.save(os.path.join(RES_OUT, 'icon-background.png'), 'PNG')

# Android adaptive foreground: jar comfortably inside 66% safe zone on seamless matching cream (NO dark halo!)
icon_fg = icon_bg.copy()
fg_inner = icon_full.resize((680, 680), Image.LANCZOS)
fg_alpha = Image.new('L', (680, 680), 0)
ImageDraw.Draw(fg_alpha).rounded_rectangle([14, 14, 666, 666], radius=340, fill=255)
fg_alpha = fg_alpha.filter(ImageFilter.GaussianBlur(radius=28))
icon_fg.paste(fg_inner, ((1024 - 680) // 2, (1024 - 680) // 2), fg_alpha)
icon_fg.save(os.path.join(RES_OUT, 'icon-foreground.png'), 'PNG')

# Splash (2732x2732 RGB): jar seamlessly floating on warm cream gradient with zero border
splash = make_gradient(2732, 2732)
jar_size = 760
jar_sq = icon_full.resize((jar_size, jar_size), Image.LANCZOS)
s_alpha = Image.new('L', (jar_size, jar_size), 0)
ImageDraw.Draw(s_alpha).rounded_rectangle([16, 16, jar_size - 16, jar_size - 16], radius=jar_size // 2, fill=255)
s_alpha = s_alpha.filter(ImageFilter.GaussianBlur(radius=42))
splash.paste(jar_sq, ((2732 - jar_size) // 2, (2732 - jar_size) // 2), s_alpha)
splash.save(os.path.join(RES_OUT, 'splash.png'), 'PNG')

# Install into iOS Assets.xcassets
ios_icon = os.path.join(ROOT, 'ios/App/App/Assets.xcassets/AppIcon.appiconset/AppIcon-512@2x.png')
icon_full.save(ios_icon, 'PNG')
for name in ['splash-2732x2732.png', 'splash-2732x2732-1.png', 'splash-2732x2732-2.png']:
    splash.save(os.path.join(ROOT, f'ios/App/App/Assets.xcassets/Splash.imageset/{name}'), 'PNG')

# Install into Android mipmap-* & drawable*
res_dir = os.path.join(ROOT, 'android/app/src/main/res')
for root_dir, _, files in os.walk(res_dir):
    for f in files:
        if not f.endswith('.png'):
            continue
        p = os.path.join(root_dir, f)
        with Image.open(p) as existing:
            ew, eh = existing.size
        if f == 'ic_launcher.png':
            icon_full.resize((ew, eh), Image.LANCZOS).save(p, 'PNG')
        elif f == 'ic_launcher_foreground.png':
            icon_fg.resize((ew, eh), Image.LANCZOS).save(p, 'PNG')
        elif f == 'ic_launcher_round.png':
            base = icon_full.resize((ew, eh), Image.LANCZOS).convert('RGBA')
            rm = Image.new('L', (ew, eh), 0)
            ImageDraw.Draw(rm).ellipse([0, 0, ew - 1, eh - 1], fill=255)
            out = Image.new('RGBA', (ew, eh), (0, 0, 0, 0))
            out.paste(base, (0, 0), rm)
            out.save(p, 'PNG')
        elif f == 'splash.png':
            sp = make_gradient(ew, eh)
            ms = int(min(ew, eh) * 0.42)
            js = icon_full.resize((ms, ms), Image.LANCZOS)
            sa = Image.new('L', (ms, ms), 0)
            ImageDraw.Draw(sa).rounded_rectangle([8, 8, ms - 8, ms - 8], radius=ms // 2, fill=255)
            sa = sa.filter(ImageFilter.GaussianBlur(radius=max(6, ms // 18)))
            sp.paste(js, ((ew - ms) // 2, (eh - ms) // 2), sa)
            sp.save(p, 'PNG')

print('Updated all iOS and Android icon/splash assets cleanly.')
