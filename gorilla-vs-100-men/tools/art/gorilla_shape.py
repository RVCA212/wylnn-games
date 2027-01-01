"""
The gorilla's body, out of the same base mesh as the men. A gorilla has every
part that a man has, only in other sizes: the arms grow, the legs shrink, the
neck goes, and the face is pulled forward over a heavy jaw.

Everything here is in metres, y up, looking along +z, feet on the ground.
"""
import numpy as np

import human


def smooth_step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def turn(a, b):
    """The rotation that takes direction a to direction b."""
    a, b = a / np.linalg.norm(a), b / np.linalg.norm(b)
    v, c = np.cross(a, b), float(np.dot(a, b))
    k = np.array([[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]])
    return np.eye(3) + k + k @ k / (1 + c)


# The gorilla's joints in the pose in which he is built: upright, arms hanging away from the body.
JOINTS = {
    'pelvis': ((0, 1.10, 0.00), (0, 1.32, -0.05)),
    'spine_01': ((0, 1.32, -0.05), (0, 1.56, -0.06)),
    'spine_02': ((0, 1.56, -0.06), (0, 1.80, -0.06)),
    'spine_03': ((0, 1.80, -0.06), (0, 2.12, -0.04)),
    'neck_01': ((0, 2.20, 0.03), (0, 2.34, 0.17)),
    'head': ((0, 2.34, 0.17), (0, 2.672, 0.19)),
    'clavicle_l': ((0.06, 2.12, 0.06), (0.40, 2.12, -0.02)),
    'upperarm_l': ((0.40, 2.12, -0.02), (0.84, 1.60, -0.02)),
    'lowerarm_l': ((0.84, 1.60, -0.02), (1.14, 1.12, 0.26)),
    'hand_l': ((1.14, 1.12, 0.26), (1.195, 1.02, 0.345)),
    'thigh_l': ((0.22, 1.10, 0.00), (0.36, 0.56, 0.10)),
    'calf_l': ((0.36, 0.56, 0.10), (0.42, 0.12, 0.00)),
    'foot_l': ((0.42, 0.12, 0.00), (0.45, 0.03, 0.22)),
    'ball_l': ((0.45, 0.03, 0.22), (0.47, 0.03, 0.34)),
}
# How much wider than in the man every part gets, across the bone: (sideways, front to back).
WIDE = {
    'pelvis': (2.05, 2.1), 'spine_01': (2.5, 2.7), 'spine_02': (2.45, 2.75), 'spine_03': (2.15, 2.45),
    'neck_01': (3.3, 3.2), 'head': (2.36, 2.3), 'clavicle_l': (2.3, 2.3), 'upperarm_l': (2.35, 2.35),
    'lowerarm_l': (2.6, 2.6), 'hand_l': (3.0, 3.1), 'thigh_l': (1.9, 1.95), 'calf_l': (1.75, 1.75),
    'foot_l': (2.3, 1.9), 'ball_l': (2.3, 1.9),
}
FINGERS = ('thumb', 'index', 'middle', 'ring', 'pinky')


def body_maps(points):
    """For every bone of the man: how its surroundings move to become the gorilla's. Returns {bone: (matrix, from, to)}."""
    ends = human.bone_ends(points)
    maps = {}
    for bone, (a, b) in ends.items():
        side = bone[-2:] if bone[-2:] in ('_l', '_r') else ''
        left = bone[:-2] + '_l' if side else bone
        flip = np.array([-1, 1, 1]) if side == '_r' else np.ones(3)
        if left not in JOINTS:
            continue
        na, nb = np.array(JOINTS[left][0]) * flip, np.array(JOINTS[left][1]) * flip
        a, b = a * 0.1, b * 0.1
        old, new = b - a, nb - na
        way = old / np.linalg.norm(old)
        long = np.linalg.norm(new) / np.linalg.norm(old)
        # A frame along the bone: its way, sideways, and front to back.
        front = np.array([0, 0, 1.0]) if abs(way[2]) < 0.8 else np.array([0, 1.0, 0])
        across = np.cross(front, way)
        across /= np.linalg.norm(across)
        front = np.cross(way, across)
        wide, deep = WIDE[left]
        frame = np.stack([way, across, front])
        stretch = frame.T @ np.diag([long, wide, deep]) @ frame
        maps[bone] = (turn(old, new) @ stretch, a, na)
    for side in ('_l', '_r'):
        # A gorilla's fingers are thick and short. They follow the hand.
        matrix, a, na = maps['hand' + side]
        for finger in FINGERS:
            for part in ('_01', '_02', '_03'):
                maps[finger + part + side] = (matrix, a, na)
    return maps


def skin(points, maps):
    """The points moved along with the bones, softly from one to the next."""
    table = {bone: bone for bone in maps}
    weights, bones = human.weights_for(table)
    loose = weights.sum(axis=1) < 0.5
    found = np.zeros_like(points)
    metres = points * 0.1
    for at, bone in enumerate(bones):
        matrix, a, na = maps[bone]
        found += weights[:, at:at + 1] * ((metres - a) @ matrix.T + na)
    found[loose] = metres[loose]
    return found


def neighbours(faces, count):
    """Which points are joined by an edge, as a sparse matrix whose rows add up to one."""
    from scipy.sparse import coo_matrix, diags
    a, b = [], []
    for face in faces:
        for i in range(len(face)):
            a += (face[i], face[(i + 1) % len(face)])
            b += (face[(i + 1) % len(face)], face[i])
    found = coo_matrix((np.ones(len(a)), (a, b)), shape=(count, count)).tocsr()
    found.data[:] = 1
    total = np.asarray(found.sum(axis=1)).ravel()
    return diags(1 / np.maximum(total, 1)) @ found


def relax(points, join, strength, rounds=10):
    """Smooths the points, each with its own strength from 0 to 1, without shrinking much."""
    for _ in range(rounds):
        for push in (0.55, -0.57):
            points = points + (strength * push)[:, None] * (join @ points - points)
    return points


class Warp:
    """A smooth bend of space that takes every `start` to its `goal`, and leaves far places alone."""

    def __init__(self, pairs, reach):
        start, goal = [], []
        for a, b in pairs:
            start.append(a)
            goal.append(b)
            if abs(a[0]) > 1e-6:
                start.append((-a[0], a[1], a[2]))
                goal.append((-b[0], b[1], b[2]))
        self.start, goal = np.array(start, dtype=float), np.array(goal, dtype=float)
        self.reach = reach
        n = len(start)
        kernel = self.kernel(self.start)
        ones = np.hstack([np.ones((n, 1)), self.start])
        system = np.block([[kernel + np.eye(n) * 1e-3, ones], [ones.T, np.zeros((4, 4))]])
        self.solved = np.linalg.solve(system, np.vstack([goal - self.start, np.zeros((4, 3))]))

    def kernel(self, points):
        far = np.linalg.norm(points[:, None] - self.start[None], axis=2) / self.reach
        return np.sqrt(far * far + 0.01)

    def __call__(self, points):
        found = self.kernel(points) @ self.solved[:-4]
        return points + found + np.hstack([np.ones((len(points), 1)), points]) @ self.solved[-4:]


# The head, in the man's own decimetres: where a place of his face is, and where it goes in the gorilla's.
FACE = [
    # the middle line, from the crest down to the throat
    ((0, 10.01, 0.46), (0, 10.34, -0.10)),
    ((0, 9.72, 1.18), (0, 9.90, 0.72)),
    ((0, 9.36, 1.51), (0, 9.50, 1.30)),
    ((0, 9.20, 1.56), (0, 9.33, 1.62)),
    ((0, 9.06, 1.57), (0, 9.17, 1.86)),
    ((0, 8.88, 1.54), (0, 8.92, 1.70)),
    ((0, 8.64, 1.62), (0, 8.72, 1.80)),
    ((0, 8.46, 1.73), (0, 8.60, 2.00)),
    ((0, 8.28, 1.62), (0, 8.33, 2.18)),
    ((0, 8.16, 1.69), (0, 8.04, 2.38)),
    ((0, 8.02, 1.66), (0, 7.86, 2.32)),
    ((0, 7.76, 1.56), (0, 7.56, 2.06)),
    ((0, 7.62, 1.25), (0, 7.38, 1.62)),
    ((0, 7.56, 0.98), (0, 7.22, 1.15)),
    ((0, 9.24, -0.47), (0, 9.58, -0.90)),
    ((0, 8.52, -0.36), (0, 8.80, -1.05)),
    ((0, 7.92, -0.30), (0, 8.10, -1.15)),
    # the side of the head
    ((0.52, 9.75, 0.50), (0.42, 9.90, -0.04)),
    ((0.45, 9.55, 1.15), (0.42, 9.66, 0.84)),
    ((0.70, 9.30, 0.35), (0.74, 9.42, 0.10)),
    ((0.62, 9.20, 1.00), (0.66, 9.28, 1.02)),
    ((0.42, 9.28, 1.38), (0.45, 9.36, 1.36)),
    ((0.56, 9.00, 1.30), (0.74, 9.10, 1.60)),
    ((0.30, 9.08, 1.53), (0.36, 9.19, 1.90)),
    ((0.29, 8.86, 1.45), (0.31, 8.87, 1.52)),
    ((0.29, 8.72, 1.50), (0.33, 8.70, 1.66)),
    ((0.62, 8.62, 1.18), (0.84, 8.64, 1.44)),
    ((0.48, 8.32, 1.34), (0.68, 8.28, 1.86)),
    ((0.24, 8.38, 1.52), (0.43, 8.46, 1.98)),
    ((0.16, 8.55, 1.55), (0.30, 8.66, 1.86)),
    ((0.12, 8.26, 1.60), (0.17, 8.32, 2.15)),
    ((0.28, 8.10, 1.48), (0.56, 7.94, 2.02)),
    ((0.24, 7.80, 1.45), (0.46, 7.62, 1.94)),
    ((0.50, 7.90, 0.95), (0.82, 7.82, 1.28)),
    ((0.62, 8.20, 0.55), (0.92, 8.20, 0.66)),
    ((0.80, 8.70, 0.36), (0.97, 8.92, 0.40)),
    ((0.84, 8.95, 0.36), (1.01, 9.10, 0.37)),
    ((0.72, 8.45, 0.42), (0.92, 8.76, 0.48)),
]
# What opens with the jaw, and what the anger pulls up.
JAW = ('jaw', 'oris01', 'oris02', 'oris06.L', 'oris06.R', 'oris07.L', 'oris07.R', 'special04', 'tongue00', 'tongue01', 'tongue02', 'tongue03', 'tongue04',
       'tongue05.L', 'tongue05.R', 'tongue06.L', 'tongue06.R', 'tongue07.L', 'tongue07.R')
CORNER = ('risorius03.L', 'risorius03.R', 'levator05.L', 'levator05.R')
LOWER_LIP = ('oris01', 'oris02', 'oris06.L', 'oris06.R', 'oris07.L', 'oris07.R')
LIFT = ('oris03.L', 'oris03.R', 'oris04.L', 'oris04.R', 'oris05', 'oris06', 'levator03.L', 'levator03.R', 'levator04.L', 'levator04.R')
NOSE = ('levator02.L', 'levator02.R', 'levator06.L', 'levator06.R')
BROW = ('oculi01.L', 'oculi01.R', 'oculi02.L', 'oculi02.R')


# How far the jaw drops, in radians.
OPEN = 0.62


def face_weights(names):
    """How much every point of the base mesh goes along with these bones of the fine rig."""
    found = np.zeros(19158)
    for bone in names:
        entries = np.array(human.rig_weights('default').get(bone, [])).reshape(-1, 2)
        np.add.at(found, entries[:, 0].astype(int), entries[:, 1])
    return np.clip(found, 0, 1)


def swing(points, about, angle):
    """Turned around the sideways axis through `about`: a positive angle drops the chin."""
    c, s = np.cos(angle), np.sin(angle)
    q = points - about
    return np.stack([q[:, 0], c * q[:, 1] - s * q[:, 2], s * q[:, 1] + c * q[:, 2]], axis=1) + about


def roar(points, open_by=OPEN):
    """The same gorilla with his mouth wide open. In metres."""
    about = human.joint(points, 'joint-mouth')
    found = points.copy()
    low, corner, lift, nose, brow = (face_weights(names)[:, None] for names in (JAW, CORNER, LIFT, NOSE, BROW))
    drop = np.clip(low + 0.40 * corner, 0, 1)
    # The lower lip lets go of the teeth.
    hung = points + face_weights(LOWER_LIP)[:, None] * np.array([0, -0.040, -0.004])
    found += drop * (swing(hung, about, open_by) - points)
    side = np.sign(points[:, :1])
    found += lift * np.array([0, 0.050, 0.012])
    found += corner * (np.array([0, 0.012, -0.022]) + side * np.array([0.022, 0, 0]))
    found += nose * np.array([0, 0.020, 0.0])
    found += brow * np.array([0, -0.014, 0.014])
    return found


def build(extra=None):
    """The gorilla as points of the base mesh: (the man he was, the gorilla, weights, bones)."""
    shape = human.macro('african', muscle=1, weight=0.85, height=0.5)
    shape.update({
        'nose/nose-scale-horiz-incr': 0.9, 'nose/nose-flaring-incr': 1.0, 'nose/nose-base-up': 1.0, 'nose/nose-nostrils-width-incr': 1.0,
        'nose/nose-nostrils-angle-up': 1.0, 'mouth/mouth-scale-horiz-incr': 0.6, 'eyes/l-eye-scale-decr': 0.5, 'eyes/r-eye-scale-decr': 0.5,
        'ears/l-ear-scale-decr': 0.7, 'ears/r-ear-scale-decr': 0.7, 'hands/l-hand-fingers-length-decr': 0.7, 'hands/r-hand-fingers-length-decr': 0.7,
        'hands/l-hand-fingers-diameter-incr': 1.0, 'hands/r-hand-fingers-diameter-incr': 1.0,
    })
    shape.update(extra or {})
    man = human.shape(shape)
    weights, bones = human.weights_for({bone: bone for bone in body_maps(man)})
    head = weights[:, bones.index('head')]
    # The face first, in the man's own size.
    bent = Warp(FACE, 1.0)(man)
    near = smooth_step(7.0, 7.9, man[:, 1]) * smooth_step(-1.6, -0.2, man[:, 2] + (man[:, 1] - 7.0) * 1.2)
    part = np.maximum(head, near)[:, None] * (np.abs(man[:, :1]) < 1.3)
    faced = man + (bent - man) * part
    return man, skin(faced, body_maps(man)), weights, bones


# ---- The chisel: what the man's face has no points for. Places are those of FACE, on the gorilla's side.

def place(maps, points):
    """From the decimetres of FACE to metres on the finished gorilla."""
    matrix, a, na = maps['head']
    return (np.asarray(points, dtype=float) * 0.1 - a) @ matrix.T + na


def along(points, path):
    """Distance of every point to a line through the places of `path`."""
    best = np.full(len(points), 1e9)
    for a, b in zip(path[:-1], path[1:]):
        way = b - a
        t = np.clip((points - a) @ way / (way @ way), 0, 1)
        best = np.minimum(best, np.linalg.norm(points - (a + t[:, None] * way), axis=1))
    return best


# (path, radius, how far out along the skin, how far along z), in decimetres of FACE. Each one counts on both sides.
STROKES = [
    # the thick rims around the nostrils, and the holes themselves
    ([(0.06, 8.60, 2.06), (0.19, 8.69, 2.02), (0.35, 8.63, 1.98), (0.44, 8.47, 1.97), (0.40, 8.33, 2.05)], 0.105, 0.075, 0.02),
    ([(0.12, 8.49, 2.10), (0.21, 8.53, 2.08), (0.30, 8.47, 2.06)], 0.085, 0.0, -0.20),
    ([(0.0, 8.66, 1.98), (0.0, 8.44, 2.12)], 0.05, 0.0, 0.04),
    ([(0.08, 8.79, 1.84), (0.32, 8.79, 1.82), (0.55, 8.60, 1.84), (0.55, 8.34, 1.95)], 0.07, -0.045, 0.0),
    # the heavy bar over the eyes
    ([(0.0, 9.13, 1.84), (0.34, 9.17, 1.86), (0.64, 9.10, 1.70), (0.78, 8.95, 1.50)], 0.17, 0.060, 0.02),
    ([(0.0, 9.36, 1.62), (0.36, 9.40, 1.54), (0.62, 9.32, 1.32)], 0.13, -0.035, 0.0),
    ([(0.0, 9.15, 1.9), (0.0, 8.98, 1.8)], 0.06, -0.04, 0.0),
    # bags under the eyes
    ([(0.14, 8.75, 1.66), (0.33, 8.66, 1.70), (0.54, 8.72, 1.58)], 0.055, 0.032, 0.0),
    ([(0.13, 8.69, 1.72), (0.34, 8.59, 1.76), (0.60, 8.66, 1.62)], 0.030, -0.030, 0.0),
    ([(0.20, 8.80, 1.60), (0.33, 8.765, 1.62), (0.46, 8.79, 1.56)], 0.022, -0.018, 0.0),
    # folds from the nose down past the mouth
    ([(0.50, 8.36, 1.96), (0.62, 8.15, 1.98), (0.68, 7.90, 1.86)], 0.060, -0.030, 0.0),
    ([(0.66, 8.40, 1.80), (0.76, 8.12, 1.78), (0.76, 7.86, 1.62)], 0.045, -0.022, 0.0),
    ([(0.0, 8.28, 2.26), (0.0, 8.08, 2.40)], 0.030, -0.018, 0.0),
    # lips
    ([(0.0, 8.03, 2.40), (0.30, 8.02, 2.28), (0.52, 7.97, 2.04)], 0.045, 0.022, 0.0),
    ([(0.0, 7.72, 2.24), (0.28, 7.72, 2.14), (0.46, 7.76, 1.98)], 0.050, -0.030, 0.0),
]


def chisel(points, normals, maps, only=None):
    """How far the strokes move every point. `normals` point out of the skin."""
    scale = np.linalg.norm(maps['head'][0][:, 0]) * 0.1
    moves = np.zeros_like(points)
    near = (points[:, 1] > 2.0) & (points[:, 2] > 0.1)
    for path, radius, out, forth in STROKES:
        for side in (1, -1):
            line = np.array(path) * np.array([side, 1, 1])
            if side < 0 and np.abs(line[:, 0]).max() < 1e-6:
                continue
            far = along(points[near], place(maps, line)) / (radius * scale)
            push = np.exp(-far * far * 1.2)[:, None]
            moves[near] += push * (normals[near] * out + np.array([0, 0, forth])) * scale
    return moves
