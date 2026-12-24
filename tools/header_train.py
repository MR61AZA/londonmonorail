#!/usr/bin/env python3
"""Split the header drawing into an empty beam and a two-car train, so the train can move.

Reads data-src/beam-train-2300.webp and writes public/brand/beam-*.webp and
public/brand/train-*.webp. Needs Pillow and numpy.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "public" / "brand"
SRC = Image.open(ROOT / "data-src" / "beam-train-2300.webp").convert("RGB")
PERIOD = 540             # distance between supports, in pixels
CLEAR = (480, 1970)      # the train and its shadow lie between these columns
FRONT = (520, 918)       # leading car, with the joint behind it
REAR = (1542, 1926)      # last car
FADE = 24                # soft join between repeats of the beam

art = np.asarray(SRC).astype(np.float32)
W = art.shape[1]

# The empty beam: carry the clear stretch on the left along under the train.
beam = art.copy()
for x in range(CLEAR[0], CLEAR[1]):
    phase = x % PERIOD
    src = phase if phase < CLEAR[0] else phase - (PERIOD - CLEAR[0])
    beam[:, x] = art[:, src]
    for start in (CLEAR[0], PERIOD):
        if 0 <= phase - start % PERIOD < FADE:      # blend out of the previous stretch
            t = (phase - start % PERIOD + 1) / (FADE + 1)
            prev = CLEAR[0] - FADE + (phase - start % PERIOD)
            beam[:, x] = art[:, prev] * (1 - t) + beam[:, x] * t

# The train: everything that differs from the empty beam, with the insides filled.
diff = np.abs(art - beam).max(axis=2)
mask = Image.fromarray(((diff > 26) * 255).astype(np.uint8))
mask = mask.filter(ImageFilter.MaxFilter(3))
pad = Image.new("L", (W + 2, mask.height + 2), 0)
pad.paste(mask, (1, 1))
ImageDraw.floodfill(pad, (0, 0), 128)               # reach the outside from the corner
solid = np.asarray(pad)[1:-1, 1:-1] != 128
solid[178:, :] = False                              # supports belong to the beam
alpha = Image.fromarray((solid * 255).astype(np.uint8)).filter(ImageFilter.MinFilter(3))
alpha = alpha.filter(ImageFilter.GaussianBlur(0.6))
clean = art.copy()                                  # drop two beam joints showing under the skirts
clean[168:178, FRONT[1] - 260:REAR[0] + 260] = art[168:178, FRONT[1] - 60:FRONT[1] - 59]
cut = Image.fromarray(clean.astype(np.uint8)).convert("RGBA")
cut.putalpha(alpha)
cars = [cut.crop((a, 0, b, cut.height)) for a, b in (FRONT, REAR)]
train = Image.new("RGBA", (sum(c.width for c in cars), cut.height))
x = 0
for car in cars:
    train.paste(car, (x, 0))
    x += car.width

empty = Image.fromarray(beam.round().clip(0, 255).astype(np.uint8))
for name, im in (("beam", empty), ("train", train)):
    half = im.resize((im.width // 2, round(im.height / 2)), Image.LANCZOS)
    for size in (im, half):
        path = OUT / f"{name}-{size.width}.webp"
        size.save(path, quality=88, method=6)
        print(path.relative_to(ROOT), size.size, path.stat().st_size)
