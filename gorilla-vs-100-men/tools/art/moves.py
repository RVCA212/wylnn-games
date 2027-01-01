"""
The motions of the men. Most come from two free libraries, moved over to the men's bones. The rest, like a kick or how a
man hangs on to a gorilla, is made here by hand.

    python tools/art/moves.py         assets/moves.glb
"""
import json
import os
import struct
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import human  # noqa: E402
import men  # noqa: E402
from pack import pack  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets')
FPS = 30
BONES, FLOOR = men.skeleton()
NAMES = [bone['name'] for bone in BONES]
PARENT = [bone['parent'] for bone in BONES]
FROM = np.array([bone['from'] for bone in BONES])
TO = np.array([bone['to'] for bone in BONES])
WAY = (TO - FROM) / np.linalg.norm(TO - FROM, axis=1, keepdims=True)
LONG = np.linalg.norm(TO - FROM, axis=1)
AT = {name: i for i, name in enumerate(NAMES)}


# ---- Turns

def unit(v):
    v = np.asarray(v, float)
    return v / max(np.linalg.norm(v), 1e-12)


def turn(axis, degrees):
    return men.turned(np.asarray(axis, float), np.radians(degrees))


def arc(a, b):
    """The shortest turn that takes direction a to b."""
    a, b = unit(a), unit(b)
    axis = np.cross(a, b)
    size = np.linalg.norm(axis)
    if size < 1e-8:
        return np.eye(3) if a @ b > 0 else turn(unit(np.cross(a, [0.3, 1, 0.2])), 180)
    return turn(axis, np.degrees(np.arctan2(size, a @ b)))


def to_quat(m):
    t = np.trace(m)
    if t > 0:
        s = np.sqrt(t + 1) * 2
        return np.array([(m[2, 1] - m[1, 2]) / s, (m[0, 2] - m[2, 0]) / s, (m[1, 0] - m[0, 1]) / s, s / 4])
    i = int(np.argmax(np.diag(m)))
    j, k = (i + 1) % 3, (i + 2) % 3
    s = np.sqrt(max(1 + m[i, i] - m[j, j] - m[k, k], 1e-12)) * 2
    q = np.zeros(4)
    q[i], q[j], q[k], q[3] = s / 4, (m[j, i] + m[i, j]) / s, (m[k, i] + m[i, k]) / s, (m[k, j] - m[j, k]) / s
    return q


def to_matrix(q):
    x, y, z, w = np.asarray(q, float) / np.linalg.norm(q)
    return np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - w * z), 2 * (x * z + w * y)], [2 * (x * y + w * z), 1 - 2 * (x * x + z * z), 2 * (y * z - w * x)], [2 * (x * z - w * y), 2 * (y * z + w * x), 1 - 2 * (x * x + y * y)]])


def blend(a, b, t):
    """Between two turns."""
    p, q = to_quat(a), to_quat(b)
    if p @ q < 0:
        q = -q
    return to_matrix(p * (1 - t) + q * t)


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


# ---- A pose: how far every bone is turned from the way it stands in the mesh, and where the hips are.

class Pose:
    def __init__(self, turns=None, hips=None):
        self.turns = [np.eye(3) for _ in NAMES] if turns is None else [t.copy() for t in turns]
        self.hips = FROM[0].copy() if hips is None else np.array(hips, float)

    def copy(self):
        return Pose(self.turns, self.hips)

    def joints(self):
        found = np.zeros((len(NAMES), 3))
        found[0] = self.hips
        for i in range(1, len(NAMES)):
            p = PARENT[i]
            found[i] = found[p] + self.turns[p] @ (FROM[i] - FROM[p])
        return found

    def tips(self):
        return self.joints() + np.array([self.turns[i] @ (TO[i] - FROM[i]) for i in range(len(NAMES))])

    def rows(self):
        found = np.zeros((len(NAMES), 3, 4), np.float32)
        joints = self.joints()
        for i, t in enumerate(self.turns):
            found[i, :, :3] = t
            found[i, :, 3] = joints[i] - t @ FROM[i]
        return found

    def mixed(self, other, t, only=None):
        made = Pose([blend(a, b, t) if only is None or NAMES[i] in only else a for i, (a, b) in enumerate(zip(self.turns, other.turns))], self.hips * (1 - t) + other.hips * t if only is None else self.hips)
        return made

    def upper(self, other, t=1.0):
        """This pose with the upper body of another."""
        made = self.copy()
        for i, name in enumerate(NAMES):
            if name in UPPER:
                made.turns[i] = blend(self.turns[i], self.turns[0] @ other.turns[0].T @ other.turns[i], t)
        return made

    def twist(self, angles):
        """Turns the spine, the chest and the head with everything on it: {bone: (axis, degrees)}."""
        made = self.copy()
        for name, (axis, degrees) in angles.items():
            by = turn(made.turns[AT[name]] @ np.array(axis, float), degrees)
            for i in below(AT[name]):
                made.turns[i] = by @ made.turns[i]
        return made

    def arm(self, side, upper, fore, hand=None):
        """Lays an arm: the ways of its two parts, seen from the chest (x to his left, y up, z forward). For the right arm x is to the right."""
        flip = np.array([1 if side == 'L' else -1, 1, 1])
        chest = self.turns[AT['chest']]
        self.limb(AT['arm' + side], chest @ unit(np.array(upper) * flip), chest @ unit(np.array(fore) * flip))
        self.turns[AT['hand' + side]] = self.turns[AT['fore' + side]].copy() if hand is None else turn(chest @ (np.array(hand[0], float) * [1, flip[0], flip[0]]), hand[1]) @ self.turns[AT['fore' + side]]
        return self

    def limb(self, first, upper, lower):
        second = first + 1
        for bone, way in ((first, upper), (second, lower)):
            self.turns[bone] = frame(way, np.cross(upper, lower)) @ frame(WAY[bone], np.cross(WAY[first], WAY[second])).T
        return self

    def leg(self, side, ankle, knee=(0, 0, 1), yaw=0.0, pitch=0.0):
        """Puts a foot in a place. The knee points to `knee`."""
        first = AT['thigh' + side]
        start = self.joints()[first]
        a, b = LONG[first], LONG[first + 1]
        reach = np.array(ankle, float) - start
        far = min(np.linalg.norm(reach), (a + b) * 0.998)
        way = unit(reach)
        front = unit(np.array(knee, float) - (np.array(knee, float) @ way) * way)
        cos = np.clip((a * a + far * far - b * b) / (2 * a * far), -1, 1)
        middle = way * cos * a + front * np.sqrt(1 - cos * cos) * a
        self.limb(first, unit(middle), unit(way * far - middle))
        self.turns[first + 2] = turn([0, 1, 0], yaw) @ turn([1, 0, 0], pitch)
        return self


UPPER = {'spine', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR'}


def below(i):
    found = [i]
    for k in range(i + 1, len(NAMES)):
        if PARENT[k] in found:
            found.append(k)
    return found


def frame(way, side):
    way = unit(way)
    side = unit(np.asarray(side) - (np.asarray(side) @ way) * way)
    return np.stack([way, side, np.cross(way, side)], axis=1)


# ---- The libraries

KINDS = {5120: np.int8, 5121: np.uint8, 5122: np.int16, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}
SIZES = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}


class Library:
    def __init__(self, path, bones):
        with open(path, 'rb') as file:
            raw = file.read()
        size = struct.unpack('<I', raw[12:16])[0]
        self.file = json.loads(raw[20:20 + size])
        self.data = raw[28 + size:]
        self.nodes = self.file['nodes']
        self.parent = {child: i for i, node in enumerate(self.nodes) for child in node.get('children', [])}
        skin = self.file['skins'][0]
        bind = self.read(skin['inverseBindMatrices']).reshape(-1, 4, 4).transpose(0, 2, 1)
        self.name = {node.get('name'): i for i, node in enumerate(self.nodes)}
        self.bind = {joint: np.linalg.inv(m) for joint, m in zip(skin['joints'], bind)}
        self.clips = {clip['name']: clip for clip in self.file['animations']}
        self.map = [self.name[bone] for bone in bones]
        self.root = self.name['root']
        ends = [self.name[n] for n in bones]
        # The bones of the library stand in another way than ours. The ways between their joints tell how.
        self.match = []
        for i, name in enumerate(NAMES):
            fix = np.eye(3)
            if name[:-1] in ('arm', 'fore', 'thigh', 'shin'):
                fix = arc(WAY[i], self.bind[ends[i + 1]][:3, 3] - self.bind[ends[i]][:3, 3])
            elif name[:-1] == 'hand':
                fix = arc(WAY[i], self.bind[ends[i]][:3, 3] - self.bind[ends[i - 1]][:3, 3])
            own = self.bind[ends[i]][:3, :3]
            own = own / np.linalg.norm(own, axis=0)
            self.match.append(own.T @ fix)
        self.size = FROM[0, 1] / self.bind[self.map[0]][1, 3]
        low = min(self.bind[self.map[AT['footL']]][1, 3], self.bind[self.map[AT['footR']]][1, 3])
        self.size = (FROM[0, 1] - FROM[AT['footL'], 1]) / (self.bind[self.map[0]][1, 3] - low)

    def read(self, index):
        entry = self.file['accessors'][index]
        view = self.file['bufferViews'][entry['bufferView']]
        start = view.get('byteOffset', 0) + entry.get('byteOffset', 0)
        kind, width = KINDS[entry['componentType']], SIZES[entry['type']]
        found = np.frombuffer(self.data, kind, entry['count'] * width, start).astype(float)
        if entry.get('normalized'):
            found = np.maximum(found / np.iinfo(kind).max, -1)
        return found.reshape(-1, width) if width > 1 else found

    def tracks(self, clip):
        found = {}
        for channel in clip['channels']:
            sampler = clip['samplers'][channel['sampler']]
            times, values = self.read(sampler['input']), self.read(sampler['output'])
            if sampler.get('interpolation') == 'CUBICSPLINE':
                values = values[1::3]
            found[channel['target']['node'], channel['target']['path']] = (times, values)
        return found

    def length(self, name):
        return max(self.read(s['input']).max() for s in self.clips[name]['samplers'])

    def poses(self, name, start=0.0, end=None, fps=FPS, still=True):
        """The clip as poses of a man. `still`: the root stays where it is."""
        tracks = self.tracks(self.clips[name])
        end = self.length(name) if end is None else end
        count = max(2, int(round((end - start) * fps)) + 1)
        return [self.pose(tracks, start + (end - start) * k / (count - 1), still) for k in range(count)]

    def pose(self, tracks, time, still):
        worlds = {}

        def value(node, path, rest):
            if (node, path) not in tracks:
                return np.array(self.nodes[node].get(path, rest), float)
            times, values = tracks[node, path]
            k = int(np.clip(np.searchsorted(times, time) - 1, 0, max(len(times) - 2, 0)))
            if len(times) == 1:
                return values[0]
            t = np.clip((time - times[k]) / max(times[k + 1] - times[k], 1e-9), 0, 1)
            a, b = values[k], values[k + 1]
            if path == 'rotation':
                b = -b if a @ b < 0 else b
                found = a * (1 - t) + b * t
                return found / np.linalg.norm(found)
            return a * (1 - t) + b * t

        def world(node):
            if node not in worlds:
                own = np.eye(4)
                own[:3, :3] = to_matrix(value(node, 'rotation', [0, 0, 0, 1])) * value(node, 'scale', [1, 1, 1])
                own[:3, 3] = value(node, 'translation', [0, 0, 0])
                worlds[node] = world(self.parent[node]) @ own if node in self.parent else own
            return worlds[node]

        made = Pose()
        for i, joint in enumerate(self.map):
            m = world(joint)[:3, :3]
            made.turns[i] = (m / np.linalg.norm(m, axis=0)) @ self.match[i]
        root = world(self.root)[:3, 3] if still else np.zeros(3)
        place = world(self.map[0])[:3, 3] - root * [1, 0, 1]
        made.hips = np.array([place[0], 0, place[2]]) * self.size
        feet = min(world(self.map[AT['footL']])[1, 3], world(self.map[AT['footR']])[1, 3])
        rest = self.bind[self.map[AT['footL']]][1, 3]
        made.hips[1] = (place[1] - rest) * self.size + FROM[AT['footL'], 1]
        # Our legs are not quite like theirs. The lower foot decides how high the hips are.
        upright = np.clip((made.hips[1] - 0.45) / 0.25, 0, 1)
        joints = made.joints()
        made.hips[1] += upright * ((feet - rest) * self.size + FROM[AT['footL'], 1] - min(joints[AT['footL'], 1], joints[AT['footR'], 1]))
        return made


SOURCE = human.SOURCE
ONE = os.path.join(SOURCE, 'anim/ual1/Animation Library[Standard]/Godot/AnimationLibrary_Godot_Standard.glb')
TWO = os.path.join(SOURCE, 'anim/ual2/Universal Animation Library 2 [Standard]/Unreal-Godot/UAL2_Standard.glb')


def libraries():
    one = Library(ONE, ['DEF-hips', 'DEF-spine.002', 'DEF-spine.003', 'DEF-head'] + [f'DEF-{b}.{s}' for s in 'LR' for b in ('upper_arm', 'forearm', 'hand')] + [f'DEF-{b}.{s}' for s in 'LR' for b in ('thigh', 'shin', 'foot')])
    two = Library(TWO, ['pelvis', 'spine_02', 'spine_03', 'Head'] + [f'{b}_{s}' for s in 'lr' for b in ('upperarm', 'lowerarm', 'hand')] + [f'{b}_{s}' for s in 'lr' for b in ('thigh', 'calf', 'foot')])
    return one, two


# ---- Motions

def keyed(keys, seconds, loop=False):
    """Poses at some moments, [(time, pose)], and everything between them."""
    count = int(round(seconds * FPS)) + 1
    found = []
    for k in range(count):
        t = k / FPS
        for (t0, a), (t1, b) in zip(keys, keys[1:]):
            if t <= t1 or (t1, b) == keys[-1]:
                found.append(a.mixed(b, ease((t - t0) / max(t1 - t0, 1e-6))))
                break
    return found


def speed(poses):
    """How fast a man has to go so that his feet do not slide, in metres a second."""
    feet = np.array([[pose.tips()[AT['foot' + s]] for s in 'LR'] for pose in poses])
    way = np.diff(feet, axis=0) * FPS
    low = feet[:-1, :, 1] < feet[:, :, 1].min() + 0.045
    back = -way[..., 2][low]
    return float(np.median(back)) if len(back) else 0.0


# The places that the game's tumbling bodies are made of, see src/sim/tumble.ts: the head, then shoulder, elbow and hand, and
# hip, knee and ankle, each time left before right.
def particles(pose):
    joints, tips = pose.joints(), pose.tips()
    hand = lambda s: joints[AT['hand' + s]] * 0.45 + tips[AT['hand' + s]] * 0.55
    head = joints[AT['head']] * 0.3 + tips[AT['head']] * 0.7
    found = [head]
    for s in 'LR':
        found += [joints[AT['arm' + s]], joints[AT['fore' + s]], hand(s)]
    for s in 'LR':
        found += [joints[AT['thigh' + s]], joints[AT['shin' + s]], joints[AT['foot' + s]]]
    return np.array(found)


def wave(k, count, turns=1, shift=0.0):
    return np.sin(2 * np.pi * (k / count * turns + shift))


def planted(pose, like):
    """Keeps the feet where they are in another pose, whatever the hips do."""
    joints = like.joints()
    for s in 'LR':
        thigh = AT['thigh' + s]
        ankle = joints[thigh + 2]
        knee = joints[thigh + 1] - (joints[thigh] + ankle) / 2
        foot = like.turns[thigh + 2].copy()
        pose.leg(s, ankle, knee=knee + np.array([0, 0, 0.02]))
        pose.turns[thigh + 2] = foot
    return pose


def guard(pose, lift=0.0):
    """Fists up."""
    pose.arm('L', [0.30, -0.72 + lift, 0.55], [-0.28, 0.80, 0.52])
    pose.arm('R', [0.42, -0.80 + lift, 0.30], [-0.30, 0.84, 0.46])
    return pose


def motions():
    one, two = libraries()
    found = {}

    def put(name, poses, loop=False, **more):
        found[name] = (poses, loop, more)

    def loop(name, count, make, **more):
        put(name, [make(k, count) for k in range(count)] + [make(0, count)], True, **more)
    put('idle', one.poses('Idle_Loop', fps=20), True, fps=20)
    for name, clip in (('walk', 'Walk_Loop'), ('jog', 'Jog_Fwd_Loop'), ('sprint', 'Sprint_Loop')):
        put(name, one.poses(clip), True)
    put('jab', one.poses('Punch_Jab', 0.05, 0.80))
    put('cross', one.poses('Punch_Cross', 0.05, 0.90))
    put('hook', two.poses('Melee_Hook', 0.05) + two.poses('Melee_Hook_Rec')[1:])
    put('push', one.poses('Push_Loop', fps=20), True, fps=20)
    put('hitChest', one.poses('Hit_Chest'))
    put('hitHead', one.poses('Hit_Head'))
    put('chop', two.poses('TreeChopping_Loop'), True)
    put('throw', two.poses('OverhandThrow', 0.0, 1.25))
    put('fold', two.poses('Idle_FoldArms_Loop', fps=15), True, fps=15)
    rise = two.poses('LayToIdle', 0.0, 1.45)
    put('rise', rise, hips=np.round(rise[0].hips, 3).tolist())

    # Ready for a fight, on his toes.
    fist = one.poses('Punch_Jab')[0]

    def ready(k, n):
        pose = fist.copy()
        pose.hips += [0.02 * wave(k, n), -0.018 + 0.018 * wave(k, n, 2, 0.25), 0.015 * wave(k, n, 1, 0.3)]
        pose = pose.twist({'spine': ([0, 1, 0], 3 * wave(k, n)), 'chest': ([1, 0, 0], 2 * wave(k, n, 2)), 'foreL': ([1, 0, 0], 5 * wave(k, n, 2, 0.1)), 'foreR': ([1, 0, 0], 5 * wave(k, n, 2, 0.4))})
        return planted(pose, fist)
    loop('ready', 33, ready)

    # Round the gorilla sideways, with an eye on him: the legs walk one way, the chest looks the other.
    walk = one.poses('Walk_Loop', fps=36)[:-1]
    for name, way in (('circleL', -1), ('circleR', 1)):
        def circle(k, n, way=way):
            pose = walk[k].upper(walk[k].copy())
            pose = pose.twist({'hips': ([0, 1, 0], 0), 'spine': ([0, 1, 0], way * 22), 'chest': ([0, 1, 0], way * 26), 'head': ([0, 1, 0], way * 22)})
            return guard(pose, 0.05 * wave(k, n, 2))
        loop(name, len(walk), circle)

    def backward(k, n):
        return guard(walk[-k % n].twist({'spine': ([1, 0, 0], 8)}), 0.05 * wave(k, n, 2))
    loop('back', len(walk), backward)

    # Screaming towards him, and screaming away from him.
    sprint = one.poses('Sprint_Loop')[:-1]

    def rush(k, n):
        pose = sprint[k].copy()
        pose.arm('L', [0.55, 0.42 + 0.18 * wave(k, n), 0.80], [0.10, 0.90, 0.55 + 0.25 * wave(k, n)])
        pose.arm('R', [0.50, 0.50 - 0.18 * wave(k, n), 0.75], [0.05, 0.95, 0.45 - 0.25 * wave(k, n)])
        return pose.twist({'head': ([1, 0, 0], -12)})
    loop('rush', len(sprint), rush)

    def flee(k, n):
        pose = sprint[k].twist({'spine': ([1, 0, 0], -10), 'chest': ([1, 0, 0], -6)})
        pose.arm('L', [0.72 + 0.2 * wave(k, n), 0.75, 0.10], [-0.10 + 0.4 * wave(k, n, 1, 0.1), 1.0, 0.22])
        pose.arm('R', [0.72 - 0.2 * wave(k, n), 0.80, 0.05], [-0.05 - 0.4 * wave(k, n, 1, 0.1), 1.0, 0.18])
        return pose
    loop('flee', len(sprint), flee)

    # A kick from the front.
    lifted = fist.twist({'spine': ([1, 0, 0], -8), 'chest': ([0, 1, 0], 14)})
    lifted.hips += [0.03, 0.03, 0.05]
    lifted = planted(lifted, fist)
    lifted.limb(AT['thighR'], unit([-0.12, 0.10, 1.0]), unit([0.02, -1.0, 0.12]))
    lifted.turns[AT['footR']] = turn([1, 0, 0], -20)
    out = fist.twist({'spine': ([1, 0, 0], -18), 'chest': ([0, 1, 0], 22)})
    out.hips += [0.03, 0.06, 0.16]
    out = planted(out, fist)
    out.limb(AT['thighR'], unit([-0.06, 0.05, 1.0]), unit([-0.02, 0.06, 1.0]))
    out.turns[AT['footR']] = turn([1, 0, 0], -75)
    put('kick', keyed([(0, fist), (0.20, lifted), (0.32, out), (0.42, out), (0.58, lifted), (0.90, fist)], 0.90))

    # A leap at him, with the arms out to hold on.
    low = fist.twist({'spine': ([1, 0, 0], 22)})
    low.hips += [0, -0.20, 0.05]
    low = planted(low, fist)
    low.arm('L', [0.30, -0.8, -0.5], [0.1, -0.7, 0.6])
    low.arm('R', [0.30, -0.8, -0.5], [0.1, -0.7, 0.6])
    fly = Pose(hips=[0, 1.05, 0.10])
    fly.turns = [turn([1, 0, 0], 24) for _ in NAMES]
    fly = fly.twist({'head': ([1, 0, 0], -26)})
    fly.arm('L', [0.42, 0.50, 1.0], [0.10, 0.35, 1.0])
    fly.arm('R', [0.42, 0.55, 1.0], [0.10, 0.40, 1.0])
    fly.limb(AT['thighL'], unit([0.16, -0.75, 0.65]), unit([0.02, -0.85, -0.55]))
    fly.limb(AT['thighR'], unit([-0.14, -0.95, -0.25]), unit([-0.02, -0.65, -0.80]))
    fly.turns[AT['footL']] = turn([1, 0, 0], 40)
    fly.turns[AT['footR']] = turn([1, 0, 0], 65)
    put('leap', keyed([(0, fist), (0.14, low), (0.34, fly), (0.7, fly)], 0.7))

    # Holding on. Arms and legs go round whatever is in front of his chest.
    def hug(k, n, wild=1.0, pound=False):
        pose = Pose(hips=[0.02 * wild * wave(k, n), FROM[0, 1] + 0.02 * wave(k, n, 2), 0])
        pose = pose.twist({'hips': ([0, 0, 1], 6 * wild * wave(k, n)), 'spine': ([0, 0, 1], -5 * wild * wave(k, n, 1, 0.15)), 'chest': ([1, 0, 0], 10 + 4 * wave(k, n, 2)), 'head': ([0, 1, 0], 38 + 8 * wave(k, n, 1, 0.3))})
        pose = pose.twist({'head': ([1, 0, 0], -8 + 6 * wave(k, n, 2, 0.2))})
        pose.arm('L', [0.80, 0.22 + 0.06 * wave(k, n), 0.70], [-0.42, 0.18, 0.90])
        pose.arm('R', [0.80, 0.10 - 0.06 * wave(k, n), 0.72], [-0.42, 0.10, 0.90])
        if pound:
            up = 0.5 + 0.5 * np.cos(2 * np.pi * k / n)
            down = np.clip(1.25 * (1 - up), 0, 1)
            pose.arm('R', [0.55 - 0.1 * down, 0.95 - 0.85 * down, 0.15 + 0.75 * down], [-0.15, 0.9 - 0.85 * down, 0.1 + 0.9 * down])
        l, r = wave(k, n, 1, 0.1) * 0.12 * wild, wave(k, n, 1, 0.55) * 0.12 * wild
        pose.limb(AT['thighL'], unit([0.62, -0.42 + l, 0.75]), unit([-0.22, -0.85, 0.28 + l]))
        pose.limb(AT['thighR'], unit([-0.62, -0.50 + r, 0.72]), unit([0.22, -0.90, 0.20 + r]))
        pose.turns[AT['footL']], pose.turns[AT['footR']] = turn([1, 0, 0], 35), turn([1, 0, 0], 30)
        return pose
    loop('hug', 30, hug)
    loop('pound', 24, lambda k, n: hug(k, n, 0.8, True))

    def dangle(k, n):
        pose = Pose(hips=[0.03 * wave(k, n), FROM[0, 1], 0])
        pose = pose.twist({'hips': ([0, 0, 1], 9 * wave(k, n)), 'spine': ([0, 0, 1], -7 * wave(k, n, 1, 0.1)), 'head': ([1, 0, 0], -14 + 8 * wave(k, n, 1, 0.4))})
        pose.arm('L', [0.38, 0.88, 0.45], [-0.20, 0.80, 0.55])
        pose.arm('R', [0.34, 0.92, 0.40], [-0.20, 0.85, 0.50])
        for s, flip, shift in (('L', 1, 0.0), ('R', -1, 0.5)):
            kick_ = wave(k, n, 1, shift)
            pose.limb(AT['thigh' + s], unit([0.20 * flip, -0.9, 0.35 + 0.45 * kick_]), unit([0.06 * flip, -0.95, -0.55 + 0.35 * kick_]))
            pose.turns[AT['foot' + s]] = turn([1, 0, 0], 45)
        return pose
    loop('dangle', 24, dangle)

    # Down on his belly, and up again.
    flat = Pose(hips=[0, 0.13, 0.0])
    flat.turns = [turn([1, 0, 0], 90) for _ in NAMES]
    flat = flat.twist({'head': ([0, 1, 0], 45)})
    flat.arm('L', [0.95, 0.15, -0.05], [-0.10, 1.0, 0.0])
    flat.arm('R', [0.95, -0.25, -0.05], [0.15, 1.0, 0.0])
    flat.limb(AT['thighL'], unit([0.14, 0.02, -1]), unit([0.06, 0.03, -1]))
    flat.limb(AT['thighR'], unit([-0.22, 0.02, -1]), unit([0.02, 0.03, -1]))
    flat.turns[AT['footL']] = flat.turns[AT['footR']] = turn([1, 0, 0], 150)
    up = Pose(hips=[0, 0.42, -0.22])
    up.turns = [turn([1, 0, 0], 70) for _ in NAMES]
    up = up.twist({'chest': ([1, 0, 0], -8), 'head': ([1, 0, 0], -30)})
    up.arm('L', [0.35, -0.25, 0.9], [-0.02, 0.15, 1.0])
    up.arm('R', [0.35, -0.25, 0.9], [-0.02, 0.15, 1.0])
    up.leg('L', [0.14, 0.16, -0.55], knee=(0.2, -0.3, 1), pitch=55)
    up.leg('R', [-0.16, 0.16, -0.85], knee=(-0.1, -1, 0.3), pitch=70)
    knee = Pose(hips=[0, 0.52, -0.16])
    knee.turns = [turn([1, 0, 0], 42) for _ in NAMES]
    knee = knee.twist({'chest': ([1, 0, 0], 6), 'head': ([1, 0, 0], -34)})
    knee.arm('L', [0.25, -0.75, 0.65], [0.0, -0.6, 0.8])
    knee.arm('R', [0.25, -0.70, 0.70], [0.0, -0.5, 0.85])
    knee.leg('L', [0.15, 0.09, 0.10], knee=(0.25, 0.4, 1))
    knee.leg('R', [-0.15, 0.14, -0.52], knee=(-0.1, -0.5, 1), pitch=50)
    half = fist.twist({'spine': ([1, 0, 0], 30)})
    half.hips += [0, -0.18, -0.06]
    half = planted(half, fist)
    half.arm('L', [0.25, -0.9, 0.3], [0.0, -0.6, 0.8])
    half.arm('R', [0.25, -0.9, 0.3], [0.0, -0.6, 0.8])
    put('riseFront', keyed([(0, flat), (0.12, flat), (0.50, up), (0.85, knee), (1.20, half), (1.60, fist)], 1.60), hips=np.round(flat.hips, 3).tolist())

    # Arms over the head, when the gorilla roars.
    def cower(k, n):
        pose = Pose(hips=[0.01 * wave(k, n, 3), 0.60 + 0.012 * wave(k, n, 4), -0.12])
        pose.turns = [turn([1, 0, 0], 28) for _ in NAMES]
        pose = pose.twist({'spine': ([1, 0, 0], 14), 'chest': ([1, 0, 0], 12), 'head': ([1, 0, 0], 16 + 2 * wave(k, n, 4))})
        pose.arm('L', [0.50, 0.72, 0.55], [-0.75, 0.50, -0.25])
        pose.arm('R', [0.50, 0.76, 0.50], [-0.75, 0.42, -0.22])
        pose.leg('L', [0.17, FROM[AT['footL'], 1], 0.14], knee=(0.3, 0.2, 1), yaw=12)
        pose.leg('R', [-0.17, FROM[AT['footL'], 1] + 0.03, -0.18], knee=(-0.3, 0.1, 1), yaw=-12, pitch=18)
        return pose
    loop('cower', 30, cower)

    # Both arms up, hopping. And one fist in the air.
    stand = one.poses('Idle_Loop')[0]

    def cheer(k, n):
        hop = max(0.0, wave(k, n))
        pose = Pose(hips=[0, FROM[0, 1] - 0.05 + 0.16 * hop - 0.07 * max(0.0, -wave(k, n)), 0])
        pose = pose.twist({'spine': ([1, 0, 0], -5), 'head': ([1, 0, 0], -12)})
        pump = 0.25 * wave(k, n, 1, 0.1)
        pose.arm('L', [0.50, 0.85 + pump, 0.12], [0.05 - pump, 1.0, 0.10])
        pose.arm('R', [0.50, 0.90 + pump, 0.12], [0.05 - pump, 1.0, 0.10])
        ground = FROM[AT['footL'], 1]
        pose.leg('L', [0.17, ground + 0.11 * hop, 0.03], yaw=10, pitch=35 * hop)
        pose.leg('R', [-0.17, ground + 0.11 * hop, -0.02], yaw=-10, pitch=35 * hop)
        return pose
    loop('cheer', 18, cheer)

    def taunt(k, n):
        pose = stand.copy()
        beat = wave(k, n, 2)
        pose.hips += [0, -0.02 + 0.015 * beat, 0]
        pose = pose.twist({'spine': ([1, 0, 0], 6 + 3 * beat), 'chest': ([0, 1, 0], -14), 'head': ([0, 1, 0], 12)})
        pose.arm('R', [0.45, 0.70 + 0.22 * beat, 0.45], [0.0, 0.95, 0.15 + 0.30 * beat])
        pose.arm('L', [0.35, -0.90, 0.10], [0.0, -0.45 + 0.1 * beat, 0.9])
        return planted(pose, stand)
    loop('taunt', 36, taunt)

    def beckon(k, n):
        pose = stand.copy()
        beat = wave(k, n, 2)
        pose.hips += [0.015 * wave(k, n), -0.03, 0]
        pose = pose.twist({'spine': ([1, 0, 0], 8), 'head': ([1, 0, 0], -6)})
        pose.arm('L', [0.60, -0.45, 0.60], [0.25, 0.15 + 0.35 * beat, 0.9])
        pose.arm('R', [0.60, -0.45, 0.60], [0.25, 0.15 + 0.35 * beat, 0.9])
        return planted(pose, stand)
    loop('beckon', 40, beckon)
    return found


def main():
    rows, places, notes, start = [], [], {}, 0
    for name, (poses, loop, more) in motions().items():
        data = np.array([pose.rows() for pose in poses])
        entry = {'start': start, 'frames': len(poses), 'loop': loop, 'speed': round(speed(poses) * more.get('fps', FPS) / FPS, 3) if loop else 0, **more}
        notes[name] = entry
        rows.append(data)
        places.append(np.array([particles(pose) for pose in poses]))
        start += len(poses)
        print(name, entry)
    data = np.concatenate(rows).reshape(-1, len(NAMES) * 3 * 4)
    half = data.astype(np.float16).view(np.uint16)
    joints = np.round(np.concatenate(places) / 2.5 * 32767).clip(-32767, 32767).astype(np.int16)
    size = pack(os.path.join(OUT, 'moves.glb'), {'rows': half, 'joints': joints.ravel()}, {'fps': FPS, 'rows': start, 'size': 2.5, 'moves': notes})
    print(start, 'frames', size // 1024, 'KB')


if __name__ == '__main__':
    main()
