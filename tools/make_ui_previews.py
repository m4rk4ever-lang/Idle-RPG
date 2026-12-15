"""UI previews built from art that already exists (nothing is drawn by hand):

- art/ui/zones/<zone>.webp      a wide banner per dream: its sky, far, mid and ground layers
- art/ui/portraits/<mon>.webp   the idle pose of every monster and boss, trimmed
- art/ui/portraits/hero_<m|f>.webp

Run from the repo root after optimize_art.py (npm run art does both).
"""
import pathlib
import numpy as np
from PIL import Image

M = pathlib.Path('art/masters')
OUT = pathlib.Path('public/art/ui')
(OUT / 'zones').mkdir(parents=True, exist_ok=True)
(OUT / 'portraits').mkdir(parents=True, exist_ok=True)

W, H = 720, 200  # banner size (shown at ~360 x 100 css px, 2x for sharp phones)


def cover(im, w, h, anchor_y=0.5):
    s = max(w / im.width, h / im.height)
    im = im.resize((round(im.width * s), round(im.height * s)), Image.LANCZOS)
    x = (im.width - w) // 2
    y = round((im.height - h) * anchor_y)
    return im.crop((x, y, x + w, y + h))


def fit_width(im, w):
    return im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)


for sky in sorted((M / 'bg').glob('*_sky.png')):
    zone = sky.name[: -len('_sky.png')]
    canvas = cover(Image.open(sky).convert('RGBA'), W, H, 0.3)
    # far and mid show their left half (the right half is the mirrored copy), ground at the bottom
    for layer, top in [('far', 0.30), ('mid', 0.42), ('ground', 0.80)]:
        p = M / 'bg' / f'{zone}_{layer}.png'
        if not p.exists():
            continue
        im = Image.open(p).convert('RGBA')
        if layer != 'ground':
            im = im.crop((0, 0, im.width // 2, im.height))
        im = fit_width(im, W)
        canvas.alpha_composite(im, (0, round(H * top)))
    canvas.convert('RGB').save(OUT / 'zones' / f'{zone}.webp', quality=82, method=6)
    print('zone', zone)


def portrait(src, n, out, h=180):
    im = Image.open(src).convert('RGBA')
    fw = im.width // n
    im = im.crop((0, 0, fw, im.height))  # idle pose
    a = np.asarray(im)[..., 3]
    ys, xs = np.where(a > 10)
    im = im.crop((xs.min(), ys.min(), xs.max() + 1, ys.max() + 1))
    if im.height > h:
        im = im.resize((round(im.width * h / im.height), h), Image.LANCZOS)
    im.save(out, 'WEBP', quality=90, alpha_quality=95, method=6)


for p in sorted((M / 'monsters').glob('*.png')):
    strip = p.stem.endswith('_strip')
    name = p.stem[: -len('_strip')] if strip else p.stem
    portrait(p, 4 if strip else 1, OUT / 'portraits' / f'{name}.webp')
    print('portrait', name)
for look in ['m', 'f']:
    portrait(M / 'hero' / f'dreamknight_{look}_strip.png', 6, OUT / 'portraits' / f'hero_{look}.webp', h=120)
