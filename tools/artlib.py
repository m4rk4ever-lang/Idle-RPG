"""Helpers to turn AI-generated sheets (flat light background, JPG) into clean transparent PNGs."""
import numpy as np
from PIL import Image
from scipy import ndimage


def load_rgb(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32)


def remove_background(rgb, bg=None, tol=22, edge_soften=True):
    """Make the flat background transparent.

    Only background pixels connected to the crop's border are removed, so white
    highlights inside the character (eyes, shine) stay. Edge pixels get partial
    alpha and are un-blended from the background colour to avoid a light halo.
    """
    h, w, _ = rgb.shape
    if bg is None:
        border = np.concatenate([rgb[0], rgb[-1], rgb[:, 0], rgb[:, -1]])
        bg = np.median(border, axis=0)
    dist = np.abs(rgb - bg).max(axis=2)
    near = dist < tol
    labels, _ = ndimage.label(near)
    border_labels = set(np.unique(np.concatenate([labels[0], labels[-1], labels[:, 0], labels[:, -1]]))) - {0}
    bgmask = np.isin(labels, list(border_labels))
    alpha = np.where(bgmask, 0.0, 1.0)
    if edge_soften:
        # pixels just inside the edge: alpha from distance to bg colour
        ring = ndimage.binary_dilation(bgmask, iterations=2) & ~bgmask
        a = np.clip(dist / 90.0, 0, 1)
        alpha = np.where(ring, np.minimum(alpha, np.maximum(a, 0.15)), alpha)
        alpha = ndimage.gaussian_filter(alpha, 0.5) * (~bgmask) + 0 * bgmask
    a3 = np.clip(alpha, 1e-3, 1)[..., None]
    col = np.clip((rgb - (1 - a3) * bg) / a3, 0, 255)
    out = np.dstack([col, np.clip(alpha, 0, 1) * 255]).astype(np.uint8)
    return out, bg


def bbox_alpha(rgba, thr=10):
    ys, xs = np.where(rgba[..., 3] > thr)
    return xs.min(), ys.min(), xs.max() + 1, ys.max() + 1


def trim(rgba, pad=2):
    x0, y0, x1, y1 = bbox_alpha(rgba)
    h, w = rgba.shape[:2]
    return rgba[max(0, y0 - pad):min(h, y1 + pad), max(0, x0 - pad):min(w, x1 + pad)]


def segments(mask1d, min_gap=6, min_len=20):
    """Runs of True in a 1D mask, merging gaps smaller than min_gap."""
    runs, start, gap = [], None, 0
    for i, v in enumerate(mask1d):
        if v:
            if start is None:
                start = i
            gap = 0
            end = i
        elif start is not None:
            gap += 1
            if gap >= min_gap:
                runs.append((start, end + 1))
                start, gap = None, 0
    if start is not None:
        runs.append((start, end + 1))
    return [r for r in runs if r[1] - r[0] >= min_len]


def save(rgba, path):
    Image.fromarray(rgba).save(path, optimize=True)
