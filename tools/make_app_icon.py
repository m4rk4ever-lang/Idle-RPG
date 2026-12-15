"""Android launcher icons and splash screens from the logo emblem (art/masters/ui/logo.png).

Run from the repo root: python3 tools/make_app_icon.py
"""
import pathlib
from PIL import Image, ImageDraw

RES = pathlib.Path('android/app/src/main/res')
NIGHT_TOP, NIGHT_BOTTOM = (74, 63, 143), (40, 30, 82)  # the game's indigo/plum
logo = Image.open('art/masters/ui/logo.png').convert('RGBA')
DENS = {'mdpi': 1, 'hdpi': 1.5, 'xhdpi': 2, 'xxhdpi': 3, 'xxxhdpi': 4}


def night(w, h):
    """Vertical indigo-to-plum gradient with a soft glow behind the emblem."""
    bg = Image.new('RGBA', (w, h))
    px = bg.load()
    for y in range(h):
        t = y / max(1, h - 1)
        c = tuple(round(a + (b - a) * t) for a, b in zip(NIGHT_TOP, NIGHT_BOTTOM))
        for x in range(w):
            px[x, y] = c + (255,)
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    r = min(w, h) * 0.36
    ImageDraw.Draw(glow).ellipse((w / 2 - r, h / 2 - r, w / 2 + r, h / 2 + r), fill=(255, 226, 150, 70))
    from PIL import ImageFilter
    return Image.alpha_composite(bg, glow.filter(ImageFilter.GaussianBlur(min(w, h) * 0.08)))


def place(canvas, frac):
    s = round(min(canvas.size) * frac)
    em = logo.copy()
    em.thumbnail((s, s), Image.LANCZOS)
    canvas.alpha_composite(em, ((canvas.width - em.width) // 2, (canvas.height - em.height) // 2))
    return canvas


def mask(im, round_):
    m = Image.new('L', im.size, 0)
    d = ImageDraw.Draw(m)
    w, h = im.size
    if round_:
        d.ellipse((0, 0, w - 1, h - 1), fill=255)
    else:
        d.rounded_rectangle((0, 0, w - 1, h - 1), radius=w * 0.22, fill=255)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(im, (0, 0), m)
    return out


for name, k in DENS.items():
    d = RES / f'mipmap-{name}'
    s = round(48 * k)
    full = place(night(s * 4, s * 4), 0.86).resize((s, s), Image.LANCZOS)
    mask(full, False).save(d / 'ic_launcher.png')
    mask(full, True).save(d / 'ic_launcher_round.png')
    # adaptive foreground: 108 dp canvas, the launcher shows the inner ~66 dp
    fg = Image.new('RGBA', (round(108 * k), round(108 * k)), (0, 0, 0, 0))
    place(fg, 0.62).save(d / 'ic_launcher_foreground.png')
    night(round(108 * k), round(108 * k)).convert('RGB').save(RES / f'mipmap-{name}' / 'ic_launcher_background.png')

# adaptive icons use the gradient as background instead of the flat white colour
for f in ['ic_launcher.xml', 'ic_launcher_round.xml']:
    p = RES / 'mipmap-anydpi-v26' / f
    if p.exists():
        p.write_text(p.read_text().replace('@color/ic_launcher_background', '@mipmap/ic_launcher_background'))

# splash screens: keep each file's size, night sky with the emblem in the middle
for p in RES.glob('drawable*/splash.png'):
    w, h = Image.open(p).size
    place(night(w, h), 0.42).convert('RGB').save(p)
print('icons and splash done')
