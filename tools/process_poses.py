"""Cut N key poses out of a pose sheet (title row, figure row, label row) into one aligned strip.

Figures can touch each other (sword tips, slash effects), so instead of cutting at fixed
columns every connected shape is assigned to the nearest pose label.
Usage: process_poses.py <sheet> <out_prefix> <count>
"""
import sys
import numpy as np
from PIL import Image
from scipy import ndimage
from artlib import load_rgb, remove_background, segments


def process(src, out_prefix, count):
    full = load_rgb(src)
    bg = np.array([255.0, 255.0, 255.0])
    ink = np.abs(full - bg).max(axis=2) > 25
    bands = segments(ink.mean(axis=1) > 0.002, min_gap=12, min_len=5)
    fig = max(bands, key=lambda b: b[1] - b[0])
    label = next(b for b in bands if b[0] > fig[1])
    y0, y1 = max(0, fig[0] - 6), min(full.shape[0], fig[1] + 6)
    lab = np.abs(full[label[0]:label[1]] - bg).max(axis=2) > 60
    labs = segments(lab.any(axis=0), min_gap=25, min_len=10)
    assert len(labs) == count, f'expected {count} labels, found {len(labs)}: {labs}'
    centres = np.array([(a + b) / 2 for a, b in labs])

    rgba, _ = remove_background(full[y0:y1], bg=bg, tol=20)
    comp, n = ndimage.label(rgba[..., 3] > 8)
    owner = np.zeros(n + 1, dtype=int) - 1
    for i, sl in enumerate(ndimage.find_objects(comp), start=1):
        xs = np.where(comp[sl] == i)[1] + sl[1].start
        owner[i] = int(np.argmin(np.abs(centres - xs.mean())))

    figs = []
    for k in range(count):
        mask = (owner[comp] == k) & (comp > 0)
        part = rgba.copy()
        part[..., 3] = np.where(mask, part[..., 3], 0)
        ys, xs = np.where(part[..., 3] > 8)
        part = part[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
        a = part[..., 3].astype(float)
        top = a[: int(a.shape[0] * 0.35)]
        cx = (top.sum(axis=0) * np.arange(top.shape[1])).sum() / top.sum()
        figs.append((part, cx))

    left = max(cx for _, cx in figs)
    right = max(r.shape[1] - cx for r, cx in figs)
    height = max(r.shape[0] for r, _ in figs)
    W, H = int(np.ceil(left + right)) + 4, height + 4
    strip = Image.new('RGBA', (W * count, H))
    for i, (r, cx) in enumerate(figs):
        strip.alpha_composite(Image.fromarray(r), (i * W + int(round(left - cx)) + 2, H - 2 - r.shape[0]))
    strip.save(f'{out_prefix}_strip.png', optimize=True)
    print(out_prefix, 'frame', W, H)


if __name__ == '__main__':
    process(sys.argv[1], sys.argv[2], int(sys.argv[3]) if len(sys.argv) > 3 else 6)
