"""Extract monsters, boss and item icons from the style guide sheet (cream background)."""
import numpy as np
from PIL import Image
from scipy import ndimage
from artlib import load_rgb, remove_background, segments, trim, save

SRC = '../art/source/style_guide.jpg'
OUT = '../art/masters'
full = load_rgb(SRC)
BG = np.array([250.0, 246.0, 235.0])


def figures(box, label_box, names, outdir):
    x0, y0, x1, y1 = box
    lab = np.abs(full[label_box[1]:label_box[3], x0:x1] - BG).max(axis=2) > 80
    labs = segments(lab.any(axis=0), min_gap=14, min_len=8)
    assert len(labs) == len(names), f'{names}: found labels {labs}'
    centres = np.array([(a + b) / 2 for a, b in labs])
    rgba, _ = remove_background(full[y0:y1, x0:x1], bg=BG, tol=18)
    comp, n = ndimage.label(rgba[..., 3] > 8)
    for k, name in enumerate(names):
        keep = np.zeros(n + 1, bool)
        for i, sl in enumerate(ndimage.find_objects(comp), start=1):
            xs = np.where(comp[sl] == i)[1] + sl[1].start
            keep[i] = int(np.argmin(np.abs(centres - xs.mean()))) == k
        part = rgba.copy()
        part[..., 3] = np.where(keep[comp] & (comp > 0), part[..., 3], 0)
        out = trim(part)
        save(out, f'{OUT}/{outdir}/{name}.png')
        print(name, out.shape[1], 'x', out.shape[0])


figures((32, 505, 398, 688), (32, 685, 398, 705), ['fluffball', 'sock_puppet', 'gummy_bear'], 'monsters')
figures((432, 482, 652, 700), (432, 703, 652, 722), ['grand_fluff'], 'monsters')

# icons: framed tiles in one row, keep the tile as the icon
y0, y1 = 628, 708
row = np.abs(full[y0:y1, 690:1325] - BG).max(axis=2) > 40
cols = segments(row.mean(axis=0) > 0.25, min_gap=4, min_len=40)
names = ['weapon', 'helm', 'armor', 'boots', 'charm', 'sugar_crystal', 'star_shard']
assert len(cols) == len(names), cols
for (a, b), name in zip(cols, names):
    tile = full[y0:y1, 690 + a:690 + b]
    rgba, _ = remove_background(tile, bg=BG, tol=18)
    out = trim(rgba, pad=1)
    save(out, f'{OUT}/icons/{name}.png')
    print('icon', name, out.shape[1], 'x', out.shape[0])
