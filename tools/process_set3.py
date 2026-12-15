"""Toy Attic background, menu icons, UI kit, logo, intro panels, title and welcome-back art.

Run from tools/: python3 process_set3.py
"""
import numpy as np
from PIL import Image
from scipy import ndimage
from artlib import load_rgb, remove_background, segments, trim, save

SRC = '../art/source'
OUT = '../art/masters'
WHITE = np.array([255.0, 255.0, 255.0])

# --- Toy Attic background: sky, far, mid, ground (bands found by scanning the sheet)
bg = load_rgb(f'{SRC}/bg_toy_attic_layers.jpg')
pre = f'{OUT}/bg/toy_attic'
Image.fromarray(bg[70:306, 2:-2].astype(np.uint8)).save(f'{pre}_sky.png', optimize=True)


def layer(y0, y1, name, mirror):
    band = bg[y0:y1, 2:-2]
    padded = np.vstack([np.full((4, band.shape[1], 3), 255.0), band])
    rgba, _ = remove_background(padded, bg=WHITE, tol=14)
    rgba = rgba[4:]
    if mirror:
        rgba = np.hstack([rgba, rgba[:, ::-1]])
    save(rgba, f'{pre}_{name}.png')
    print('bg', name, rgba.shape[1], rgba.shape[0])


layer(436, 658, 'far', mirror=True)
layer(764, 1014, 'mid', mirror=True)
layer(1164, 1292, 'ground', mirror=False)


# --- menu icons: 3 columns x 4 rows, label under each icon
menu = load_rgb(f'{SRC}/menu_icons.jpg')
rows = [(146, 302), (364, 520), (581, 738), (800, 955)]
cols = [(0, 341), (341, 683), (683, 1024)]
names = [['settings', 'music', 'sound'], ['notifications', 'backup', 'info'],
         ['close', 'back', 'lock'], ['moon_gift', 'party', 'forge']]
for r, (y0, y1) in enumerate(rows):
    for c, (x0, x1) in enumerate(cols):
        rgba, _ = remove_background(menu[y0:y1, x0:x1], bg=WHITE, tol=18)
        out = trim(rgba, pad=2)
        img = Image.fromarray(out)
        img.thumbnail((128, 128), Image.LANCZOS)
        img.save(f'{OUT}/ui/menu/{names[r][c]}.png', optimize=True)
        print('menu', names[r][c], img.size)


# --- UI kit: cut every piece by its bounding box
kit = load_rgb(f'{SRC}/ui_kit.jpg')


def piece(x, y, w, h, name, pad=3, tol=16):
    crop = kit[y - pad:y + h + pad, x - pad:x + w + pad]
    rgba, _ = remove_background(crop, bg=WHITE, tol=tol)
    out = trim(rgba, pad=0)
    save(out, f'{OUT}/ui/kit/{name}.png')
    print('kit', name, out.shape[1], out.shape[0])
    return out


piece(50, 232, 143, 75, 'button')
piece(210, 232, 143, 75, 'button_pressed')
piece(370, 232, 143, 74, 'button_disabled')
piece(563, 166, 410, 221, 'panel')
for i, rid in enumerate(['common', 'rare', 'epic', 'lucid', 'nightmare']):
    piece(62 + 194 * i, 718, 124, 125, f'frame_{rid}')
piece(322, 890, 380, 78, 'banner')  # label text starts at y 973

# tabs stand on a shared baseline: cut just above it, then split by columns
tabs = kit[468:547, 46:520]
rgba, _ = remove_background(np.vstack([np.full((4, tabs.shape[1], 3), 255.0), tabs]), bg=WHITE, tol=16)
rgba = rgba[4:]
spans = segments(rgba[-12:, :, 3].max(axis=0) > 40, min_gap=4, min_len=40)
assert len(spans) == 3, spans
for (a, b), name in zip(spans, ['tab_active', 'tab', 'tab_2']):
    if name == 'tab_2':
        continue
    out = trim(rgba[:, a:b], pad=0)
    save(out, f'{OUT}/ui/kit/{name}.png')
    print('kit', name, out.shape[1], out.shape[0])

# bars have a 60 % fill baked in: build an empty frame from the right (empty) part, mirrored
bar = remove_background(kit[470:512, 558:978], bg=WHITE, tol=16)[0]
bar = trim(bar, pad=0)
right = bar[:, int(bar.shape[1] * 0.62):]
frame = np.hstack([right[:, ::-1], right])
save(frame, f'{OUT}/ui/kit/bar_frame.png')
print('kit bar_frame', frame.shape[1], frame.shape[0])


# --- logo emblem (no text yet)
logo = load_rgb(f'{SRC}/logo_emblem.jpg')
rgba, _ = remove_background(logo[130:900, 130:895], bg=WHITE, tol=14)
img = Image.fromarray(trim(rgba, pad=2))
img.thumbnail((420, 420), Image.LANCZOS)
img.save(f'{OUT}/ui/logo.png', optimize=True)
print('logo', img.size)

# --- intro story: three square panels
story = Image.open(f'{SRC}/intro_story.jpg').convert('RGB')
for i, (x0, x1) in enumerate([(25, 492), (513, 980), (1001, 1468)], start=1):
    p = story.crop((x0 + 3, 90, x1 - 3, 550))
    p.save(f'{OUT}/ui/intro_{i}.jpg', quality=86)
    print('intro', i, p.size)

# --- full-screen illustrations
Image.open(f'{SRC}/start_bg.jpg').convert('RGB').save(f'{OUT}/ui/title_bg.jpg', quality=85)
Image.open(f'{SRC}/welcome_back.jpg').convert('RGB').resize((540, 720), Image.LANCZOS).save(f'{OUT}/ui/welcome_back.jpg', quality=85)
print('title_bg, welcome_back done')
