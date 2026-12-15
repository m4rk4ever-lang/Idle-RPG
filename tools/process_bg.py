"""Split a stacked parallax sheet into layers. Layers that are not seamless get a mirrored copy appended."""
import numpy as np
from PIL import Image
from artlib import load_rgb, remove_background, save

SRC = '../art/source/bg_pillow_fields_layers.jpg'
OUT = '../art/masters/bg/pillow_fields'
full = load_rgb(SRC)
WHITE = np.array([255.0, 255.0, 255.0])

# rows found by scanning the sheet (see bands in the sheet: sky, far, mid, ground)
sky = full[70:305, 2:-2].astype(np.uint8)
Image.fromarray(sky).save(f'{OUT}_sky.png', optimize=True)


def cut_layer(y0, y1, name, mirror):
    band = full[y0:y1, 2:-2]
    # add a white row on top so the empty area is connected to the border
    padded = np.vstack([np.full((4, band.shape[1], 3), 255.0), band])
    rgba, _ = remove_background(padded, bg=WHITE, tol=14)
    rgba = rgba[4:]
    if mirror:
        rgba = np.hstack([rgba, rgba[:, ::-1]])
    save(rgba, f'{OUT}_{name}.png')
    print(name, rgba.shape[1], 'x', rgba.shape[0])


cut_layer(452, 656, 'far', mirror=True)
cut_layer(728, 1008, 'mid', mirror=True)
cut_layer(1130, 1286, 'ground', mirror=False)
print('sky', sky.shape[1], 'x', sky.shape[0])
