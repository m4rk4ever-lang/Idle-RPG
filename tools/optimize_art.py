"""Build the game's art from the full-size masters: art/masters/**.png|jpg -> public/art/**.webp

Masters stay at the resolution the art came in. The game gets WebP at the size it is
actually drawn on the 720 px wide battle canvas (plus a little headroom for crispness),
which keeps the download and GPU memory small. Run from the repo root: npm run art
"""
import pathlib
import re
from PIL import Image

SRC = pathlib.Path('art/masters')
OUT = pathlib.Path('public/art')

# max frame height per kind (battle canvas px * ~1.3)
BOSSES = {'grand_fluff', 'queen_gumdrop', 'general_tinbucket', 'brom_boss', 'captain_crinkle', 'sea_moon', 'old_rust', 'moira'}
FRAMES = {'hero': 6, 'monsters': 4}


def frames_of(path: pathlib.Path) -> int:
    return FRAMES.get(path.parent.name, 1) if path.stem.endswith('_strip') else 1


def max_height(path: pathlib.Path) -> int | None:
    kind, name = path.parent.name, re.sub(r'_strip$', '', path.stem)
    if kind == 'hero':
        return 240
    if kind == 'monsters':
        return 360 if name in BOSSES else 240
    if kind == 'companions':
        return 220
    if kind == 'fx':
        return 200
    return None  # backgrounds, UI: keep their size


def resize_strip(im: Image.Image, n: int, h: int) -> Image.Image:
    fw = im.width // n
    nw = round(fw * h / im.height)
    out = Image.new(im.mode, (nw * n, h))
    for i in range(n):
        out.paste(im.crop((i * fw, 0, (i + 1) * fw, im.height)).resize((nw, h), Image.LANCZOS), (i * nw, 0))
    return out


before = after = 0
for src in sorted(SRC.rglob('*')):
    if src.suffix.lower() not in ('.png', '.jpg', '.jpeg'):
        continue
    dst = OUT / src.relative_to(SRC).with_suffix('.webp')
    dst.parent.mkdir(parents=True, exist_ok=True)
    im = Image.open(src)
    im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
    h = max_height(src)
    if h and im.height > h:
        im = resize_strip(im, frames_of(src), h)
    opaque = im.mode == 'RGB'
    im.save(dst, 'WEBP', quality=84 if opaque else 90, alpha_quality=95, method=6)
    before += src.stat().st_size
    after += dst.stat().st_size
print(f'masters {before / 1e6:.1f} MB -> game {after / 1e6:.1f} MB')
