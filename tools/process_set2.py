"""Zone 2 monsters, FX sheet, UI icons and the Peppermint Woods background."""
import numpy as np
from PIL import Image
from artlib import load_rgb, remove_background, segments, trim, save

SRC = '../art/source'
OUT = '../art/masters'
WHITE = np.array([255.0, 255.0, 255.0])


def color_to_alpha(rgb):
    """GIMP-style white-to-alpha: keeps soft glows of effects as semi-transparency."""
    a = np.clip((255.0 - rgb).max(axis=2) / 255.0, 0, 1)
    a = np.where(a < 0.04, 0, a)
    a3 = np.clip(a, 1e-3, 1)[..., None]
    col = np.clip((rgb - (1 - a3) * 255.0) / a3, 0, 255)
    return np.dstack([col, a * 255]).astype(np.uint8)


# --- zone 2 monsters (single images inside framed panels)
mons = load_rgb(f'{SRC}/peppermint_monsters.jpg')
for name, (x0, x1) in {'licorice_snake': (40, 432), 'queen_gumdrop': (912, 1306)}.items():
    crop = mons[190:676, x0:x1]
    rgba, _ = remove_background(crop, bg=WHITE, tol=20)
    out = trim(rgba)
    save(out, f'{OUT}/monsters/{name}.png')
    print(name, out.shape[1], out.shape[0])

# --- FX: 2 columns x 3 rows
fx = load_rgb(f'{SRC}/fx_sheet.jpg')
rows = [(140, 375), (440, 656), (716, 958)]
names = [['slash', 'wave'], ['hit', 'poof'], ['levelup', 'crit']]
for r, (y0, y1) in enumerate(rows):
    for c, (x0, x1) in enumerate([(0, 512), (512, 1024)]):
        rgba, _ = remove_background(fx[y0:y1, x0:x1], bg=WHITE, tol=10)
        out = trim(rgba, pad=2)
        save(out, f'{OUT}/fx/{names[r][c]}.png')
        print('fx', names[r][c], out.shape[1], out.shape[0])

# --- UI icons: framed tiles in one row
ui = load_rgb(f'{SRC}/ui_icons.jpg')
y0, y1 = 216, 438
row = np.abs(ui[y0:y1] - WHITE).max(axis=2) > 40
cols = segments(row.mean(axis=0) > 0.3, min_gap=6, min_len=60)
names = ['dreamdust', 'skill_dreamsteel_strike', 'skill_somnic_wave', 'passive_moonforged_plate', 'xp', 'boss']
assert len(cols) == len(names), cols
for (a, b), name in zip(cols, names):
    rgba, _ = remove_background(ui[y0:y1, a:b], bg=WHITE, tol=18)
    out = trim(rgba, pad=1)
    save(out, f'{OUT}/ui/{name}.png')
    print('ui', name, out.shape[1], out.shape[0])

# --- Peppermint Woods background: sky, far, mid, ground
bg = load_rgb(f'{SRC}/bg_peppermint_woods_layers.jpg')
pre = f'{OUT}/bg/peppermint_woods'
Image.fromarray(bg[70:305, 2:-2].astype(np.uint8)).save(f'{pre}_sky.png', optimize=True)


def layer(y0, y1, name, mirror):
    band = bg[y0:y1, 2:-2]
    padded = np.vstack([np.full((4, band.shape[1], 3), 255.0), band])
    rgba, _ = remove_background(padded, bg=WHITE, tol=14)
    rgba = rgba[4:]
    if mirror:
        rgba = np.hstack([rgba, rgba[:, ::-1]])
    save(rgba, f'{pre}_{name}.png')
    print('bg', name, rgba.shape[1], rgba.shape[0], 'edge diff', round(float(np.abs(band[:, 0] - band[:, -1]).mean()), 1))


layer(386, 656, 'far', mirror=True)
layer(728, 1008, 'mid', mirror=True)
layer(1145, 1286, 'ground', mirror=False)
