"""The icon: the gorilla in front of the jungle, in the light of the evening.

Both pictures come from the game itself:

    HIM=width=1536,height=1536,roar=1,green=1,layers=20,turn=-15,far=2.5,aim=2.3,high=2.0,fov=23.5
    node tools/shot.mjs gorilla $WYLNN_WORK/icon/him.png $HIM
    node tools/shot.mjs gorilla $WYLNN_WORK/icon/bare.png $HIM,bare=1
    node tools/shot.mjs fight $WYLNN_WORK/icon/place.png width=1024,height=1024,who=player,seed=5,find=triumph,own=1,after=1.2,turn=18,far=2.9,aim=2.6,high=1.3,fov=38,only=place
    python3 tools/art/icon.py
"""
import os
import sys

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SIZE = 1024
# How large the file gets: the catalog takes up to 1 MB.
FINAL = 800
# The middle of his mouth in the picture, and how wide and high it is from there.
MOUTH = (0.63, 0.55, 0.115, 0.15)
here = os.path.dirname(os.path.abspath(sys.argv[0]))
work = os.path.join(os.environ["WYLNN_WORK"], "icon")


def read(name):
    return np.asarray(Image.open(os.path.join(work, name)).convert("RGB"), np.float32) / 255


def small(picture):
    return np.asarray(Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255


def blur(picture, size):
    return np.stack([gaussian_filter(picture[..., k], size, mode="nearest") for k in range(3)], -1)


def soft(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


him, bare = read("him.png"), read("bare.png")
# In his mouth the shadows are hard and grey. There he gets half of the picture without them.
v, u = np.mgrid[0:him.shape[0], 0:him.shape[1]] / him.shape[0]
mouth = soft(1.0, 0.82, np.hypot((u - MOUTH[0]) / MOUTH[2], (v - MOUTH[1]) / MOUTH[3]))[..., None]
him = him * (1 - 0.62 * mouth) + bare * 0.5 * mouth
# What is more green than anything on him is not him.
over = him[..., 1] - np.maximum(him[..., 0], him[..., 2])
there = 1 - soft(0.06, 0.5, over)
him[..., 1] = np.minimum(him[..., 1], np.maximum(him[..., 0], him[..., 2]) * 1.02 + 0.004)
him = small(him * there[..., None])
there = small(np.repeat(there[..., None], 3, -1))[..., :1]
body = him / np.maximum(there, 1e-3)

y, x = np.mgrid[0:SIZE, 0:SIZE] / SIZE
far = np.hypot(x - 0.5, (y - 0.36) * 1.05)
place = blur(small(read("place.png")), 9)
# Evening: gold behind his head, dark green at the edges.
gold = np.array([1.0, 0.60, 0.17])
deep = np.array([0.045, 0.085, 0.04])
place = place * np.array([1.55, 1.08, 0.5]) * (1.3 - far[..., None] * 1.1)
glow = np.exp(-((far / 0.34) ** 2))[..., None]
place = place * (1 - 0.55 * glow) + gold * glow * 0.95
angle = np.arctan2(y - 0.36, x - 0.5)
rays = (0.5 + 0.5 * np.sin(angle * 18 + 0.6)) * (0.6 + 0.4 * np.sin(angle * 7 + 2))
place += (gold * 0.16 * (rays * soft(0.95, 0.2, far))[..., None])
place = place * (1 - soft(0.42, 0.86, far))[..., None] + deep * soft(0.42, 0.86, far)[..., None]

# He gets more light than in the game, because an icon is small, and the evening shines round his edges.
light = body ** 0.92 * 1.62
grey = light.mean(-1, keepdims=True)
light = grey + (light - grey) * 1.3
inside = gaussian_filter(there[..., 0], 13)
rim = np.clip(1 - inside, 0, 1) ** 1.3 * there[..., 0]
up = soft(0.95, 0.2, y)
light = light * np.array([1.05, 1.0, 0.93]) + gold * (rim * up * 1.5)[..., None]
light *= (1 - 0.55 * soft(0.66, 1.02, y))[..., None]

picture = place * (1 - there) + light * there
# A little haze of light over everything.
picture = picture + blur(np.maximum(picture - 0.72, 0), 22) * 0.55
picture = np.clip(picture, 0, 1)
picture = picture * picture * (3 - 2 * picture) * 0.35 + picture * 0.65
out = os.path.join(here, "../../assets/icon.png")
Image.fromarray((picture * 255 + 0.5).astype(np.uint8)).resize((FINAL, FINAL), Image.LANCZOS).save(out, optimize=True)
print("icon.png", os.path.getsize(out) // 1024, "KB")
