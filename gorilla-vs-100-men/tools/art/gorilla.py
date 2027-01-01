"""
Builds the gorilla of the game:

    python tools/art/gorilla.py          writes assets/gorilla.glb and assets/gorilla-skin.jpg, gorilla-bumps.jpg

The head, hands and feet come from the free MakeHuman body (gorilla_shape.py),
the body from round muscles (gorilla_body.py). Blender ties them to bones,
looks how much light reaches every place, and bakes the fine skin to a picture.
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import blend  # noqa: E402
import bpy  # noqa: E402
import gorilla_body  # noqa: E402
import gorilla_shape as g  # noqa: E402
import human  # noqa: E402
import noise  # noqa: E402
from mesh_tools import fewer, finer, nearest, nearest_on, normals_of, split_corners, triangles  # noqa: E402
from pack import pack  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets')
WORK = os.environ.get('WYLNN_WORK', '/tmp')
SIZE = 2048

# The bones of the game, each with its parent and where it starts.
J = g.JOINTS
def knuckles(maps, man, finger_part):
    return np.mean([human.bone_ends(man)[f'{f}_{finger_part}_l'][0] for f in ('index', 'middle', 'ring', 'pinky')], axis=0)


BONES = ['hips', 'spine', 'chest', 'neck', 'head',
         'claviL', 'armL', 'foreL', 'handL', 'knuckL', 'fingL', 'thumbL',
         'claviR', 'armR', 'foreR', 'handR', 'knuckR', 'fingR', 'thumbR',
         'thighL', 'shinL', 'footL', 'toesL', 'thighR', 'shinR', 'footR', 'toesR']
PARENT = {'hips': None, 'spine': 'hips', 'chest': 'spine', 'neck': 'chest', 'head': 'neck'}
for side in 'LR':
    PARENT.update({'clavi' + side: 'chest', 'arm' + side: 'clavi' + side, 'fore' + side: 'arm' + side, 'hand' + side: 'fore' + side,
                   'knuck' + side: 'hand' + side, 'fing' + side: 'knuck' + side, 'thumb' + side: 'hand' + side,
                   'thigh' + side: 'hips', 'shin' + side: 'thigh' + side, 'foot' + side: 'shin' + side, 'toes' + side: 'foot' + side})
FROM_RIG = {'pelvis': 'hips', 'spine_01': 'spine', 'spine_02': 'spine', 'spine_03': 'chest', 'neck_01': 'neck', 'head': 'head'}
for side in 'lr':
    S = side.upper()
    FROM_RIG.update({f'clavicle_{side}': 'clavi' + S, f'upperarm_{side}': 'arm' + S, f'lowerarm_{side}': 'fore' + S, f'hand_{side}': 'hand' + S,
                     f'thigh_{side}': 'thigh' + S, f'calf_{side}': 'shin' + S, f'foot_{side}': 'foot' + S, f'ball_{side}': 'toes' + S,
                     f'thumb_01_{side}': 'thumb' + S, f'thumb_02_{side}': 'thumb' + S, f'thumb_03_{side}': 'thumb' + S})
    for finger in ('index', 'middle', 'ring', 'pinky'):
        FROM_RIG.update({f'{finger}_01_{side}': 'knuck' + S, f'{finger}_02_{side}': 'fing' + S, f'{finger}_03_{side}': 'fing' + S})


class Part:
    """A piece of the gorilla: points with everything that the game wants to know about them."""

    def __init__(self, points, faces, normals, weights, uvs=None, colour=None, kind=0.0, roar=None, normal_roar=None):
        n = len(points)
        self.points, self.faces, self.normals, self.weights = points, [list(f) for f in faces], normals, weights
        self.uvs = uvs if uvs is not None else np.zeros((n, 2))
        self.colour = colour if colour is not None else np.ones((n, 3))
        self.kind = np.full(n, kind)
        self.roar = roar if roar is not None else np.zeros((n, 3))
        self.fur = np.zeros(n)
        self.comb = np.zeros((n, 3))
        self.silver = np.zeros(n)
        self.brown = np.zeros(n)
        self.light = np.ones(n)


# ---- The pieces

blend.clear()
man, p, rig_w, rig_b = g.build()
maps = g.body_maps(man)
base = human.base()
W = np.zeros((len(p), len(BONES)))
for at, bone in enumerate(rig_b):
    W[:, BONES.index(FROM_RIG[bone])] += rig_w[:, at]
at_bone = {name: W[:, i] for i, name in enumerate(BONES)}


def pick(mask):
    chosen = [i for i, face in enumerate(base.faces) if max(face) < human.BODY and all(mask[v] for v in face)]
    return [base.faces[i] for i in chosen], [base.face_uvs[i] for i in chosen]


def in_face(points):
    """Places on the gorilla in the decimetres of g.FACE."""
    matrix, a, na = maps['head']
    return ((points - na) @ np.linalg.inv(matrix).T + a) * 10


def bare(points):
    """1 on the naked face, 0 where the fur begins."""
    q = in_face(points)
    low = np.where(q[:, 1] < 8.35, 0.98, 0.92)
    far = np.sqrt((q[:, 0] / 0.80) ** 2 + ((q[:, 1] - 8.35) / low) ** 2)
    front = g.smooth_step(0.75, 1.15, q[:, 2])
    return np.clip((1 - g.smooth_step(0.92, 1.10, far)) * front, 0, 1)


def move_to(box, uvs, low, high):
    """Texture places from the rectangle low..high of MakeHuman's picture into `box` of ours (x, y, width, height)."""
    return np.array(box[:2]) + (uvs - np.array(low)) / (np.array(high) - np.array(low)) * np.array(box[2:])


FACE_BOX, HAND_BOX, FOOT_BOX, MOUTH_BOX = (0.005, 0.005, 0.70, 0.99), (0.715, 0.0, 0.28, 0.42), (0.715, 0.43, 0.28, 0.22), (0.715, 0.66, 0.16, 0.16)
EYE_BOX, TOOTH_BOX, GUM_BOX = (0.72, 0.85, 0.12, 0.12), (0.86, 0.85, 0.06, 0.06), (0.93, 0.85, 0.06, 0.06)
# In MakeHuman's picture the inside of the mouth lies under this line, apart from the face.
MOUTH_LINE = 0.15


def face_places(uvs):
    """The head in our picture: the face large, the back of the head small, the inside of the mouth in a corner."""
    middle = np.array([0.885, 0.475])
    far = uvs - middle
    r = np.maximum(np.linalg.norm(far, axis=1, keepdims=True), 1e-9)
    bent = far / r * np.arcsinh(9 * r / 0.33)
    return bent

print('head')
head_mask = at_bone['head'] > 0.5
faces, face_uvs = pick(head_mask)
used = np.unique([v for face in faces for v in face])
index = np.full(len(p), -1)
index[used] = np.arange(len(used))
faces = [[int(index[v]) for v in face] for face in faces]
closed, opened = p[used], g.roar(p)[used]
rough_normals = normals_of(closed, faces)
head_points = closed + 0.9 * g.chisel(closed, rough_normals, maps)
rough_open = normals_of(opened, faces)


def carry(moves, normals, normals_open):
    """Moves on the closed mouth, turned so that they fit the open one."""
    out = (moves * normals).sum(axis=1, keepdims=True)
    return out * normals_open + (moves - out * normals)


head_open = opened + carry(head_points - closed, rough_normals, rough_open)
fine_points, fine_normals, fine_faces = finer(closed, faces, 3)
# The inside of the mouth, made finer like the points themselves.
mouth = np.zeros(len(used))
for face, uvs in zip(faces, face_uvs):
    if all(base.uvs[c, 1] < 0.15 for c in uvs):
        mouth[face] = 1
fine_mouth = finer(np.stack([mouth, np.zeros(len(mouth)), np.zeros(len(mouth))], axis=1), faces, 3)[0][:, 0]
fine_mouth = g.smooth_step(0.4, 0.9, fine_mouth)
fine_points = fine_points + g.chisel(fine_points, fine_normals, maps)
fine_normals = normals_of(fine_points, fine_faces)


def skin_grain(points, normals, where):
    """Pores, creases and bumps: how far each point of the fine skin moves out."""
    wide = noise.cloudy(points, 0.030, 3, 3) - 0.5
    a, b = noise.cells(points * np.array([1, 1.35, 1]), 0.0105, 5)
    small, smaller = noise.cells(points, 0.0045, 9)
    return 0.0016 * wide + 0.0011 * np.clip(b - a, 0, 0.35) / 0.35 * where + 0.00035 * np.clip(smaller - small, 0, 0.3) / 0.3


soft = bare(fine_points)
fine_points = fine_points + fine_normals * skin_grain(fine_points, fine_normals, 0.4 + 0.6 * soft)[:, None]


def head_colour(points):
    """The color of the skin, before light and shadow."""
    q = in_face(points)
    blotch = noise.cloudy(points, 0.05, 4, 21)[:, None]
    dark = np.array([0.046, 0.041, 0.040]) * (0.75 + 0.5 * blotch)
    warm = np.array([0.085, 0.062, 0.055]) * (0.8 + 0.4 * blotch)
    lips = np.exp(-((q[:, 1] - 7.95) / 0.10) ** 2) * (np.abs(q[:, 0]) < 0.56) * (q[:, 2] > 1.9)
    under = np.exp(-(((np.abs(q[:, 0]) - 0.33) / 0.24) ** 2 + ((q[:, 1] - 8.68) / 0.09) ** 2)) * (q[:, 2] > 1.4)
    bridge = np.exp(-((q[:, 0] / 0.25) ** 2 + ((q[:, 1] - 8.85) / 0.16) ** 2)) * (q[:, 2] > 1.5)
    mix = np.clip(0.75 * lips + 0.5 * under + 0.35 * bridge, 0, 1)[:, None]
    found = dark * (1 - mix) + warm * mix
    inside = fine_mouth[:, None]
    return found * (1 - inside) + np.array([0.20, 0.045, 0.045]) * (0.7 + 0.6 * blotch) * inside


def skin_object(name, points, faces, colours):
    """A mesh with its colors in Blender."""
    thing = blend.mesh(name, points, faces)
    layer = thing.data.color_attributes.new('tone', 'FLOAT_COLOR', 'POINT')
    layer.data.foreach_set('color', np.hstack([colours, np.ones((len(colours), 1))]).astype(np.float32).ravel())
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    tone = nodes.new('ShaderNodeVertexColor')
    tone.layer_name = 'tone'
    links.new(tone.outputs['Color'], nodes['Principled BSDF'].inputs['Base Color'])
    thing.data.materials.append(made)
    return thing


def leather_piece(mask_names, count, uv_low, uv_high, box):
    """A hand or a foot of the left side: (few points, faces, uvs, face_uvs), (fine points, faces)."""
    mask = sum(at_bone[name] for name in mask_names) > 0.35
    some, some_uvs = pick(mask)
    own = np.unique([v for face in some for v in face])
    to = np.full(len(p), -1)
    to[own] = np.arange(len(own))
    some = [[int(to[v]) for v in face] for face in some]
    places = move_to(box, base.uvs, uv_low, uv_high)
    few = fewer(p[own], some, count, places, some_uvs)
    fp, fn, ff = finer(p[own], some, 2)
    a, b = noise.cells(fp, 0.014, 31)
    fp = fp + fn * (0.0022 * np.clip(b - a, 0, 0.3) / 0.3 + 0.0025 * (noise.cloudy(fp, 0.03, 3, 8) - 0.5))[:, None]
    return own, few, (fp, ff)


hand_uv = np.array([base.uvs[c] for face in pick(sum(at_bone[n] for n in ('handL', 'knuckL', 'fingL', 'thumbL')) > 0.35)[1] for c in face])
foot_uv = np.array([base.uvs[c] for face in pick(sum(at_bone[n] for n in ('footL', 'toesL')) > 0.35)[1] for c in face])
print('hands and feet', hand_uv.min(0), hand_uv.max(0), foot_uv.min(0), foot_uv.max(0))
hand_own, hand, hand_fine = leather_piece(('handL', 'knuckL', 'fingL', 'thumbL'), 1500, hand_uv.min(0) - 0.002, hand_uv.max(0) + 0.002, HAND_BOX)
foot_own, foot, foot_fine = leather_piece(('footL', 'toesL'), 900, foot_uv.min(0) - 0.002, foot_uv.max(0) + 0.002, FOOT_BOX)

# ---- The picture of the skin

print('bake')
corners_used = np.unique([c for face in face_uvs for c in face])
in_mouth = base.uvs[:, 1] < MOUTH_LINE
head_uvs = np.zeros_like(base.uvs)
outer = corners_used[~in_mouth[corners_used]]
bent = face_places(base.uvs[outer])
head_uvs[outer] = move_to(FACE_BOX, bent, bent.min(axis=0), bent.max(axis=0))
inner = corners_used[in_mouth[corners_used]]
head_uvs[inner] = move_to(MOUTH_BOX, base.uvs[inner], base.uvs[inner].min(axis=0), base.uvs[inner].max(axis=0))


def bake(low_things, high_things, kind, path, reach=0.02):
    """Bakes what the fine pieces look like onto the picture of the coarse ones."""
    scene = bpy.context.scene
    image = bpy.data.images.new(kind, SIZE, SIZE, float_buffer=False)
    image.colorspace_settings.name = 'Non-Color' if kind in ('NORMAL', 'AO') else 'sRGB'
    scene.cycles.samples = 24 if kind == 'AO' else 1
    scene.cycles.use_denoising = False
    first = True
    for low, high in zip(low_things, high_things):
        made = bpy.data.materials.new('bake')
        made.use_nodes = True
        node = made.node_tree.nodes.new('ShaderNodeTexImage')
        node.image = image
        made.node_tree.nodes.active = node
        low.data.materials.clear()
        low.data.materials.append(made)
        for other in bpy.data.objects:
            other.select_set(False)
            other.hide_render = other not in (low, high)
        high.select_set(True)
        low.select_set(True)
        bpy.context.view_layer.objects.active = low
        extra = {'pass_filter': {'COLOR'}} if kind == 'DIFFUSE' else {}
        bpy.ops.object.bake(type=kind, use_selected_to_active=True, cage_extrusion=reach, max_ray_distance=reach * 2, margin=12, use_clear=first, **extra)
        first = False
    found = np.array(image.pixels[:], dtype=np.float32).reshape(SIZE, SIZE, 4)[..., :3]
    bpy.data.images.remove(image)
    return found


# The picture takes the longest. With --keep-skin it stays as it is.
PAINT = '--keep-skin' not in sys.argv
fine_head = skin_object('fine head', fine_points, fine_faces, head_colour(fine_points))
leather = np.array([0.042, 0.038, 0.037])
fine_hand = skin_object('fine hand', hand_fine[0], hand_fine[1], np.tile(leather, (len(hand_fine[0]), 1)) * (0.7 + 0.6 * noise.cloudy(hand_fine[0], 0.04, 3, 4))[:, None])
fine_foot = skin_object('fine foot', foot_fine[0], foot_fine[1], np.tile(leather, (len(foot_fine[0]), 1)) * (0.7 + 0.6 * noise.cloudy(foot_fine[0], 0.04, 3, 4))[:, None])
low_head = blend.mesh('low head', head_points, faces, head_uvs, face_uvs)
low_hand = blend.mesh('low hand', hand[0], hand[1], hand[2], hand[3])
low_foot = blend.mesh('low foot', foot[0], foot[1], foot[2], foot[3])
lows, highs = (low_head, low_hand, low_foot), (fine_head, fine_hand, fine_foot)
if PAINT:
    tone, shade, bumps = (bake(lows, highs, kind, None) for kind in ('DIFFUSE', 'AO', 'NORMAL'))
else:
    tone, shade, bumps = (np.zeros((SIZE, SIZE, 3), dtype=np.float32) for _ in range(3))
bpy.context.scene.cycles.use_denoising = True

# The eye, a tooth and the gums are painted straight into their corners of the picture.
v, u = np.meshgrid((np.arange(SIZE) + 0.5) / SIZE, (np.arange(SIZE) + 0.5) / SIZE, indexing='ij')


def corner(box, paint):
    inside = (u >= box[0]) & (u < box[0] + box[2]) & (v >= box[1]) & (v < box[1] + box[3])
    x, y = (u[inside] - box[0]) / box[2] * 2 - 1, (v[inside] - box[1]) / box[3] * 2 - 1
    tone[inside] = paint(x, y)
    shade[inside] = 1
    bumps[inside] = (0.5, 0.5, 1)


def eye(x, y):
    r = np.hypot(x, y)
    streak = 0.75 + 0.5 * noise.value(np.stack([np.arctan2(y, x) * 9, r * 3, r * 0], axis=1), 1.0, 2)
    white = np.array([0.17, 0.10, 0.07])
    iris = np.array([0.30, 0.13, 0.035]) * streak[:, None]
    found = np.where((r < 0.50)[:, None], iris * (0.55 + 0.9 * g.smooth_step(0.5, 0.2, r))[:, None], white)
    found = np.where((np.abs(r - 0.50) < 0.05)[:, None], np.array([0.03, 0.015, 0.01]), found)
    return np.where((r < 0.20)[:, None], np.array([0.004, 0.003, 0.003]), found)


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def to_screen(c):
    c = np.clip(c, 0, 1)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)


tone = tone.astype(float)
corner(EYE_BOX, lambda x, y: to_screen(eye(x, y)))
corner(TOOTH_BOX, lambda x, y: to_screen(np.array([0.62, 0.54, 0.38]) * (0.72 + 0.28 * g.smooth_step(1, -0.7, y))[:, None] * (0.95 + 0.1 * noise.value(np.stack([x * 4, y * 2, x * 0], 1), 1, 7))[:, None]))
corner(GUM_BOX, lambda x, y: to_screen(np.array([0.24, 0.06, 0.055]) * (0.8 + 0.4 * noise.value(np.stack([x * 3, y * 3, x * 0], 1), 1, 8))[:, None]))
import PIL.Image  # noqa: E402
light = 0.25 + 0.75 * shade.mean(axis=2, keepdims=True)
if PAINT:
    PIL.Image.fromarray((to_screen(to_linear(tone) * light) * 255 + 0.5).astype(np.uint8)[::-1]).save(os.path.join(WORK, 'gorilla-skin.png'))
    bumps[..., 1] = 1 - bumps[..., 1]
    PIL.Image.fromarray((np.clip(bumps, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1]).save(os.path.join(WORK, 'gorilla-bumps.png'))
for thing in list(bpy.data.objects):
    bpy.data.objects.remove(thing)

# ---- All pieces with their bones

print('pieces')
parts = []
at, place_uv, corners = split_corners(faces, face_uvs)
head_weights = W[used]
# The head turns as one. Only its lowest edge goes along with the neck.
head_weights = np.zeros_like(head_weights)
head_weights[:, BONES.index('head')] = 1
head_normals, open_normals = normals_of(head_points, faces), normals_of(head_open, faces)
in_head_mouth = mouth[at]
head = Part(head_points[at], corners, head_normals[at], head_weights[at], head_uvs[place_uv], kind=1.0, roar=(head_open - head_points)[at])
parts.append(head)


def mirrored(part):
    other = Part(part.points * [-1, 1, 1], [face[::-1] for face in part.faces], part.normals * [-1, 1, 1], part.weights.copy(), part.uvs.copy(), part.colour.copy(), 0, part.roar * [-1, 1, 1])
    other.kind = part.kind.copy()
    swap = [BONES.index(name[:-1] + ('R' if name[-1] == 'L' else 'L')) if name[-1] in 'LR' else i for i, name in enumerate(BONES)]
    other.weights = part.weights[:, swap]
    return other


for own, few in ((hand_own, hand), (foot_own, foot)):
    some, some_faces, places, some_uvs = few
    weights = nearest_on(some, p, [face for face in base.faces if max(face) < human.BODY and face[0] in set(own.tolist())], W)
    at, place_uv, corners = split_corners(some_faces, some_uvs)
    part = Part(some[at], corners, normals_of(some, some_faces)[at], weights[at] / weights[at].sum(axis=1, keepdims=True), places[place_uv], kind=1.0)
    parts += [part, mirrored(part)]

# The body, tied to its bones by Blender.
body_fine, body_fine_faces = gorilla_body.body_mesh(0.02)
body_points, body_faces = fewer(body_fine, body_fine_faces, 7000)
rig = bpy.data.objects.new('rig', bpy.data.armatures.new('rig'))
bpy.context.scene.collection.objects.link(rig)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.mode_set(mode='EDIT')
ENDS, PALM = {}, {}
for bone, ours in FROM_RIG.items():
    left = bone[:-2] + '_l' if bone[-2:] == '_r' else bone
    if left not in J:
        continue
    flip = np.array([-1 if bone[-2:] == '_r' else 1, 1, 1])
    a, b = np.array(J[left][0]) * flip, np.array(J[left][1]) * flip
    ENDS[ours] = (ENDS[ours][0], b) if ours in ENDS else (a, b)
for side, s in (('L', 1), ('R', -1)):
    ends = human.bone_ends(man)
    matrix, a, na = maps['hand_' + side.lower()]
    def on_hand(q):
        return matrix @ (q * 0.1 - a) + na
    fingers = ('index', 'middle', 'ring', 'pinky')
    ENDS['knuck' + side] = tuple(np.mean([on_hand(ends[f'{f}_{k}_{side.lower()}'][0]) for f in fingers], axis=0) for k in ('01', '02'))
    ENDS['fing' + side] = (ENDS['knuck' + side][1], np.mean([on_hand(ends[f'{f}_03_{side.lower()}'][1]) for f in fingers], axis=0))
    way_ = ENDS['knuck' + side][0] - ENDS['hand' + side][0]
    palm_ = np.cross(on_hand(ends[f'pinky_01_{side.lower()}'][0]) - on_hand(ends[f'index_01_{side.lower()}'][0]), way_)
    thumb_ = on_hand(ends['thumb_03_' + side.lower()][1]) - ENDS['hand' + side][0]
    PALM[side] = palm_ / np.linalg.norm(palm_) * (1 if palm_ @ thumb_ > 0 else -1)
    ENDS['thumb' + side] = (on_hand(ends['thumb_01_' + side.lower()][0]), on_hand(ends['thumb_03_' + side.lower()][1]))
ENDS['neck'] = (np.array([0, 2.14, -0.02]), ENDS['head'][0])
TIED = [b for b in BONES if b not in ('head',) and not b.startswith(('knuck', 'fing', 'thumb', 'toes'))]
for name in TIED:
    bone = rig.data.edit_bones.new(name)
    a, b = ENDS[name]
    bone.head, bone.tail = blend.to_blender([a])[0], blend.to_blender([b])[0]
bpy.ops.object.mode_set(mode='OBJECT')
thing = blend.mesh('body', body_points, body_faces)
thing.select_set(True)
rig.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.ops.object.parent_set(type='ARMATURE_AUTO')
weights = np.zeros((len(body_points), len(BONES)))
names = {group.index: group.name for group in thing.vertex_groups}
for vertex in thing.data.vertices:
    for entry in vertex.groups:
        weights[vertex.index, BONES.index(names[entry.group])] = entry.weight
print('points without a bone:', int((weights.sum(axis=1) < 0.01).sum()))
lost = weights.sum(axis=1) < 0.01
if lost.any():
    weights[lost] = weights[~lost][nearest(body_points[lost], body_points[~lost])]
weights /= weights.sum(axis=1, keepdims=True)
join = g.neighbours(body_faces, len(body_points))
for _ in range(4):
    weights = 0.5 * weights + 0.5 * (join @ weights)
for item in (thing, rig):
    bpy.data.objects.remove(item)
fine_body_normals = normals_of(body_fine, body_fine_faces)
body_normals = nearest_on(body_points, body_fine, body_fine_faces, fine_body_normals)
body_normals /= np.linalg.norm(body_normals, axis=1, keepdims=True)
body = Part(body_points, body_faces, body_normals, weights, colour=np.tile(np.array([0.02, 0.018, 0.018]), (len(body_points), 1)), kind=0.0)
parts.append(body)

# Teeth and tongue. The jaw takes the lower ones along.
about = human.joint(p, 'joint-mouth')


def jaw_part(points, part_faces, box, low, kind=1.0, up=None):
    """A piece in the mouth, on the upper or the lower jaw."""
    places = np.full((len(points), 2), 0.5) if up is None else np.stack([np.full(len(points), 0.5), up], axis=1)
    weights = np.zeros((len(points), len(BONES)))
    weights[:, BONES.index('head')] = 1
    roar = g.swing(points, about, g.OPEN) - points if low else np.zeros_like(points)
    parts.append(Part(points, part_faces, normals_of(points, part_faces), weights, np.array(box[:2]) + (0.1 + 0.8 * places) * np.array(box[2:]), kind=kind, roar=roar))


def spike(foot_, tip, wide, rings=5, sides=7):
    """A canine: a bent cone."""
    foot_, tip = np.array(foot_), np.array(tip)
    points, out, up = [], [], []
    for r in range(rings):
        t = r / (rings - 1)
        centre = foot_ + (tip - foot_) * t + np.array([0, 0, 0.007]) * np.sin(np.pi * t)
        size = wide * (1 - t ** 1.6) + 0.0006
        for k in range(sides):
            angle = 2 * np.pi * k / sides
            points.append(centre + size * np.array([np.cos(angle), 0, 1.25 * np.sin(angle)]))
            up.append(t)
    down = tip[1] < foot_[1]
    for r in range(rings - 1):
        for k in range(sides):
            quad = [r * sides + k, r * sides + (k + 1) % sides, (r + 1) * sides + (k + 1) % sides, (r + 1) * sides + k]
            out.append(quad if down else quad[::-1])
    return np.array(points), out, np.array(up)


teeth = human.Clothes('teeth/teeth_base')
set_, man_set = teeth.fit(p), teeth.fit(man)
piece = np.arange(len(set_))
def root(i):
    while piece[i] != i:
        piece[i] = piece[piece[i]]
        i = piece[i]
    return i
for face in teeth.mesh.faces:
    for other in face[1:]:
        piece[root(face[0])] = root(other)
roots = np.array([root(i) for i in range(len(set_))])
tags, sizes = np.unique(roots, return_counts=True)
for tag, count in zip(tags, sizes):
    own = np.where(roots == tag)[0]
    to = {int(v): i for i, v in enumerate(own)}
    some = [[to[v] for v in face] for face in teeth.mesh.faces if face[0] in to]
    points, middle = set_[own], man_set[own].mean(axis=0)
    if count > 500:
        # The gums: one piece for both jaws. They part in the middle.
        for low in (False, True):
            mask = (man_set[own][:, 1] < 8.165) == low
            half = [face for face in some if all(mask[v] for v in face)]
            keep = np.unique([v for face in half for v in face])
            again = {int(v): i for i, v in enumerate(keep)}
            few_points, few_faces = fewer(points[keep], [[again[v] for v in face] for face in half], 420)
            jaw_part(few_points, few_faces, GUM_BOX, low)
        continue
    low = middle[1] < 8.168
    up = (points[:, 1] - points[:, 1].min()) / np.ptp(points[:, 1])
    few_points, few_faces = fewer(points, some, 26)
    up = (few_points[:, 1] - few_points[:, 1].min()) / max(np.ptp(few_points[:, 1]), 1e-6)
    jaw_part(few_points, few_faces, TOOTH_BOX, low, up=up if low else 1 - up)
for side in (1, -1):
    points, some, up = spike((side * 0.070, 2.268, 0.512), (side * 0.073, 2.196, 0.520), 0.0115)
    jaw_part(points, some if side > 0 else some, TOOTH_BOX, False, up=up)
    points, some, up = spike((side * 0.057, 2.200, 0.519), (side * 0.062, 2.262, 0.526), 0.0100)
    jaw_part(points, some, TOOTH_BOX, True, up=up)
tongue = human.Clothes('tongue/' + sorted(os.listdir(os.path.join(human.SYSTEM, 'tongue')))[0])
# It lies on the floor of his mouth, not in it, and comes out of the dark.
jaw_part(tongue.fit(p) + [0, 0.028, 0], tongue.mesh.faces, GUM_BOX, True)
parts[-1].light = 0.04 + 0.96 * g.smooth_step(0.30, 0.50, parts[-1].points[:, 2])


def throat(rings=5, sides=20):
    """A dark bowl at the back of the open mouth. Without it one sees his neck through it. While the mouth is closed it is folded up in his head."""
    opened_, out, light = [], [], []
    for r in range(rings):
        t = r / (rings - 1)
        for k in range(sides):
            angle = 2 * np.pi * k / sides
            opened_.append([0.118 * t * np.cos(angle), 2.215 + 0.118 * t * np.sin(angle), 0.318 + 0.055 * t ** 2])
            light.append(0.20 * t ** 2)
    for r in range(rings - 1):
        for k in range(sides):
            out.append([r * sides + k, (r + 1) * sides + k, (r + 1) * sides + (k + 1) % sides, r * sides + (k + 1) % sides])
    opened_ = np.array(opened_)
    shut = opened_ * [0.7, 0.15, 1] + [0, 2.285 - 2.215 * 0.15, 0]
    weights = np.zeros((len(opened_), len(BONES)))
    weights[:, BONES.index('head')] = 1
    parts.append(Part(shut, out, np.tile([0, 0, 1.0], (len(opened_), 1)), weights, np.full((len(opened_), 2), 0.5) * np.array(GUM_BOX[2:]) + np.array(GUM_BOX[:2]), kind=1.0, roar=opened_ - shut))
    parts[-1].light = np.array(light)


throat()
eyes = human.Clothes('eyes/low-poly')
balls = eyes.fit(p)
for side in (1, -1):
    own = np.where(balls[:, 0] * side > 0)[0]
    middle, size = balls[own].mean(axis=0), np.ptp(balls[own], axis=0).max() / 2
    points, normals, out = finer(balls[own], [[int(np.where(own == v)[0][0]) for v in face] for face in eyes.mesh.faces if face[0] in set(own.tolist())], 1)
    size = np.ptp(points, axis=0).max() / 2
    keep = [face for face in out if all(points[v, 2] > middle[2] - 0.2 * size for v in face)]
    # He looks a little down and straight ahead.
    places = np.clip((points[:, :2] - middle[:2]) / size / 0.86, -1, 1) * 0.5 + 0.5
    weights = np.zeros((len(points), len(BONES)))
    weights[:, BONES.index('head')] = 1
    parts.append(Part(points, keep, normals_of(points, keep), weights, np.array(EYE_BOX[:2]) + places * np.array(EYE_BOX[2:]), kind=2.0))

# ---- Fur

print('fur')
limb_ways = {}
for name in ('armL', 'foreL', 'thighL', 'shinL', 'armR', 'foreR', 'thighR', 'shinR'):
    a, b = ENDS[name]
    limb_ways[name] = (b - a) / np.linalg.norm(b - a)


def coat(part, kind):
    """How long the fur is, which way it lies, and its color."""
    q, n = part.points, part.normals
    w = {name: part.weights[:, i] for i, name in enumerate(BONES)}
    arms, fores = w['armL'] + w['armR'], w['foreL'] + w['foreR'] + w['handL'] + w['handR']
    legs = w['thighL'] + w['thighR'] + w['shinL'] + w['shinR'] + w['footL'] + w['footR']
    trunk = np.clip(1 - arms - fores - legs, 0, 1)
    behind = g.smooth_step(0.15, -0.35, n[:, 2])
    if kind == 'head':
        # None grows inside of his mouth, wherever that is.
        part.fur = (1 - bare(q)) * 0.040 * (1 - in_head_mouth)
        face = in_face(q)
        ear = np.exp(-(((np.abs(face[:, 0]) - 0.98) / 0.10) ** 2 + ((face[:, 1] - 8.95) / 0.26) ** 2 + ((face[:, 2] - 0.40) / 0.22) ** 2))
        part.fur *= 1 - np.clip(1.3 * ear, 0, 1)
        way = np.stack([face[:, 0] * 0.6, np.where(face[:, 1] > 8.9, 0.15, -0.9), -0.9 * np.ones(len(q))], axis=1)
        part.brown = g.smooth_step(9.15, 9.55, face[:, 1]) * g.smooth_step(-0.95, -0.4, face[:, 2])
    else:
        chest = np.exp(-((q[:, 0] / 0.34) ** 2 + ((q[:, 1] - 1.95) / 0.26) ** 2)) * g.smooth_step(0.25, 0.65, n[:, 2]) * trunk
        part.fur = 0.042 * trunk + 0.060 * arms + 0.080 * fores + 0.055 * legs
        part.fur *= 1 - 0.80 * np.clip(chest * 1.2, 0, 1)
        part.fur *= 1 - 0.25 * behind * trunk
        wrist = np.minimum(np.linalg.norm(q - ENDS['handL'][0], axis=1), np.linalg.norm(q - ENDS['handR'][0], axis=1))
        ankle = np.minimum(np.linalg.norm(q - ENDS['footL'][0], axis=1), np.linalg.norm(q - ENDS['footR'][0], axis=1))
        part.fur *= 0.45 + 0.55 * g.smooth_step(0.05, 0.22, np.minimum(wrist, ankle))
        way = trunk[:, None] * np.stack([q[:, 0] * 0.5, -np.ones(len(q)), np.zeros(len(q))], axis=1)
        for name, along in limb_ways.items():
            out = (q - ENDS[name][0]) - ((q - ENDS[name][0]) @ along)[:, None] * along
            way += w[name][:, None] * (along + 0.0 * out)
        for side in 'LR':
            way += (w['hand' + side] * 1.0)[:, None] * limb_ways['fore' + side] + (w['foot' + side])[:, None] * limb_ways['shin' + side]
        saddle = behind * g.smooth_step(0.72, 1.00, q[:, 1]) * g.smooth_step(2.26, 1.98, q[:, 1]) * g.smooth_step(0.66, 0.42, np.abs(q[:, 0]))
        part.silver = np.clip(saddle * (trunk + 0.9 * legs + 0.45 * arms), 0, 1)
        flank = g.smooth_step(0.5, 0.0, n[:, 2]) * g.smooth_step(0.9, 1.2, q[:, 1]) * g.smooth_step(1.9, 1.6, q[:, 1]) * trunk
        part.silver = np.maximum(part.silver, 0.45 * flank)
    way = way - (way * n).sum(axis=1, keepdims=True) * n
    part.comb = way / np.maximum(np.linalg.norm(way, axis=1, keepdims=True), 1e-6)


coat(body, 'body')
coat(head, 'head')

# How much of the sky every place sees.
print('light')


def see_light(all_parts):
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    points, out, count = [], [], 0
    for part in all_parts:
        points.append(part.points)
        out.append(triangles(part.faces)[0] + count)
        count += len(part.points)
    tree = BVHTree.FromPolygons([Vector(q) for q in np.vstack(points)], np.vstack(out).tolist())
    rng = np.random.default_rng(4)
    ways = rng.normal(size=(64, 3))
    ways /= np.linalg.norm(ways, axis=1, keepdims=True)
    for part in all_parts:
        found = np.zeros(len(part.points))
        for i, (q, n) in enumerate(zip(part.points, part.normals)):
            total = hit = 0.0
            # In the nose and in the mouth there is not much room before the next wall.
            start = Vector(q + n * (0.006 if part is head else 0.02))
            for way in ways:
                c = way @ n
                if c < 0.05:
                    continue
                gain = c * (0.6 + 0.4 * way[1])
                total += gain
                if tree.ray_cast(start, Vector(way), 1.2)[0] is not None:
                    hit += gain
            found[i] = 1 - hit / total
        part.light = found


see_light([body, head])
# This was with his mouth closed. When it is open some light gets in.
head.light = np.maximum(head.light, 0.22 * in_head_mouth * g.smooth_step(0.24, 0.50, head.points[:, 2]))


def fur_uv(part, size):
    """Places on the repeating picture of the fur. Its hairs run down the picture, so on arms and legs the picture is rolled
    around the bone; everywhere else it lies flat on the side that a triangle faces. Where two such pieces meet, one point
    becomes two."""
    tri = triangles(part.faces)[0]
    a, b, c = (part.points[tri[:, k]] for k in range(3))
    way = np.cross(b - a, c - a)
    side = np.abs(way).argmax(axis=1)
    strongest = part.weights.argmax(axis=1)
    limbs = {BONES.index(name): name for name in limb_ways}
    faces_, uvs_, known, where, place_ = [], [], {}, [], []
    for t, s, w in zip(tri, side, way):
        owner = np.bincount(strongest[t]).argmax()
        corners_ = []
        first = None
        for v in t:
            q = part.points[v]
            if owner in limbs:
                name = limbs[owner]
                along = limb_ways[name]
                start = ENDS[name][0]
                across = np.cross(along, [0, 0, 1.0])
                across /= np.linalg.norm(across)
                third = np.cross(along, across)
                off = q - start
                angle = np.arctan2(off @ third, off @ across)
                if first is None:
                    first = angle
                angle = first + (angle - first + np.pi) % (2 * np.pi) - np.pi
                # The picture repeats exactly once around, whatever the thickness.
                uv = (angle / (2 * np.pi) * round(2 * np.pi * 0.16 / size), (off @ along) / size + owner * 0.37)
            elif s == 0:
                uv = (q[2] / size, -q[1] / size)
            elif s == 1:
                uv = (q[0] / size, -q[2] / size)
            else:
                uv = (q[0] / size + 0.43, -q[1] / size)
            key = (int(v), round(uv[0], 4), round(uv[1], 4))
            if key not in known:
                known[key] = len(where)
                where.append(int(v))
                place_.append(uv)
            corners_.append(known[key])
        faces_.append(corners_)
    return np.array(where), np.array(place_), faces_


def fur_piece(part, count=None):
    """The part of a piece that has fur, as its own mesh."""
    furry = part.fur > 0.003
    out = [face for face in triangles(part.faces)[0].tolist() if any(furry[v] for v in face)]
    return out


def gather(names, pieces):
    return np.concatenate([getattr(piece, names) for piece in pieces])


def four(weights):
    """The four strongest bones of every point, as whole numbers that add up to 255."""
    order = np.argsort(-weights, axis=1)[:, :4]
    some = np.take_along_axis(weights, order, axis=1)
    some = some / some.sum(axis=1, keepdims=True)
    whole = np.floor(some * 255).astype(int)
    whole[:, 0] += 255 - whole.sum(axis=1)
    return order.astype(np.uint8), whole.astype(np.uint8)


def signed(values):
    return np.clip(np.round(values * 127), -127, 127).astype(np.int8)


lists = {}


def save_mesh(name, pieces):
    count, out = 0, []
    for piece in pieces:
        out.append(triangles(piece.faces)[0] + count)
        count += len(piece.points)
    out = np.vstack(out)
    order, whole = four(gather('weights', pieces))
    lists[name + '.at'] = gather('points', pieces).astype(np.float32)
    lists[name + '.normal'] = signed(np.hstack([gather('normals', pieces), np.zeros((count, 1))]))
    lists[name + '.bones'], lists[name + '.weights'] = order, whole
    lists[name + '.roar'] = np.round(np.hstack([gather('roar', pieces), np.zeros((count, 1))]) * 32767 / 0.5).clip(-32767, 32767).astype(np.int16)
    lists[name + '.faces'] = out.astype(np.uint16).ravel()
    print(name, count, 'points', len(out), 'triangles')
    return count


skin_parts = [part for part in parts]
save_mesh('skin', skin_parts)
# The first row of a picture is its top, so places count from there.
lists['skin.uv'] = np.round(np.clip(gather('uvs', skin_parts) * [1, -1] + [0, 1], 0, 1) * 65535).astype(np.uint16)
lists['skin.tone'] = np.hstack([np.clip(gather('light', skin_parts), 0, 1)[:, None] * 255, gather('kind', skin_parts)[:, None] * 100, np.zeros((lists['skin.at'].shape[0], 2))]).round().astype(np.uint8)

coats = []
for part in (body, head):
    piece = Part(part.points, fur_piece(part), part.normals, part.weights, roar=part.roar)
    for name in ('fur', 'comb', 'silver', 'brown', 'light'):
        setattr(piece, name, getattr(part, name))
    if part is head:
        # The fur of the head needs fewer points than the skin with its folds.
        keep = np.unique([v for face in piece.faces for v in face])
        to = {int(v): i for i, v in enumerate(keep)}
        few_points, few_faces = fewer(part.points[keep], [[to[v] for v in face] for face in piece.faces], 2200)
        near = nearest(few_points, part.points)
        few = Part(few_points, few_faces, part.normals[near], part.weights[near], roar=part.roar[near])
        for name in ('fur', 'comb', 'silver', 'brown', 'light'):
            setattr(few, name, getattr(part, name)[near])
        piece = few
    at, uv, corners = fur_uv(piece, 0.42)
    split = Part(piece.points[at], corners, piece.normals[at], piece.weights[at], uv, roar=piece.roar[at])
    for name in ('fur', 'comb', 'silver', 'brown', 'light'):
        setattr(split, name, getattr(piece, name)[at])
    coats.append(split)
for coat_ in coats:
    used_ = np.unique([v for face in coat_.faces for v in face])
    to = np.full(len(coat_.points), -1)
    to[used_] = np.arange(len(used_))
    coat_.faces = [[int(to[v]) for v in face] for face in coat_.faces]
    for name in ('points', 'normals', 'weights', 'uvs', 'roar', 'fur', 'comb', 'silver', 'brown', 'light'):
        setattr(coat_, name, getattr(coat_, name)[used_])
save_mesh('fur', coats)
lists['fur.uv'] = gather('uvs', coats).astype(np.float32)
lists['fur.comb'] = signed(np.hstack([gather('comb', coats), np.zeros((lists['fur.at'].shape[0], 1))]))
lists['fur.look'] = np.stack([gather('fur', coats) / 0.1 * 255, gather('silver', coats) * 255, gather('brown', coats) * 255, gather('light', coats) * 255], axis=1).clip(0, 255).round().astype(np.uint8)

# ---- Where a man can hold on: a place on the skin, seen from a bone, for a man who hugs it. `up` is where his head points.
solid, solid_faces = np.vstack([body.points, head.points]), np.vstack([triangles(body.faces)[0], triangles(head.faces)[0] + len(body.points)])


def outside(start, way):
    """The first place where a ray from inside the gorilla comes out of his skin."""
    a, b, c = (solid[solid_faces[:, k]] for k in range(3))
    u, v = b - a, c - a
    h = np.cross(way, v)
    d = (u * h).sum(axis=1)
    d = np.where(np.abs(d) < 1e-12, 1e-12, d)
    t = start - a
    x = (t * h).sum(axis=1) / d
    q = np.cross(t, u)
    y = (q @ way) / d
    far = (v * q).sum(axis=1) / d
    hit = (x >= 0) & (y >= 0) & (x + y <= 1) & (far > 0.03) & (np.cross(u, v) @ way > 0)
    return start + way * far[hit].min()


def hold(bone, start, way, up, more=0.0):
    way = np.array(way, float) / np.linalg.norm(way)
    up = np.array(up, float) - np.array(up, float) @ way * way
    up /= np.linalg.norm(up)
    place = outside(np.array(start, float), way) + way * (0.17 + more)
    return {'bone': BONES.index(bone), 'at': np.round(place, 3).tolist(), 'out': np.round(way, 3).tolist(), 'up': np.round(up, 3).tolist()}


def both(bone, start, way, up, more=0.0):
    flip = np.array([-1, 1, 1])
    return [hold(bone + 'L' if bone in ('arm', 'fore', 'thigh', 'shin') else bone, start, way, up, more),
            hold(bone + 'R' if bone in ('arm', 'fore', 'thigh', 'shin') else bone, start * flip, way * flip, up * flip, more)]


mid = lambda name, t: ENDS[name][0] * (1 - t) + ENDS[name][1] * t
v3 = lambda *x: np.array(x, float)
holds = (both('spine', v3(0.24, 1.62, -0.06), v3(0.30, 0, -1), v3(0, 1, 0)) + both('arm', mid('armL', 0.35), v3(0.72, 0.60, -0.25), ENDS['armL'][0] - ENDS['armL'][1])
         + both('chest', v3(0.27, 2.02, -0.05), v3(0.22, 0.30, -1), v3(0.1, 1, 0)) + both('spine', v3(0.1, 1.50, 0), v3(1, 0, -0.05), v3(0, 1, 0.15))
         + both('fore', mid('foreL', 0.4), v3(0.75, 0.25, -0.60), ENDS['foreL'][0] - ENDS['foreL'][1]) + both('thigh', mid('thighL', 0.5), v3(0.9, 0.1, -0.35), v3(0, 1, 0))
         + [hold('chest', v3(0, 2.1, -0.05), v3(0, 0.45, -1), v3(0, 1, 0)), hold('spine', v3(0, 1.4, -0.05), v3(0, 0, -1), v3(0, 1, 0))]
         # The second layer: men who climb on other men.
         + both('chest', v3(0.16, 1.9, -0.05), v3(0.45, 0.1, -1), v3(0.3, 1, 0), 0.36) + both('spine', v3(0.12, 1.55, -0.05), v3(0.9, 0, -0.8), v3(-0.3, 1, 0), 0.38)
         + [hold('chest', v3(0, 2.0, -0.05), v3(0, 0.1, -1), v3(0.25, 1, 0), 0.40), hold('spine', v3(0, 1.5, -0.05), v3(0.1, -0.1, -1), v3(-0.3, 1, 0), 0.42)])
notes = {'palm': np.round(PALM['L'], 4).tolist(), 'holds': holds, 'bones': [{'name': name, 'parent': BONES.index(PARENT[name]) if PARENT[name] else -1, 'from': np.round(ENDS[name][0], 4).tolist(), 'to': np.round(ENDS[name][1], 4).tolist()} for name in BONES],
         'fur': 0.1, 'roar': 0.5}
size = pack(os.path.join(OUT, 'gorilla.glb'), lists, notes)
print('gorilla.glb', size // 1024, 'KB')
for name, quality in (('skin', 88), ('bumps', 90)) if PAINT else ():
    picture = PIL.Image.open(os.path.join(WORK, f'gorilla-{name}.png')).resize((1024, 1024), PIL.Image.LANCZOS)
    picture.save(os.path.join(OUT, f'gorilla-{name}.jpg'), quality=quality, subsampling=0)
