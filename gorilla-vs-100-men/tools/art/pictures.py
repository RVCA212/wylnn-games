"""
Small repeating pictures that the materials are made of. Each one is numbers
in the red, green and blue channel rather than a picture to look at.

    python tools/art/pictures.py [fur] [...]
"""
import os
import sys

import numpy as np
import PIL.Image
from scipy.ndimage import gaussian_filter, map_coordinates

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets', 'tex')
os.makedirs(OUT, exist_ok=True)


def soft_noise(size, wide, seed, high=None):
    """Clouds that repeat, from 0 to 1, with bumps `wide` (and `high`) pixels large."""
    rng = np.random.default_rng(seed)
    field = gaussian_filter(rng.normal(size=(size, size)), (high or wide, wide), mode='wrap')
    field -= field.min()
    return field / field.max()


def level(field):
    """The same picture with every value from 0 to 1 equally often."""
    order = field.ravel().argsort().argsort()
    return (order / (field.size - 1)).reshape(field.shape)


def save(name, channels, quality=90):
    picture = np.stack(channels, axis=2) if isinstance(channels, (list, tuple)) else channels
    PIL.Image.fromarray((np.clip(picture, 0, 1) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, name), quality=quality, subsampling=0)
    print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')


def scattered(size, count_x, count_y, seed):
    """One place in every cell of a grid, somewhere in its cell. Repeats at the edges."""
    rng = np.random.default_rng(seed)
    gx, gy = np.meshgrid(np.arange(count_x), np.arange(count_y))
    return (gx + rng.uniform(0.05, 0.95, gx.shape)) * size / count_x, (gy + rng.uniform(0.05, 0.95, gy.shape)) * size / count_y, rng


def nearest_cell(size, count_x, count_y, seed, stretch=1.0):
    """For every pixel: how far to the nearest place, and a random number that belongs to it. Cells are `stretch` times as long as wide."""
    xs, ys, rng = scattered(size, count_x, count_y, seed)
    own = rng.uniform(size=xs.shape)
    v, u = np.meshgrid(np.arange(size) + 0.5, np.arange(size) + 0.5, indexing='ij')
    cx, cy = (u * count_x / size).astype(int), (v * count_y / size).astype(int)
    best, second, number = np.full((size, size), 1e9), np.full((size, size), 1e9), np.zeros((size, size))
    for dx in (-2, -1, 0, 1, 2):
        for dy in (-2, -1, 0, 1, 2):
            ix, iy = cx + dx, cy + dy
            px = xs[iy % count_y, ix % count_x] + (ix // count_x) * size
            py = ys[iy % count_y, ix % count_x] + (iy // count_y) * size
            d = np.hypot(u - px, (v - py) / stretch)
            closer = d < best
            second = np.where(closer, best, np.minimum(second, d))
            number = np.where(closer, own[iy % count_y, ix % count_x], number)
            best = np.minimum(best, d)
    return best, second, number


def fur():
    """Red: how long the hair at this place is. Green: how light this hair is. Blue: how light its tuft is."""
    size = 512
    # Hairs stand in tufts: the nearer to the middle of its tuft, the longer a hair.
    d, e, tuft = nearest_cell(size, 20, 11, 1, 1.8)
    clump = np.clip(1 - d / (size / 20 * 0.95), 0, 1) ** 0.7
    d2, e2, hair = nearest_cell(size, 84, 46, 2, 1.8)
    thin = np.clip(1 - d2 / (size / 84 * 0.80), 0, 1)
    long = (0.30 + 0.45 * clump + 0.25 * hair) * (0.35 + 0.65 * thin ** 0.6)
    wide = soft_noise(size, 24, 5, 40)
    long = np.clip(long * (0.82 + 0.36 * wide), 0, 1)
    long = long / long.max()
    light = np.clip(0.15 + 0.85 * hair, 0, 1)
    strip = level(soft_noise(size, 5, 9, 26))
    tone = np.clip(0.55 * tuft + 0.45 * strip, 0, 1)
    save('fur.jpg', (long, light, tone), 92)


# ---- The ground

SOURCES = os.environ.get('WYLNN_ART', '')


def photo(name, kind, size):
    picture = PIL.Image.open(os.path.join(SOURCES, 'ph', 'tex', name, f'{kind}.jpg')).convert('RGB').resize((size, size), PIL.Image.LANCZOS)
    found = np.asarray(picture).astype(np.float64) / 255
    return found ** 2.2 if kind == 'Diffuse' else found


def even(color, wide=140, much=0.8):
    """Takes out large light and dark places. They would show that the picture repeats."""
    low = np.stack([gaussian_filter(color[..., k], wide, mode='wrap') for k in range(3)], axis=2)
    return color * (1 - much + much * low.mean(axis=(0, 1)) / low)


def slopes(height, strength):
    """Which way a surface looks: to the right, and up in the picture."""
    dx = (np.roll(height, -1, 1) - np.roll(height, 1, 1)) * strength
    dy = (np.roll(height, -1, 0) - np.roll(height, 1, 0)) * strength
    n = 1 / np.sqrt(dx * dx + dy * dy + 1)
    return -dx * n * 0.5 + 0.5, dy * n * 0.5 + 0.5


def mud():
    """Churned mud, 3.4 metres wide. The second picture: two numbers for which way it looks, and how high it is."""
    size = 1024
    color = even(photo('brown_mud_03', 'Diffuse', size))
    grey = color.mean(axis=2, keepdims=True)
    # The photo is grey. This mud is red and brown, and the deeper the darker.
    high = photo('brown_mud_03', 'Displacement', size).mean(axis=2)
    high = (high - high.min()) / (high.max() - high.min())
    warm = grey / grey.mean() * np.array([0.155, 0.088, 0.042])
    deep = gaussian_filter(high, 3, mode='wrap') - gaussian_filter(high, 24, mode='wrap')
    warm *= np.clip(1 + deep * 4.5, 0.45, 1.6)[..., None]
    wet = level(soft_noise(size, 50, 12))[..., None]
    warm *= 0.86 + 0.28 * wet
    save('mud.jpg', np.clip(warm, 0, 1) ** (1 / 2.2), 84)
    way = photo('brown_mud_03', 'nor_gl', size)
    fine = slopes(high, 9)
    save('mud-more.jpg', (np.clip(way[..., 0] * 0.55 + fine[0] * 0.45, 0, 1), np.clip(way[..., 1] * 0.55 + fine[1] * 0.45, 0, 1), high), 84)


def grass():
    """Short grass from above, 3 metres wide: a photo, and on it blades that are drawn one by one."""
    import PIL.ImageDraw
    size, big = 1024, 2048
    rng = np.random.default_rng(5)
    base = even(photo('leafy_grass', 'Diffuse', size), 60)
    base = base / base.mean(axis=(0, 1)) * np.array([0.085, 0.105, 0.028])
    color = PIL.Image.fromarray((np.clip(base, 0, 1) ** (1 / 2.2) * 255).astype(np.uint8)).resize((big, big), PIL.Image.BICUBIC)
    height = PIL.Image.new('L', (big, big), 40)
    paint, rise = PIL.ImageDraw.Draw(color), PIL.ImageDraw.Draw(height)
    clumps = level(soft_noise(size, 26, 8))
    dry = level(soft_noise(size, 40, 9))
    count = 21000
    for i in range(count):
        x, y = rng.uniform(0, big, 2)
        thick = clumps[int(y / 2) % size, int(x / 2) % size]
        if rng.uniform() > 0.25 + thick:
            continue
        layer = i / count
        angle, bend = rng.uniform(0, 2 * np.pi), rng.normal() * 0.7
        long = rng.uniform(34, 92) * (0.7 + 0.5 * thick)
        yellow = np.clip(dry[int(y / 2) % size, int(x / 2) % size] * 1.3 - 0.55 + rng.normal() * 0.18, 0, 1)
        own = (np.array([0.085, 0.175, 0.016]) * (1 - yellow) + np.array([0.27, 0.25, 0.07]) * yellow) * (0.32 + 0.85 * layer) * rng.uniform(0.7, 1.3)
        points = []
        for t in np.linspace(0, 1, 5):
            a = angle + bend * t
            points.append((x + np.cos(a) * long * t, y + np.sin(a) * long * t))
        tone = tuple(int(v) for v in np.clip(own, 0, 1) ** (1 / 2.2) * 255)
        light = tuple(int(v) for v in np.clip(own * 1.7, 0, 1) ** (1 / 2.2) * 255)
        for ox in (-big, 0, big):
            for oy in (-big, 0, big):
                moved = [(px + ox, py + oy) for px, py in points]
                if not any(-100 < px < big + 100 and -100 < py < big + 100 for px, py in moved):
                    continue
                for k in range(4):
                    wide = max(1, int(round(6.5 * (1 - k / 4))))
                    paint.line(moved[k:k + 2], fill=tone, width=wide)
                    paint.line([(px + 1, py - 1) for px, py in moved[k:k + 2]], fill=light, width=1)
                    rise.line(moved[k:k + 2], fill=int(70 + 150 * layer), width=wide)
    color = np.asarray(color.resize((size, size), PIL.Image.LANCZOS)) / 255.0
    high = np.asarray(height.resize((size, size), PIL.Image.LANCZOS)) / 255.0
    nx, ny = slopes(gaussian_filter(high, 1.2, mode='wrap'), 2.2)
    save('grass.jpg', color, 82)
    save('grass-more.jpg', (nx, ny, gaussian_filter(high, 1.0, mode='wrap')), 82)


#: The map of the clearing is this many metres wide, like `CANOPY` in src/render/look.ts, and trees stand from `EDGE` on.
WIDE, EDGE = 84.0, 28.5
SUN = np.array([0.46, 0.76, 0.4]) / np.linalg.norm([0.46, 0.76, 0.4])


def clearing():
    """
    Red: how much sun comes through the trees. Green: how much mud there is. Blue: how light the ground is.
    The first line of the picture is at z = -42 metres, its first column at x = -42.
    """
    size = 1024
    z, x = np.meshgrid((np.arange(size) + 0.5) / size * WIDE - WIDE / 2, (np.arange(size) + 0.5) / size * WIDE - WIDE / 2, indexing='ij')
    metre = size / WIDE
    r, angle = np.hypot(x, z), np.arctan2(x, z)
    cloud = lambda wide, seed: (soft_noise(size, wide * metre, seed) - 0.5) * 2

    # Mud where they fight, with a ragged edge, and some bare places farther out.
    ragged = cloud(1.6, 1) * 2.6 + cloud(0.55, 2) * 1.3 + cloud(0.25, 3) * 0.5
    dirt = np.clip((12.5 + 2.2 * np.sin(angle * 3 + 1) + 1.5 * np.sin(angle * 5 + 2) + ragged * 2.1 - r) / 5.0 + 0.5, 0, 1)
    patches = np.clip((level(soft_noise(size, 1.5 * metre, 7)) + cloud(0.4, 8) * 0.18 - 0.80) * 6, 0, 1) * (r < 27)
    paths = np.clip(1 - np.abs(np.sin(angle * 1.5 + 0.7 + cloud(3, 15) * 0.25)) * r / 2.6, 0, 1) * np.clip((r - 9) / 4, 0, 1) * 0.75
    under = np.clip((r - EDGE + 1.5 + ragged * 0.5) / 2.5, 0, 1)
    dirt = np.clip(np.maximum(np.maximum(dirt, patches * 0.9), np.maximum(paths, under)), 0, 1)

    # The trees on the side of the sun throw their shade into the clearing.
    flat = SUN[[0, 2]] / np.linalg.norm(SUN[[0, 2]])
    steep = SUN[1] / np.linalg.norm(SUN[[0, 2]])
    along = x * flat[0] + z * flat[1]
    across = x * flat[1] - z * flat[0]
    # How far it is from here towards the sun until the first trees, and how high the sun's way is there.
    reach = np.sqrt(np.maximum(EDGE ** 2 - across ** 2, 0)) - along
    top = reach * steep
    trees = 10.5 + 3.0 * np.sin(across * 0.42 + 1) + 2.2 * np.sin(across * 0.93) + cloud(1.3, 21) * 4.0
    shade = np.clip((trees - top) / 2.4 + 0.5, 0, 1)
    shade = np.where(r > EDGE, np.maximum(shade, np.clip((r - EDGE) / 3, 0, 1)), shade)
    # Through the leaves the sun makes round spots, some sharp and some soft.
    spots = np.clip((level(soft_noise(size, 0.42 * metre, 31)) - 0.60) * 5.5, 0, 1) * np.clip((level(soft_noise(size, 1.6 * metre, 32)) - 0.18) * 2.4, 0, 1)
    light = 1 - shade * (1 - 0.95 * spots)
    # A few high branches over the clearing itself.
    high = np.clip((level(soft_noise(size, 2.6 * metre, 41)) - 0.80) * 5, 0, 1) * np.clip((level(soft_noise(size, 0.35 * metre, 42)) - 0.34) * 4, 0, 1) * np.clip((r - 6) / 8, 0, 1)
    light = np.minimum(light, 1 - 0.8 * high)
    light = gaussian_filter(light, 0.7)

    tone = np.clip(0.5 + cloud(2.2, 51) * 0.30 + cloud(0.8, 52) * 0.26 + cloud(0.3, 53) * 0.14, 0, 1)
    save('clearing.jpg', (light, dirt, tone), 88)


# ---- What flies through the air


def puff(seed, size=256):
    """
    A cloud of dust, worked out as a block of air with more and less dust in it. Gives how thick it is, and two numbers for
    the light: how much more of it gets in from the right than from the left, and from above than from below.
    """
    rng = np.random.default_rng(seed)
    n, deep = size // 2, size // 4
    z, y, x = np.meshgrid(np.linspace(-1, 1, deep), np.linspace(1, -1, n), np.linspace(-1, 1, n), indexing='ij')
    noise = np.zeros_like(x)
    for wide, much in ((20, 1.0), (10, 0.62), (5, 0.40), (2.4, 0.22)):
        part = gaussian_filter(rng.normal(size=x.shape), (wide / 2, wide, wide))
        noise += part / part.std() * much
    noise /= noise.std()
    # A few lobes instead of one ball.
    body = np.full_like(x, -9.0)
    for i in range(7):
        way = rng.normal(size=3)
        way *= 0.34 / np.linalg.norm(way) * (i > 0)
        r = rng.uniform(0.36, 0.56)
        body = np.maximum(body, 1 - np.sqrt((x - way[0]) ** 2 + (y - way[1]) ** 2 + (z - way[2]) ** 2) / r)
    dust = np.clip(body * 1.15 + noise * 0.30 - 0.06, 0, 1) ** 1.3 * 5.2 / n
    dust *= np.clip((0.97 - np.hypot(x, y)) * 6, 0, 1)
    front = np.exp(-(np.cumsum(dust, 0) - dust / 2) * 1.15)
    seen = dust * front
    whole = seen.sum(0) + 1e-6
    way = lambda axis, flip: (lambda d: np.cumsum(d, axis) - d / 2)(np.flip(dust, axis)) if flip else np.cumsum(dust, axis) - dust / 2
    light = lambda axis, flip: (seen * np.exp(-(np.flip(way(axis, True), axis) if flip else way(axis, False)) * 1.5)).sum(0) / whole
    right, left, top, foot = light(2, True), light(2, False), light(1, False), light(1, True)
    alpha = 1 - np.exp(-dust.sum(0) * 1.15)
    parts = [alpha, (right - left) * 0.75 * 0.5 + 0.5, (top - foot) * 0.75 * 0.5 + 0.5]
    parts = [np.asarray(PIL.Image.fromarray((np.clip(v, 0, 1) * 65535).astype(np.int32)).resize((size, size), PIL.Image.BICUBIC)).astype(np.float64) / 65535 for v in parts]
    soft = np.clip(alpha.max() / 0.98, 0.2, 1)
    return np.stack([np.clip(parts[0] / soft, 0, 1), np.clip(parts[1], 0, 1), np.clip(parts[2], 0, 1)], axis=2)


def fountain(seed, size=256):
    """
    Dirt that is thrown up: plumes of fine earth that get thinner on their way, and crumbs that fly ahead of them. Most crumbs
    are as small as sand and a few are as large as a fist, or it looks like a swarm of bees.
    """
    rng = np.random.default_rng(seed)
    big = size * 4
    y, x = np.mgrid[0:big, 0:big].astype(np.float64) / big
    up, across = 0.985 - y, x - 0.5
    noise = soft_noise(big, 26, seed + 1, 60) * 0.5 + soft_noise(big, 11, seed + 2, 26) * 0.3 + soft_noise(big, 4.5, seed + 3, 9) * 0.2
    noise = level(noise)
    jets = [(lean + rng.uniform(-0.07, 0.07), rng.uniform(0.62, 1.0) * (1 - 0.35 * abs(lean))) for lean in np.linspace(-0.62, 0.62, 8)]
    plume = np.zeros((big, big))
    for lean, high in jets:
        t = np.clip(up / (high * 0.9), 0, 1)
        wide = 0.016 + 0.062 * t
        # It bends over a little on its way.
        line = lean * (up * 0.70 + 0.16 * up * up)
        body = np.exp(-((across - line) / wide) ** 2) * (1 - t) ** 0.75 * np.clip(up * 40, 0, 1)
        plume = 1 - (1 - plume) * (1 - np.clip(body * (0.35 + 1.15 * noise), 0, 1) * 0.92)
    plume = np.clip((plume - 0.10 - 0.22 * (1 - noise)) * 1.35, 0, 1) * 0.86
    slope_x, slope_y = np.gradient(gaussian_filter(plume, 9), axis=1), np.gradient(gaussian_filter(plume, 9), axis=0)
    nx, ny = np.clip(0.5 - slope_x * 26, 0.05, 0.95), np.clip(0.5 + slope_y * 26, 0.05, 0.95)
    alpha = plume
    for i in range(900):
        lean, high = jets[rng.integers(len(jets))]
        t = rng.uniform() ** 0.85
        rise = t * high * 0.97
        cx, cy = 0.5 + lean * (rise * 0.70 + 0.16 * rise * rise) + rng.normal() * (0.010 + 0.060 * t), 0.985 - rise
        r = 0.0011 + 0.0135 * rng.uniform() ** 7
        long = 1 + 1.6 * rng.uniform() * (1 - t)
        reach = r * long * 1.5
        x0, x1 = int(max(0, (cx - reach) * big)), int(min(big, (cx + reach) * big + 2))
        y0, y1 = int(max(0, (cy - reach) * big)), int(min(big, (cy + reach) * big + 2))
        if x1 <= x0 or y1 <= y0:
            continue
        px, py = x[y0:y1, x0:x1] - cx, y[y0:y1, x0:x1] - cy
        angle = np.arctan2(lean * 0.72, 1) + rng.normal() * 0.4
        u, v = px * np.cos(angle) + py * np.sin(angle), (py * np.cos(angle) - px * np.sin(angle)) / long
        way = np.arctan2(v, u)
        rough = 1 + 0.16 * np.sin(way * 2 + rng.uniform(0, 6)) + 0.12 * np.sin(way * 3 + rng.uniform(0, 6)) + 0.08 * np.sin(way * 5 + rng.uniform(0, 6))
        here = np.clip((1 - np.hypot(u, v) / (r * rough)) * 3, 0, 1)
        alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1], here)
        nx[y0:y1, x0:x1] = np.where(here > 0.3, np.clip(u / r, -1, 1) * 0.42 + 0.5, nx[y0:y1, x0:x1])
        ny[y0:y1, x0:x1] = np.where(here > 0.3, np.clip(-v / r, -1, 1) * 0.42 + 0.5, ny[y0:y1, x0:x1])
    alpha = alpha * np.clip(y * 12, 0, 1) * np.clip(x * 12, 0, 1) * np.clip((1 - x) * 12, 0, 1)
    parts = [alpha, nx, ny]
    return np.stack([v.reshape(size, 4, size, 4).mean(axis=(1, 3)) for v in parts], axis=2)


def crater(seed=4, size=512):
    """Ground that two fists have hit, from above: a pit, and round it the earth that came out of it."""
    rng = np.random.default_rng(seed)
    y, x = np.mgrid[0:size, 0:size] / size * 2 - 1
    r, angle = np.hypot(x, y), np.arctan2(y, x)
    rough = (soft_noise(size, 9, seed) + soft_noise(size, 4, seed + 1) * 0.5 + soft_noise(size, 24, seed + 2)) / 2.5 - 0.5
    # Farther out in some directions than in others.
    reach = 0.60 + 0.16 * np.interp(angle, np.linspace(-np.pi, np.pi, 19), np.append(rows := rng.uniform(-1, 1, 18), rows[0]))
    high = 0.10 * np.exp(-((r - 0.42) / 0.17) ** 2) - 0.24 * np.exp(-(r / 0.27) ** 2) + rough * 0.20
    alpha = np.clip((reach + rough * 0.95 - r) * 6, 0, 1)
    warp_x, warp_y = (soft_noise(size, 6, seed + 5) - 0.5) * 0.10, (soft_noise(size, 6, seed + 6) - 0.5) * 0.10
    fine = (soft_noise(size, 2, seed + 7) - 0.5) * 0.030
    for i in range(5200):
        a = rng.uniform(-np.pi, np.pi)
        far = 0.05 + 0.90 * rng.beta(2.1, 2.5)
        wide = (0.006 + 0.046 * rng.uniform() ** 5) * (1.25 - 0.5 * far)
        if far > reach[int((np.sin(a) * far * 0.5 + 0.5) * (size - 1)), int((np.cos(a) * far * 0.5 + 0.5) * (size - 1))] + 0.22:
            continue
        cx, cy, long = np.cos(a) * far, np.sin(a) * far, rng.uniform(1.0, 2.1)
        span = wide * long * 1.2
        x0, x1 = max(0, int((cx - span + 1) / 2 * size)), min(size, int((cx + span + 1) / 2 * size) + 2)
        y0, y1 = max(0, int((cy - span + 1) / 2 * size)), min(size, int((cy + span + 1) / 2 * size) + 2)
        if x1 <= x0 or y1 <= y0:
            continue
        px, py = x[y0:y1, x0:x1] - cx + warp_x[y0:y1, x0:x1], y[y0:y1, x0:x1] - cy + warp_y[y0:y1, x0:x1]
        t = a + rng.normal() * 0.9
        u, v = (px * np.cos(t) + py * np.sin(t)) / long, py * np.cos(t) - px * np.sin(t)
        # A lump with a few flat sides.
        way = np.arctan2(v, u)
        sides = 1 + 0.16 * np.cos(way * 3 + rng.uniform(0, 6)) + 0.10 * np.cos(way * 5 + rng.uniform(0, 6))
        dome = np.clip(1 - (u * u + v * v) / (wide * sides) ** 2, 0, 1)
        tilt = 1 + (u * rng.normal() + v * rng.normal()) / wide * 0.35
        high[y0:y1, x0:x1] = np.maximum(high[y0:y1, x0:x1], np.where(dome > 0, high[y0:y1, x0:x1] * 0.75 + dome ** 0.4 * wide * 1.15 * tilt + fine[y0:y1, x0:x1] * 0.5, -9))
        alpha[y0:y1, x0:x1] = np.maximum(alpha[y0:y1, x0:x1], np.clip(dome * 4, 0, 1))
    alpha *= np.clip((0.985 - r) * 14, 0, 1)
    dx = (np.roll(high, -1, 1) - np.roll(high, 1, 1)) * size / 4
    dy = (np.roll(high, -1, 0) - np.roll(high, 1, 0)) * size / 4
    n = 1 / np.sqrt(dx * dx + dy * dy + 1)
    return np.stack([gaussian_filter(alpha, 0.7), -dx * n * 0.5 + 0.5, dy * n * 0.5 + 0.5], axis=2)


def flying():
    """Three clouds of dust, a fountain of dirt, and a crater. Red: how thick. Green and blue: which way it looks."""
    sheet = np.zeros((512, 1024, 3))
    sheet[..., 1:] = 0.5
    sheet[0:256, 0:256], sheet[0:256, 256:512], sheet[256:512, 0:256] = puff(11), puff(12), puff(13)
    sheet[256:512, 256:512] = fountain(5)
    sheet[:, 512:] = crater()
    save('flying.jpg', (sheet[..., 0], sheet[..., 1], sheet[..., 2]), 88)


MAKERS = {'flying': flying, 'fur': fur, 'mud': mud, 'grass': grass, 'clearing': clearing}

if __name__ == '__main__':
    for name in sys.argv[1:] or MAKERS:
        MAKERS[name]()
