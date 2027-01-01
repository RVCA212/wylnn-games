"""
The gorilla's body under the fur: muscles as round shapes that melt into each
other, turned into a mesh. The head, hands and feet come from gorilla_shape.py.
"""
import numpy as np
from skimage.measure import marching_cubes

from gorilla_shape import JOINTS


def ball(p, centre, radii, tilt=0.0):
    """Distance to an ellipsoid, about right near its surface. `tilt` leans it forward, in radians."""
    q = p - np.array(centre)
    if tilt:
        c, s = np.cos(tilt), np.sin(tilt)
        q = np.stack([q[..., 0], c * q[..., 1] + s * q[..., 2], -s * q[..., 1] + c * q[..., 2]], axis=-1)
    r = np.array(radii)
    k0 = np.linalg.norm(q / r, axis=-1)
    k1 = np.linalg.norm(q / (r * r), axis=-1)
    return k0 * (k0 - 1) / np.maximum(k1, 1e-6)


def limb(p, a, b, ra, rb):
    """Distance to a rod that is `ra` thick at a and `rb` at b."""
    a, b = np.array(a), np.array(b)
    way = b - a
    t = np.clip(((p - a) @ way) / (way @ way), 0, 1)
    return np.linalg.norm(p - (a + t[..., None] * way), axis=-1) - (ra + (rb - ra) * t)


def melt(a, b, k):
    """Both shapes, with a soft fillet of size k where they meet."""
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b + (a - b) * h - k * h * (1 - h)


def body(p):
    """Distance to the gorilla's body. He is the same on both sides, so only one is written down."""
    p = p.copy()
    p[..., 0] = np.abs(p[..., 0])
    j = {name: np.array(ends[0]) for name, ends in JOINTS.items()}
    shoulder, elbow, wrist = j['upperarm_l'], j['lowerarm_l'], j['hand_l']
    hip, knee, ankle = j['thigh_l'], j['calf_l'], j['foot_l']

    def on(a, b, t, out=(0, 0, 0)):
        return a + (b - a) * t + np.array(out)

    d = ball(p, (0, 1.78, -0.01), (0.50, 0.50, 0.39))                                   # rib cage
    d = melt(d, ball(p, (0, 1.42, 0.08), (0.46, 0.44, 0.41)), 0.16)                     # belly
    d = melt(d, ball(p, (0, 1.10, -0.03), (0.37, 0.27, 0.29)), 0.12)                    # pelvis
    d = melt(d, ball(p, (0.21, 1.95, 0.16), (0.31, 0.22, 0.20), 0.2), 0.12)             # chest muscles
    d = melt(d, ball(p, (0.36, 1.76, -0.12), (0.19, 0.38, 0.20)), 0.08)                 # broad back
    d = melt(d, ball(p, (0.19, 2.00, -0.24), (0.24, 0.27, 0.17)), 0.08)                 # shoulder blades
    d = melt(d, ball(p, (0.17, 1.06, -0.16), (0.20, 0.23, 0.18)), 0.08)                 # behind
    d = melt(d, limb(p, (0, 2.02, -0.12), (0, 2.42, -0.03), 0.34, 0.215), 0.12)         # bull neck
    d = melt(d, limb(p, (0.34, 2.17, -0.08), (0.02, 2.38, -0.06), 0.19, 0.20), 0.10)    # from the shoulders up to the skull
    d = melt(d, ball(p, shoulder + (0.06, 0.01, 0.00), (0.235, 0.25, 0.235)), 0.08)     # round shoulders
    d = melt(d, limb(p, shoulder, on(shoulder, elbow, 0.5), 0.21, 0.185), 0.05)         # upper arms
    d = melt(d, limb(p, on(shoulder, elbow, 0.5), elbow, 0.19, 0.155), 0.07)
    d = melt(d, limb(p, on(shoulder, elbow, 0.3, (0.05, 0.03, -0.08)), on(shoulder, elbow, 0.8, (0.02, 0.0, -0.05)), 0.13, 0.10), 0.05)
    d = melt(d, limb(p, on(shoulder, elbow, 0.35, (-0.02, 0, 0.09)), on(shoulder, elbow, 0.75, (-0.01, 0, 0.07)), 0.11, 0.09), 0.05)
    d = melt(d, limb(p, elbow, on(elbow, wrist, 0.35), 0.155, 0.182), 0.08)             # forearms
    d = melt(d, limb(p, on(elbow, wrist, 0.35), on(elbow, wrist, 0.98), 0.182, 0.125), 0.05)
    d = melt(d, limb(p, hip, on(hip, knee, 0.45), 0.235, 0.215), 0.07)                  # thighs
    d = melt(d, limb(p, on(hip, knee, 0.45), knee, 0.215, 0.16), 0.08)
    d = melt(d, limb(p, knee, on(knee, ankle, 0.35, (0, 0, -0.03)), 0.155, 0.155), 0.08)  # shins
    d = melt(d, limb(p, on(knee, ankle, 0.35, (0, 0, -0.035)), on(knee, ankle, 0.98), 0.148, 0.10), 0.05)
    return d


def body_mesh(size=0.02):
    """Points and triangles of the body, with a point about every `size` metres."""
    low, high = np.array([-1.42, 0.0, -0.75]), np.array([1.42, 2.85, 0.85])
    count = np.round((high - low) / size).astype(int) + 1
    axes = [low[i] + np.arange(count[i]) * size for i in range(3)]
    grid = np.stack(np.meshgrid(*axes, indexing='ij'), axis=-1)
    field = np.concatenate([body(part) for part in np.array_split(grid, 16)])
    points, faces, _, _ = marching_cubes(field, 0.0, spacing=(size,) * 3)
    return points + low, faces
