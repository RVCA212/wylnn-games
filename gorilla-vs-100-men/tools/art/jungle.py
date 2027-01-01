"""
The wall of plants around the clearing: groups of plants, each rendered flat from the front, side by side in one picture.

    python tools/art/jungle.py [card ...]      renders these cards, or all, and puts the picture together

Three things are rendered of each card: its color with the shade that the leaves throw on each other, where there is a
leaf at all, and which way the leaves look. The game turns the cards to the middle of the clearing and lights them.
"""
import math
import os
import sys

import numpy as np
import PIL.Image
from scipy.ndimage import gaussian_filter, distance_transform_edt

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bpy  # noqa: E402
from mathutils import Euler, Matrix, Vector  # noqa: E402

import blend  # noqa: E402
import noise  # noqa: E402

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = os.environ.get('WYLNN_WORK', '/tmp/wylnn-art')
SOURCES = os.environ['WYLNN_ART']
OUT = os.path.join(HERE, '..', '..', 'assets', 'tex')
LEAVES = os.path.join(WORK, 'leaves')
os.makedirs(LEAVES, exist_ok=True)

# ---- Pictures of single leaves, drawn by arithmetic. v goes from the stalk to the tip, u across.


def canvas(wide, tall):
    v, u = np.meshgrid((np.arange(tall) + 0.5) / tall, (np.arange(wide) + 0.5) / wide * 2 - 1, indexing='ij')
    return u, v


def grain(shape, sizes, seed):
    rng = np.random.default_rng(seed)
    total = np.zeros(shape)
    for size, much in sizes:
        field = gaussian_filter(rng.normal(size=shape), size)
        total += field / field.std() * much
    return total


def keep(name, color, alpha):
    """Colors are light, not sRGB. Under the holes the color of the leaf goes on, so that no dark line shows around it."""
    there = alpha > 0.5
    _, (iy, ix) = distance_transform_edt(~there, return_indices=True)
    color = color[iy, ix]
    picture = np.concatenate([np.clip(color, 0, 1) ** (1 / 2.2), np.clip(alpha, 0, 1)[..., None]], axis=2)
    path = os.path.join(LEAVES, f'{name}.png')
    PIL.Image.fromarray((picture[::-1] * 255 + 0.5).astype(np.uint8)).save(path)
    return path


def mixed(a, b, t):
    return np.asarray(a) * (1 - t[..., None]) + np.asarray(b) * t[..., None]


def edge(distance, soft):
    return np.clip(0.5 - distance / soft, 0, 1)


def banana(name, seed, torn, tint=(0.115, 0.235, 0.018), narrow=1.0):
    wide, tall = 384, 1024
    u, v = canvas(wide, tall)
    side = np.abs(u)
    half = (np.clip(v, 0, 1) ** 0.42 * np.clip(1 - v, 0, 1) ** 0.5) / 0.66 * 0.94 * narrow
    half *= 1 + 0.02 * np.sin(v * 50 + 3 * np.sign(u))
    alpha = edge(side - half, 0.012)
    rng = np.random.default_rng(seed)
    # The wind tears it along its veins, which go out from the middle and a little up.
    along = v - side * 0.10
    for s in (-1, 1):
        for _ in range(torn):
            at, deep, much = rng.uniform(0.08, 0.95), rng.uniform(0.05, 0.85), rng.uniform(0.002, 0.016)
            cut = (np.sign(u) == s) & (side > deep * half) & (np.abs(along - at) < much * ((side - deep * half) / 0.5) ** 0.7)
            alpha[cut] = 0
    veins = 0.5 + 0.5 * np.sin(along * tall * 0.42)
    tone = 0.85 + 0.10 * veins + 0.10 * grain(u.shape, [(20, 1), (5, 0.4)], seed)
    color = np.asarray(tint)[None, None] * tone[..., None]
    color = mixed(color, np.asarray(tint) * [1.5, 1.25, 1.2], np.clip(side / np.maximum(half, 0.01), 0, 1) ** 3 * 0.4)
    rib = np.clip(1 - side / (0.045 * (1.1 - v)), 0, 1)
    color = mixed(color, (0.30, 0.40, 0.10), np.clip(rib * 1.6, 0, 1) * 0.85)
    brown = np.clip(grain(u.shape, [(9, 1)], seed + 5) * 0.5 - 0.9 + (side / np.maximum(half, 0.01)) ** 8 * 1.0, 0, 1)
    color = mixed(color, (0.20, 0.13, 0.04), brown * 0.8)
    alpha = np.maximum(alpha, edge(side - 0.03, 0.01) * (v < 0.06))
    return keep(name, color, alpha)


def ear(name, seed, tint=(0.085, 0.20, 0.022), lobes=0.24):
    """A leaf like a heart, of elephant ears and philodendrons. Its stalk comes in at v = `lobes`."""
    size = 640
    u, v = canvas(size, size)
    t = (v - lobes) / (1 - lobes)
    upper = np.clip(1 - np.clip(t, 0, 1) ** 1.35, 0, 1) ** 0.85 * 0.82
    lower = 0.82 * np.sqrt(np.clip(1 - (np.clip(-t, 0, 1) * (1 - lobes) / lobes) ** 2.2, 0, 1))
    half = np.where(t > 0, upper, lower)
    notch = np.where(t < -0.01, 0.15 * np.clip(-t * 4.2, 0, 1) ** 0.7, 0)
    side = np.abs(u)
    wave = 0.018 * np.sin(v * 31 + seed) + 0.012 * np.sin(v * 57)
    alpha = edge(side - half - wave, 0.01) * np.where(t < 0, edge(notch - side, 0.01), 1)
    way, far = np.arctan2(side, t * (1 - lobes) * 2 + 1e-9), np.hypot(u, t * (1 - lobes) * 2)
    veins = np.zeros_like(u)
    for i, angle in enumerate((0.0, 0.42, 0.8, 1.2, 1.65, 2.15, 2.6)):
        veins = np.maximum(veins, np.clip(1 - np.abs(way - angle - 0.10 * far) * far / (0.016 if i else 0.022), 0, 1))
    fine = 0.5 + 0.5 * np.sin(way * 46 + far * 9)
    tone = 0.86 + 0.10 * grain(u.shape, [(26, 1), (6, 0.5)], seed) + 0.07 * fine
    color = np.asarray(tint)[None, None] * tone[..., None]
    color = mixed(color, np.asarray(tint) * [2.3, 1.7, 1.8], np.clip(veins * 1.4, 0, 1) * 0.75)
    return keep(name, color, alpha)


def frond(name, seed, tint=(0.085, 0.19, 0.018), count=42, droop=0.55, leaflet=0.46):
    """Half of a palm: a rib with narrow leaves on both sides, in one picture."""
    wide, tall = 768, 1024
    u, v = canvas(wide, tall)
    rng = np.random.default_rng(seed)
    alpha = edge(np.abs(u) - 0.012 * (1.15 - v), 0.006) * (v < 0.97)
    color = np.broadcast_to(np.array((0.16, 0.20, 0.05)), (tall, wide, 3)).copy()
    ratio = wide / tall / 2
    for i in range(count):
        at = 0.10 + 0.87 * (i + 0.5) / count
        for s in (-1, 1):
            if rng.uniform() < 0.05:
                continue
            long = leaflet * 2 * (0.35 + 0.65 * math.sin(math.pi * min(1, (at - 0.05) * 1.05) ** 0.8)) * rng.uniform(0.88, 1.08)
            angle = math.radians(rng.uniform(46, 56) - 22 * at)
            # From the rib outwards and up, and its end sinks.
            x, y = u * s * ratio * 2, v - at - rng.uniform(-0.004, 0.004)
            a = x * math.sin(angle) + y * math.cos(angle)
            b = -x * math.cos(angle) + y * math.sin(angle) + droop * 0.35 * np.clip(a, 0, 1) ** 2 / max(long, 0.1)
            long *= 0.5
            p = a / long
            half = 0.0105 * np.clip(1 - p, 0, 1) ** 0.55 * np.clip(p * 9, 0, 1) ** 0.5
            inside = edge(np.abs(b) - half, 0.0035) * (p > 0) * (p < 1)
            tone = rng.uniform(0.75, 1.25) * (0.82 + 0.18 * np.sign(b)) * (1 - 0.15 * p)
            own = np.asarray(tint)[None, None] * tone[..., None]
            over = inside > 0.4
            color[over] = own[over]
            alpha = np.maximum(alpha, inside)
    return keep(name, color, alpha)


def spray(name, seed, tint, count=26, size=0.15, slim=0.42):
    """A twig full of simple leaves: what the crowns of trees are made of."""
    side = 768
    u, v = canvas(side, side)
    u = u / 2
    v = v - 0.5
    rng = np.random.default_rng(seed)
    alpha = np.zeros((side, side))
    color = np.broadcast_to(np.array((0.10, 0.08, 0.04)), (side, side, 3)).copy()
    for twig in range(5):
        angle = rng.uniform(-1.1, 1.1)
        x, y = u * math.cos(angle) + (v + 0.45) * math.sin(angle) * -1, (v + 0.45) * math.cos(angle) + u * math.sin(angle)
        line = edge(np.abs(x + 0.02 * np.sin(y * 9 + twig)) - 0.0035, 0.003) * (y > 0) * (y < 0.8)
        alpha = np.maximum(alpha, line)
    for _ in range(count):
        r, where = 0.37 * math.sqrt(rng.uniform()), rng.uniform(0, 2 * math.pi)
        cx, cy = r * math.cos(where), r * math.sin(where)
        angle = math.atan2(cx, cy + 0.35) + rng.normal() * 0.55
        x, y = u - cx, v - cy
        a, b = x * math.sin(angle) + y * math.cos(angle), x * math.cos(angle) - y * math.sin(angle)
        long = size * rng.uniform(0.7, 1.25)
        p = a / long + 0.5
        half = long * slim * 0.5 * np.clip(p, 0, 1) ** 0.5 * np.clip(1 - p, 0, 1) ** 0.75 * 2.3
        inside = edge(np.abs(b) - half, 0.004) * (p > 0) * (p < 1)
        tone = rng.uniform(0.6, 1.35) * (1 + 0.16 * np.sign(b)) * np.where(np.abs(b) < 0.0022, 1.35, 1)
        over = inside > 0.4
        color[over] = (np.asarray(tint)[None, None] * tone[..., None])[over]
        alpha = np.maximum(alpha, inside)
    return keep(name, color, alpha)


PICTURES = {
    'banana1': lambda n: banana(n, 3, 9),
    'banana2': lambda n: banana(n, 8, 24, (0.10, 0.215, 0.016)),
    'banana3': lambda n: banana(n, 12, 2, (0.15, 0.29, 0.022)),
    'helico': lambda n: banana(n, 21, 1, (0.095, 0.21, 0.02), 0.8),
    'ear1': lambda n: ear(n, 2),
    'ear2': lambda n: ear(n, 5, (0.12, 0.265, 0.026)),
    'ear3': lambda n: ear(n, 9, (0.055, 0.14, 0.02)),
    'frond1': lambda n: frond(n, 4),
    'frond2': lambda n: frond(n, 7, (0.11, 0.22, 0.02), 34, 0.8),
    'fern': lambda n: frond(n, 11, (0.12, 0.27, 0.025), 46, 0.2, 0.30),
    'spray1': lambda n: spray(n, 3, (0.075, 0.165, 0.016)),
    'spray2': lambda n: spray(n, 6, (0.11, 0.225, 0.02), 34, 0.12, 0.5),
    'spray3': lambda n: spray(n, 9, (0.05, 0.115, 0.014), 22, 0.19, 0.36),
}

# ---- Materials that can be rendered in three ways

MODES = {}


def switchable(material, color, alpha, normal=None, glow=0.5):
    """`color` and `alpha` are sockets. Gives the material three outputs: lit, only color, and only which way it looks."""
    nodes, links = material.node_tree.nodes, material.node_tree.links
    for node in [n for n in nodes if n.type == 'OUTPUT_MATERIAL']:
        nodes.remove(node)
    out = nodes.new('ShaderNodeOutputMaterial')
    clear = nodes.new('ShaderNodeBsdfTransparent')
    geometry = nodes.new('ShaderNodeNewGeometry')

    def holed(shader):
        if alpha is None:
            return shader
        mix = nodes.new('ShaderNodeMixShader')
        # A leaf is there or not.
        there = nodes.new('ShaderNodeMath')
        there.operation = 'GREATER_THAN'
        there.inputs[1].default_value = 0.45
        links.new(alpha, there.inputs[0])
        links.new(there.outputs[0], mix.inputs[0])
        links.new(clear.outputs[0], mix.inputs[1])
        links.new(shader, mix.inputs[2])
        return mix.outputs[0]

    white = nodes.new('ShaderNodeBsdfDiffuse')
    white.inputs['Color'].default_value = (0.7, 0.7, 0.7, 1)
    lit = white.outputs[0]
    if glow:
        # Light goes through leaves.
        behind = nodes.new('ShaderNodeBsdfTranslucent')
        behind.inputs['Color'].default_value = (0.7, 0.7, 0.7, 1)
        both = nodes.new('ShaderNodeMixShader')
        both.inputs[0].default_value = glow * 0.6
        links.new(white.outputs[0], both.inputs[1])
        links.new(behind.outputs[0], both.inputs[2])
        lit = both.outputs[0]
    shine = nodes.new('ShaderNodeEmission')
    links.new(color, shine.inputs['Color'])
    way = nodes.new('ShaderNodeEmission')
    flip = nodes.new('ShaderNodeVectorMath')
    flip.operation = 'SCALE'
    links.new(normal or geometry.outputs['Normal'], flip.inputs[0])
    flip.inputs['Scale'].default_value = 0.5
    shift = nodes.new('ShaderNodeVectorMath')
    shift.operation = 'ADD'
    shift.inputs[1].default_value = (0.5, 0.5, 0.5)
    links.new(flip.outputs[0], shift.inputs[0])
    links.new(shift.outputs[0], way.inputs['Color'])
    MODES[material.name] = {'shade': holed(lit), 'color': holed(shine.outputs[0]), 'way': holed(way.outputs[0]), 'out': out.inputs['Surface']}


def render_as(mode):
    for name, sockets in MODES.items():
        bpy.data.materials[name].node_tree.links.new(sockets[mode], sockets['out'])


_leaf_materials = {}


def leaf_material(name, tone=1.0, warm=0.0):
    """`tone` makes it darker or lighter, `warm` more yellow."""
    key = f'{name} {tone:.2f} {warm:.2f}'
    if key in _leaf_materials:
        return _leaf_materials[key]
    path = os.path.join(LEAVES, f'{name}.png')
    made = bpy.data.materials.new(key)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    nodes.clear()
    at = nodes.new('ShaderNodeTexImage')
    at.image = blend.picture(path)
    at.extension = 'CLIP'
    mix = nodes.new('ShaderNodeMix')
    mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
    mix.inputs['Factor'].default_value = 1
    links.new(at.outputs['Color'], mix.inputs[6])
    mix.inputs[7].default_value = (tone * (1 + warm), tone * (1 + warm * 0.25), tone * (1 - warm * 0.5), 1)
    switchable(made, mix.outputs[2], at.outputs['Alpha'])
    _leaf_materials[key] = made
    return made


# ---- Shapes

_shapes = {}


def leaf_shape(bend, fold, curl, across=6, along=14):
    """A square that reaches from 0 to 1 along z and -0.5 to 0.5 along x, bent down by `bend` degrees towards its end and folded along its rib."""
    key = (bend, fold, curl)
    if key in _shapes:
        return _shapes[key]
    points, faces, uvs = [], [], []
    y = z = 0.0
    spine = []
    for i in range(along + 1):
        spine.append((y, z, math.radians(bend) * (i / along) ** 1.4))
        angle = math.radians(bend) * ((i + 0.5) / along) ** 1.4
        y -= math.sin(angle) / along
        z += math.cos(angle) / along
    for i, (y, z, angle) in enumerate(spine):
        for k in range(across + 1):
            u = k / across - 0.5
            lift = abs(u) * math.tan(math.radians(fold)) - (abs(u) * 2) ** 2 * curl * 0.25
            points.append((u, y + lift * math.cos(angle) * 1.0, z + lift * math.sin(angle)))
            uvs.append((k / across, i / along))
    for i in range(along):
        for k in range(across):
            a = i * (across + 1) + k
            faces.append((a, a + 1, a + across + 2, a + across + 1))
    data = bpy.data.meshes.new(f'leaf{key}')
    data.from_pydata(points, [], faces)
    layer = data.uv_layers.new(name='UVMap')
    for loop in data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    data.shade_smooth()
    _shapes[key] = data
    return data


def put(data, material, matrix):
    thing = bpy.data.objects.new('thing', data)
    thing.matrix_world = matrix
    thing.data = data
    if not data.materials:
        data.materials.append(None)
    thing.material_slots[0].link = 'OBJECT'
    thing.material_slots[0].material = material
    bpy.context.scene.collection.objects.link(thing)
    return thing


def leaf(name, at, turn, tip, long, wide, bend=50, fold=12, curl=0.2, roll=0.0, tone=1.0, warm=0.0, attach=0.0):
    """One leaf that starts at `at` (x, depth, height). `turn`: to which side it goes (0 is to us), `tip`: how far it leans out, in degrees."""
    shape = leaf_shape(round(bend / 10) * 10, round(fold / 6) * 6, round(curl, 1))
    way = Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(tip), 4, 'X') @ Matrix.Rotation(math.radians(roll), 4, 'Z')
    size = Matrix.Diagonal((wide, long, long, 1))
    lift = Matrix.Translation((0, 0, -attach))
    return put(shape, leaf_material(name, round(tone * 8) / 8, round(warm * 5) / 5), Matrix.Translation(at) @ way @ size @ lift)


_stem_material = {}


def tube(points, radii, color=(0.10, 0.15, 0.03), sides=7, image=None):
    """A stalk, a liana or a trunk along points."""
    points = [Vector(p) for p in points]
    ring, faces, uvs = [], [], []
    length = 0.0
    for i, p in enumerate(points):
        way = (points[min(i + 1, len(points) - 1)] - points[max(i - 1, 0)]).normalized()
        a = way.orthogonal().normalized() if i == 0 else (a - way * a.dot(way)).normalized()
        b = way.cross(a)
        if i:
            length += (p - points[i - 1]).length
        for k in range(sides + 1):
            angle = 2 * math.pi * k / sides
            r = radii[i] if not callable(radii) else radii(i, angle, p)
            ring.append(p + (a * math.cos(angle) + b * math.sin(angle)) * r)
            uvs.append((k / sides, length))
    for i in range(len(points) - 1):
        for k in range(sides):
            q = i * (sides + 1) + k
            faces.append((q, q + 1, q + sides + 2, q + sides + 1))
    data = bpy.data.meshes.new('tube')
    data.from_pydata([tuple(p) for p in ring], [], faces)
    layer = data.uv_layers.new(name='UVMap')
    for loop in data.loops:
        layer.data[loop.index].uv = uvs[loop.vertex_index]
    data.shade_smooth()
    key = (image, tuple(color))
    if key not in _stem_material:
        made = bpy.data.materials.new(f'stem{len(_stem_material)}')
        made.use_nodes = True
        nodes, links = made.node_tree.nodes, made.node_tree.links
        nodes.clear()
        if image:
            folder = f'{SOURCES}/ph/tex/{image}'
            files = {kind: next(os.path.join(folder, f) for f in sorted(os.listdir(folder)) if f.startswith(kind)) for kind in ('Diffuse', 'nor_gl')}
            place = nodes.new('ShaderNodeTexCoord')
            scale = nodes.new('ShaderNodeMapping')
            scale.inputs['Scale'].default_value = (2, 0.45, 1)
            links.new(place.outputs['UV'], scale.inputs[0])
            at = nodes.new('ShaderNodeTexImage')
            at.image = blend.picture(files['Diffuse'])
            links.new(scale.outputs[0], at.inputs[0])
            bump = nodes.new('ShaderNodeTexImage')
            bump.image = blend.picture(files['nor_gl'], colour=False)
            links.new(scale.outputs[0], bump.inputs[0])
            bend = nodes.new('ShaderNodeNormalMap')
            bend.inputs['Strength'].default_value = 1.6
            links.new(bump.outputs[0], bend.inputs['Color'])
            # Moss grows where the noise says so.
            cloud = nodes.new('ShaderNodeTexNoise')
            cloud.inputs['Scale'].default_value = 1.3
            cloud.inputs['Detail'].default_value = 8
            links.new(nodes.new('ShaderNodeNewGeometry').outputs['Position'], cloud.inputs['Vector'])
            much = nodes.new('ShaderNodeMapRange')
            much.inputs['From Min'].default_value, much.inputs['From Max'].default_value = 0.46, 0.62
            links.new(cloud.outputs[0], much.inputs[0])
            dark = nodes.new('ShaderNodeMix')
            dark.data_type, dark.blend_type = 'RGBA', 'MULTIPLY'
            dark.inputs['Factor'].default_value = 1
            dark.inputs[7].default_value = (*color, 1)
            links.new(at.outputs[0], dark.inputs[6])
            moss = nodes.new('ShaderNodeMix')
            moss.data_type = 'RGBA'
            links.new(much.outputs[0], moss.inputs['Factor'])
            links.new(dark.outputs[2], moss.inputs[6])
            moss.inputs[7].default_value = (0.05, 0.085, 0.012, 1)
            switchable(made, moss.outputs[2], None, bend.outputs[0], glow=0)
        else:
            rgb = nodes.new('ShaderNodeRGB')
            rgb.outputs[0].default_value = (*color, 1)
            switchable(made, rgb.outputs[0], None, glow=0)
        _stem_material[key] = made
    data.materials.append(_stem_material[key])
    thing = bpy.data.objects.new('tube', data)
    bpy.context.scene.collection.objects.link(thing)
    return thing


_models = {}


def model(name):
    """The plants of a Poly Haven file, each around its own foot, with materials that can be switched."""
    if name in _models:
        return _models[name]
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=f'{SOURCES}/ph/models/{name}/{name}.gltf')
    made = []
    for thing in [o for o in bpy.data.objects if o not in before]:
        if thing.type == 'MESH':
            points = np.array([v.co for v in thing.data.vertices])
            low = points[points[:, 2] < points[:, 2].min() + 0.05 * np.ptp(points[:, 2])]
            thing.data.transform(Matrix.Translation(-Vector((low[:, 0].mean(), low[:, 1].mean(), points[:, 2].min()))))
            made.append((thing.name, thing.data, float(np.ptp(points[:, 2]))))
            for slot in thing.material_slots:
                own = slot.material
                if own.name in MODES:
                    continue
                shader = next(n for n in own.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
                link = lambda key: shader.inputs[key].links[0].from_socket if shader.inputs[key].links else None
                switchable(own, link('Base Color'), link('Alpha'), link('Normal'))
        bpy.data.objects.remove(thing)
    _models[name] = made
    return made


def plant(name, which, at, size=1.0, turn=0.0, lean=0.0):
    """A plant from a file. `which` picks those whose names have this in them."""
    parts = [entry for entry in model(name) if entry[0].endswith(which)]
    for _, data, _ in parts:
        thing = bpy.data.objects.new('plant', data)
        thing.matrix_world = Matrix.Translation(at) @ Matrix.Rotation(math.radians(lean), 4, 'Y') @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Scale(size, 4)
        bpy.context.scene.collection.objects.link(thing)


# ---- Plants

class Grow:
    def __init__(self, seed):
        self.rng = np.random.default_rng(seed)

    def u(self, a, b):
        return float(self.rng.uniform(a, b))

    def one(self, *names):
        return names[int(self.rng.integers(len(names)))]

    def banana(self, at, tall=3.0, leaves=8, tone=1.0):
        """A false trunk, and long leaves that rise out of its top and hang over."""
        x, y, z = at
        lean = self.u(-0.12, 0.12)
        top = tall * 0.42
        line = [(x + lean * t * t * tall, y, z + top * t) for t in np.linspace(0, 1, 6)]
        tube(line, [0.10 * tall / 3 * (1 - 0.45 * t) for t in np.linspace(0, 1, 6)], (0.13, 0.15, 0.045))
        ax, ay, az = line[-1]
        for i in range(leaves):
            turn = i * 137.5 + self.u(-20, 20)
            young = i / leaves
            tip = 62 - 50 * young + self.u(-8, 8)
            long = tall * self.u(0.62, 0.8) * (1 - 0.2 * abs(young - 0.5))
            stalk = long * 0.18
            a, b = math.radians(turn), math.radians(tip)
            way = Vector((math.sin(b) * math.sin(a), -math.sin(b) * math.cos(a), math.cos(b)))
            end = Vector((ax, ay, az)) + way * stalk
            tube([(ax, ay, az - 0.1), tuple(end)], [0.032, 0.018], (0.18, 0.26, 0.06), 5)
            leaf(self.one('banana1', 'banana2', 'banana2', 'banana3') if young < 0.85 else 'banana3', end, turn, tip, long, long * self.u(0.24, 0.3), bend=self.u(70, 110) * (1 - 0.6 * young), fold=self.u(6, 20), curl=self.u(0, 0.3), roll=self.u(-25, 25), tone=tone * self.u(0.8, 1.15), warm=self.u(-0.1, 0.35))

    def ears(self, at, tall=1.4, leaves=9, tone=1.0, names=('ear1', 'ear2', 'ear1')):
        """Elephant ears: big hearts that hang at the end of long stalks."""
        x, y, z = at
        for i in range(leaves):
            turn = i * 137.5 + self.u(-25, 25)
            out = self.u(0.15, 0.62) * tall * (0.5 + 0.5 * i / leaves)
            up = tall * self.u(0.55, 1.0) * (1.05 - 0.35 * i / leaves)
            a = math.radians(turn)
            end = Vector((x + out * math.sin(a), y - out * math.cos(a), z + up))
            tube([(x, y, z), (x + 0.4 * out * math.sin(a), y - 0.4 * out * math.cos(a), z + up * 0.62), tuple(end)], [0.022 * tall, 0.016 * tall, 0.009 * tall], (0.13, 0.19, 0.05), 5)
            long = tall * self.u(0.42, 0.66)
            leaf(self.one(*names), end, turn, self.u(95, 142), long, long * self.u(0.82, 0.98), bend=self.u(20, 50), fold=self.u(6, 18), curl=self.u(0.1, 0.5), roll=self.u(-14, 14), tone=tone * self.u(0.75, 1.2), warm=self.u(-0.1, 0.3), attach=0.24)

    def palm(self, at, long=2.6, fronds=9, tone=1.0, names=('frond1', 'frond2'), rise=0.0):
        """Fronds that go out from one place in all directions."""
        x, y, z = at
        for i in range(fronds):
            turn = i * 137.5 + self.u(-20, 20)
            tip = 18 + 62 * (1 - i / fronds) ** 0.8 + self.u(-7, 7) - rise
            size = long * self.u(0.8, 1.1)
            leaf(self.one(*names), (x, y, z), turn, tip, size, size * self.u(0.62, 0.8), bend=self.u(50, 90), fold=self.u(6, 24), curl=0, roll=self.u(-30, 30), tone=tone * self.u(0.75, 1.2), warm=self.u(-0.1, 0.4))

    def fern(self, at, long=0.9, fronds=13, tone=1.0):
        self.palm(at, long, fronds, tone, ('fern',))

    def crown(self, at, wide, tall, deep, count, size=0.9, tone=1.0, names=('spray1', 'spray2', 'spray1', 'spray3')):
        """Leaves on the outside of a cloud, more of them on top."""
        x, y, z = at
        for _ in range(count):
            a, b = self.u(0, 2 * math.pi), math.acos(self.u(-0.75, 1))
            r = self.u(0.72, 1.05)
            way = Vector((math.sin(b) * math.cos(a), math.sin(b) * math.sin(a), math.cos(b)))
            spot = (x + way.x * wide * r, y + way.y * deep * r, z + way.z * tall * r)
            s = size * self.u(0.7, 1.3)
            turn = math.degrees(math.atan2(way.x, -way.y)) + self.u(-40, 40)
            leaf(self.one(*names), spot, turn, 90 - math.degrees(math.asin(max(-1, min(1, way.z)))) * 0.7 + self.u(-30, 30), s, s, bend=self.u(10, 60), fold=12, curl=0.2, roll=self.u(-50, 50), tone=tone * self.u(0.7, 1.2) * (0.75 + 0.3 * way.z), warm=self.u(-0.1, 0.35))

    def liana(self, start, end, sag=0.8, thick=0.018, leaves=0, tone=1.0):
        a, b = Vector(start), Vector(end)
        line = []
        for t in np.linspace(0, 1, 16):
            p = a.lerp(b, t)
            p.z -= sag * 4 * t * (1 - t)
            p.x += 0.05 * math.sin(t * 19 + a.x)
            line.append(tuple(p))
        tube(line, [thick * (1 + 0.25 * math.sin(i * 2.1)) for i in range(16)], (0.085, 0.066, 0.036), 5)
        for _ in range(leaves):
            p = Vector(line[int(self.rng.integers(1, 15))])
            s = self.u(0.12, 0.24)
            leaf(self.one('ear1', 'ear3', 'ear2'), p, self.u(-180, 180), self.u(100, 160), s, s * 0.85, bend=20, tone=tone * self.u(0.8, 1.2), attach=0.24)

    def trunk(self, at, tall, thick, lean=0.0, climbers=14, tone=1.0, flare=1.0, lit=(0.8, 0.72, 0.6)):
        """A tree that is too tall for the picture, with roots like fins, moss, and plants that climb on it."""
        x, y, z = at
        seed = int(self.rng.integers(1000))
        steps = 26

        def radius(i, angle, p):
            t = i / (steps - 1)
            fins = max(0.0, math.sin(angle * 2.5 + seed)) ** 2
            base = math.exp(-t * tall / 1.1)
            lump = noise.cloudy(np.array([[math.cos(angle) + seed, math.sin(angle), t * tall * 0.6]]), 0.7, 3)[0] - 0.5
            return thick * (1 - 0.22 * t) * (1 + flare * base * (0.55 + 1.5 * fins) + 0.24 * lump)

        line = [(x + lean * t * tall + 0.12 * math.sin(t * 5 + seed), y, z - 0.15 + tall * t) for t in np.linspace(0, 1, steps)]
        tube(line, radius, lit, 40, 'bark_brown_02')
        for _ in range(climbers):
            t = self.u(0.02, 0.75) ** 1.2
            p = Vector(line[int(t * (steps - 1))])
            side = self.u(-75, 75)
            a = math.radians(side)
            p += Vector((math.sin(a), -math.cos(a), 0)) * thick * (1 + flare * math.exp(-t * tall / 1.1) * 0.8)
            s = self.u(0.22, 0.48)
            leaf(self.one('ear1', 'ear2', 'ear3'), p, side + self.u(-30, 30), self.u(95, 150), s, s * 0.85, bend=30, fold=12, curl=0.3, tone=tone * self.u(0.7, 1.15), warm=self.u(-0.1, 0.3), attach=0.24)


# ---- The cards: how wide and how high they are in metres, and in pixels

def low_ears(g):
    for x in np.linspace(-3.6, 3.6, 8):
        g.ears((x + g.u(-0.3, 0.3), g.u(-0.2, 1.1), 0), g.u(1.1, 2.1), int(g.u(8, 12)))
    for x in np.linspace(-3.7, 3.7, 9):
        g.fern((x + g.u(-0.3, 0.3), g.u(-0.9, -0.3), 0.05), g.u(0.55, 0.95), 12)
    for x in (-2.2, 1.0, 3.0):
        plant('calathea_orbifolia_01', g.one('_a', '_c'), (x, -1.0, 0), 1.1, g.u(0, 360))


def low_ferns(g):
    for x in np.linspace(-3.5, 3.5, 6):
        plant('fern_02', g.one('_a', '_b'), (x + g.u(-0.3, 0.3), g.u(-0.8, 0.2), 0), g.u(1.1, 1.9), g.u(0, 360))
    for x in np.linspace(-3.5, 3.5, 7):
        g.fern((x + g.u(-0.4, 0.4), g.u(0.3, 0.9), 0.1), g.u(1.0, 1.7), 15, 0.9)
    for x in (-3, -0.6, 2.2):
        plant('anthurium_botany_01', g.one('_a', '_b', '_d'), (x, -0.9, 0), g.u(1.2, 1.7), g.u(0, 360))
    for x in (-2.0, 1.4, 3.4):
        g.banana((x, 1.3, 0), g.u(2.6, 3.4), 7, 0.95)


def low_shrubs(g):
    for x in np.linspace(-3.5, 3.5, 8):
        plant('pachira_aquatica_01', g.one('_a', '_b', '_c', '_d'), (x + g.u(-0.3, 0.3), g.u(0.0, 1.2), 0), g.u(1.2, 1.9), g.u(0, 360))
    for x in np.linspace(-3.6, 3.6, 12):
        plant('nettle_plant', g.one('tall_a_LOD0', 'tall_b_LOD0', 'medium_a_LOD0'), (x + g.u(-0.2, 0.2), g.u(-0.8, -0.1), 0), g.u(3.2, 5.0), g.u(0, 360), g.u(-12, 12))
    for x in np.linspace(-3.4, 3.4, 5):
        g.ears((x, g.u(-0.9, -0.3), 0), g.u(0.6, 1.0), 9, 1.0, ('ear2', 'ear1'))
    g.crown((-1.2, 1.5, 1.7), 2.6, 1.2, 0.8, 60)
    g.crown((2.2, 1.5, 1.5), 1.9, 1.1, 0.8, 50)


def low_mixed(g):
    for x, t in ((-3.1, 3.3), (-0.4, 2.8), (2.6, 3.6)):
        g.banana((x, 0.5, 0), t, 9)
    for x in np.linspace(-3.6, 3.6, 7):
        g.ears((x + g.u(-0.3, 0.3), g.u(-0.9, 0.2), 0), g.u(0.8, 1.4), 9)
    for x in np.linspace(-3.4, 3.4, 5):
        plant('fern_02', g.one('_a', '_b'), (x + g.u(-0.3, 0.3), -1.0, 0), g.u(0.9, 1.3), g.u(0, 360))
    g.crown((1.0, 1.8, 1.6), 2.4, 1.3, 0.6, 50, 0.9, 0.8)


def tall_bananas(g):
    for x, y, t in ((-3.0, 0.6, 6.4), (-0.9, 1.4, 7.6), (1.5, 0.8, 6.0), (3.2, 1.6, 7.2), (0.3, -0.2, 4.4), (-2.0, -0.4, 4.0), (2.6, -0.6, 3.8)):
        g.banana((x, y, 0), t, 10, 0.95)
    g.crown((-2.4, 2.4, 3.0), 2.4, 2.6, 0.7, 130, 1.2, 0.7)
    g.crown((2.2, 2.4, 2.6), 2.4, 2.4, 0.7, 120, 1.2, 0.7)
    for x in np.linspace(-3.6, 3.6, 7):
        g.ears((x, g.u(-1.0, 0), 0), g.u(1.2, 2.0), 10)


def tall_leaves(g):
    for x, y, z, w, h, n in ((-2.2, 1.0, 4.6, 2.2, 1.9, 150), (1.9, 1.2, 5.4, 2.4, 1.8, 150), (0.0, 0.4, 2.8, 2.6, 1.5, 120), (-3.0, 0.2, 2.1, 1.4, 1.3, 70), (3.1, 0.2, 2.6, 1.4, 1.6, 80)):
        g.crown((x, y, z), w, h, 0.9, n, 1.15)
    g.trunk((-1.1, 1.8, 0), 8.5, 0.22, 0.05, 6)
    g.trunk((2.4, 1.9, 0), 8.5, 0.16, -0.04, 4)
    for x in np.linspace(-3.6, 3.6, 7):
        g.ears((x, g.u(-1.0, 0), 0), g.u(1.0, 1.8), 10)
    for _ in range(5):
        x = g.u(-3.5, 3.5)
        g.liana((x, 0, 7.8), (x + g.u(-1.5, 1.5), -0.3, g.u(3, 5)), g.u(0.2, 1.5), 0.02, 5)


def tall_palms(g):
    for x, y, z, s in ((-2.3, 0.8, 2.2, 3.2), (1.6, 1.2, 3.4, 3.6), (3.3, 0.4, 1.3, 2.8), (-0.4, 0.2, 0.8, 2.6)):
        g.palm((x, y, z), s, 13)
        tube([(x, y, 0), (x + 0.1, y, z)], [0.10, 0.07], (0.10, 0.075, 0.04), 9)
    g.crown((-1.5, 2.4, 3.2), 2.8, 2.6, 0.7, 150, 1.2, 0.65)
    g.crown((2.3, 2.5, 3.0), 1.9, 2.6, 0.7, 110, 1.2, 0.65)
    for x in np.linspace(-3.6, 3.6, 8):
        g.ears((x, g.u(-1.0, 0), 0), g.u(1.0, 1.9), 10, 1.0, ('ear1', 'ear2', 'ear3'))


def tall_dark(g):
    """Deeper in: trunks and shade."""
    g.trunk((-2.5, 0.6, 0), 8.5, 0.42, 0.02, 16)
    g.trunk((0.9, 1.3, 0), 8.5, 0.28, -0.03, 10)
    g.trunk((3.2, 0.9, 0), 8.5, 0.34, 0.01, 12)
    for x, z, w, h, n in ((-0.8, 1.6, 1.7, 1.3, 80), (2.2, 2.0, 1.6, 1.5, 80), (-3.4, 2.2, 1.2, 1.6, 60), (0.2, 6.9, 3.6, 1.0, 130)):
        g.crown((x, 1.6, z), w, h, 0.7, n, 1.1, 0.85)
    for x in np.linspace(-3.5, 3.5, 6):
        g.ears((x, g.u(-0.8, 0.3), 0), g.u(1.1, 1.9), 9, 0.95)
    for _ in range(8):
        x = g.u(-3.8, 3.8)
        g.liana((x, 0, 8.2), (x + g.u(-0.6, 0.6), -0.2, g.u(0.5, 4)), g.u(0, 0.5), 0.018, 3)


def branches(g):
    """What hangs down from above."""
    for x, z, w, h, n in ((-5.4, 6.2, 3.0, 1.9, 150), (-1.0, 6.8, 3.6, 1.7, 170), (4.2, 6.1, 3.6, 2.0, 180), (-3.0, 4.4, 1.9, 1.1, 70), (1.8, 4.6, 2.0, 1.0, 70), (6.4, 4.2, 1.5, 1.2, 50)):
        g.crown((x, 0.5, z), w, h, 1.0, n, 1.7)
    for _ in range(16):
        x = g.u(-7.5, 7.5)
        g.liana((x, 0, 6.5), (x + g.u(-0.8, 0.8), -0.3, g.u(0.3, 4.0)), g.u(0, 0.8), 0.028, 6)


def branches2(g):
    for x, z, s in ((-6.2, 5.6, 4.4), (-2.2, 6.6, 4.8), (2.4, 6.2, 4.6), (6.4, 5.8, 4.2)):
        g.palm((x, 0.5, z), s, 15, 1.0, ('frond1', 'frond2'), -18)
    for x, z, w, h, n in ((-4.2, 7.2, 3.6, 1.2, 130), (0.2, 7.2, 3.6, 1.2, 130), (4.8, 7.1, 3.4, 1.3, 130)):
        g.crown((x, 1.5, z), w, h, 1.0, n, 1.6, 0.85)
    for _ in range(10):
        x = g.u(-7.5, 7.5)
        g.liana((x, 0, 6.8), (x + g.u(-0.8, 0.8), -0.3, g.u(1.0, 4.0)), g.u(0, 0.8), 0.028, 4)


def trunks(g):
    """Four tall trees, side by side."""
    for i, (thick, lean, flare) in enumerate(((0.55, 0.0, 1.0), (0.36, 0.02, 0.6), (0.66, -0.01, 1.3), (0.28, -0.03, 0.5))):
        x = (i - 1.5) * 4
        g.trunk((x, 0, 0), 17, thick, lean, 26 if i % 2 == 0 else 12, 1.0, flare)
        for _ in range(3):
            a = x + g.u(-0.7, 0.7)
            g.liana((a, -thick, 16), (a + g.u(-0.5, 0.5), -thick - 0.1, g.u(1, 7)), g.u(0, 0.4), 0.024, 5)


# name: (what grows, seed, metres wide and high, place and size in the picture)
CARDS = {
    'bananas': (tall_bananas, 1, (8, 8), (0, 0, 1024, 1024)),
    'leaves': (tall_leaves, 2, (8, 8), (1024, 0, 1024, 1024)),
    'palms': (tall_palms, 3, (8, 8), (2048, 0, 1024, 1024)),
    'dark': (tall_dark, 4, (8, 8), (3072, 0, 1024, 1024)),
    'ears': (low_ears, 5, (8, 4), (0, 1024, 1024, 512)),
    'ferns': (low_ferns, 6, (8, 4), (1024, 1024, 1024, 512)),
    'shrubs': (low_shrubs, 7, (8, 4), (2048, 1024, 1024, 512)),
    'mixed': (low_mixed, 8, (8, 4), (3072, 1024, 1024, 512)),
    'branches': (branches, 9, (16, 8), (0, 1536, 1024, 512)),
    'branches2': (branches2, 10, (16, 8), (1024, 1536, 1024, 512)),
    'trunks': (trunks, 11, (16, 16), (2048, 1536, 512, 512)),
}


def render(name, draft=False):
    grow, seed, (wide, high), (_, _, across, down) = CARDS[name]
    scene = blend.clear()
    MODES.clear()
    for known in (_leaf_materials, _shapes, _stem_material, _models):
        known.clear()
    grow(Grow(seed))
    blend.sun((0.25, 0.85, 0.62), 4.2, (1, 1, 1), 0.06)
    blend.sky((1, 1, 1), 0.75)
    data = bpy.data.cameras.new('camera')
    data.type, data.ortho_scale, data.sensor_fit, data.clip_end = 'ORTHO', wide, 'HORIZONTAL', 100
    eye = bpy.data.objects.new('camera', data)
    eye.matrix_world = Matrix.Translation((0, -40, high / 2)) @ Euler((math.pi / 2, 0, 0)).to_matrix().to_4x4()
    scene.collection.objects.link(eye)
    scene.camera = eye
    scene.render.resolution_x, scene.render.resolution_y = across, down
    scene.render.film_transparent = True
    scene.cycles.transparent_max_bounces = 32
    scene.cycles.max_bounces = 4
    scene.render.threads = int(os.environ.get('THREADS', os.cpu_count()))
    for mode, samples in (('shade', 12 if draft else 64), ('color', 6 if draft else 12), ('way', 6 if draft else 12)):
        render_as(mode)
        scene.cycles.samples = samples
        scene.cycles.use_denoising = mode == 'shade'
        scene.render.image_settings.file_format = 'PNG'
        # Ways are numbers. Colors keep more of their dark parts as sRGB.
        scene.view_settings.view_transform = 'Raw' if mode == 'way' else 'Standard'
        scene.render.filepath = os.path.join(WORK, f'jungle_{name}_{mode}.png')
        bpy.ops.render.render(write_still=True)
    print('rendered', name, flush=True)


def read(name, mode):
    picture = np.asarray(PIL.Image.open(os.path.join(WORK, f'jungle_{name}_{mode}.png'))).astype(np.float32) / 255
    if mode != 'way':
        picture[..., :3] **= 2.2
    return picture


def backdrop(color, alpha):
    """More trees behind the trees, out of focus: 74 metres to the side and 40 up, and it goes on at the other end."""
    wide, high = 1536, 830
    rng = np.random.default_rng(3)
    v = np.linspace(1, 0, high)[:, None, None]
    # Light falls in from above.
    picture = np.broadcast_to(np.array([0.030, 0.045, 0.016]) * (1 - v) + np.array([0.30, 0.37, 0.16]) * v ** 1.6, (high, wide, 3)).copy()
    metre = high / 40
    layers = [('trunks', 0.3, 16), ('branches', 0.5, 20), ('dark', 0.55, 16), ('branches2', 0.6, 10), ('leaves', 0.5, 16), ('trunks', 0.55, 12), ('bananas', 0.5, 10), ('palms', 0.5, 12)]
    layers = [(*layer, (12, 27)) for layer in layers]
    # Nothing but leaves from 24 metres up: the game repeats that part above the picture, and no trunk may hang in the air there.
    layers += [('branches', 0.2, 16, (31, 36)), ('branches2', 0.05, 16, (27, 32)), ('branches', 0.3, 18, (23, 30)), ('branches2', 0.15, 12, (22, 34))]
    for name, light, count, hang in layers:
        _, _, (mw, mh), (x, y, across, down) = CARDS[name]
        for i in range(count):
            size = rng.uniform(1.1, 1.9)
            w, h = int(mw * size * metre), int(mh * size * metre)
            own = np.asarray(PIL.Image.fromarray((np.clip(color[y:y + down, x:x + across] * 1.6, 0, 1) * 255).astype(np.uint8)).resize((w, h), PIL.Image.BOX)) / 255.0 / 1.6
            there = np.asarray(PIL.Image.fromarray((alpha[y:y + down, x:x + across] * 255).astype(np.uint8)).resize((w, h), PIL.Image.BOX)) / 255.0
            if rng.uniform() < 0.5:
                own, there = own[:, ::-1], there[:, ::-1]
            left = int((i + rng.uniform()) * wide / count)
            bottom = int(3 * metre) if 'branches' not in name else int(rng.uniform(*hang) * metre)
            top = high - bottom - h
            rows = np.arange(max(0, top), min(high, high - bottom))
            columns = (left + np.arange(w)) % wide
            a = there[rows - top][..., None] * 0.94
            up = (1 - rows / high)[:, None, None]
            lit = own[rows - top] * (light + up * 1.2) + np.array([0.02, 0.028, 0.010])
            picture[np.ix_(rows, columns)] = picture[np.ix_(rows, columns)] * (1 - a) + lit * a
    soft = np.stack([gaussian_filter(picture[..., k], (2.2, 2.2), mode=('nearest', 'wrap')) for k in range(3)], axis=2)
    PIL.Image.fromarray((np.clip(soft, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)).save(os.path.join(OUT, 'behind.jpg'), quality=84)


def assemble():
    color, more = np.zeros((2048, 4096, 3), np.float32), np.zeros((2048, 4096, 3), np.float32)
    more[..., 1:] = 0.5
    for name, (_, _, _, (x, y, across, down)) in CARDS.items():
        own, shade, way = read(name, 'color'), read(name, 'shade'), read(name, 'way')
        alpha = own[..., 3]
        base = own[..., :3]
        light = shade[..., :3].mean(axis=2)
        # 1 is a leaf that lies open to the sun. Deep between the leaves it is nearly dark.
        light = np.clip(light / np.percentile(light[alpha > 0.5], 90), 0, 1.4)
        made = base * (0.035 + 0.965 * light ** 1.7)[..., None]
        normal = way[..., :3] * 2 - 1
        # From Blender's world to the card: x to the right, y up, z out of it. Leaves have two sides and always show the one towards us.
        nx, ny, nz = normal[..., 0], normal[..., 2], -normal[..., 1]
        flip = np.where(nz < 0, -1, 1)
        nx, ny = nx * flip, ny * flip
        long = np.maximum(np.sqrt(nx ** 2 + ny ** 2 + nz ** 2), 1e-3)
        nx, ny = nx / long, ny / long
        there = alpha > 0.5
        _, (iy, ix) = distance_transform_edt(~there, return_indices=True)
        made, nx, ny = made[iy, ix], nx[iy, ix], ny[iy, ix]
        color[y:y + down, x:x + across] = made
        more[y:y + down, x:x + across] = np.stack([alpha, nx * 0.5 + 0.5, ny * 0.5 + 0.5], axis=2)
    os.makedirs(OUT, exist_ok=True)
    picture = (np.clip(color * 1.6, 0, 1) ** (1 / 2.2) * 255 + 0.5).astype(np.uint8)
    PIL.Image.fromarray(picture).save(os.path.join(OUT, 'jungle.jpg'), quality=82, subsampling=0)
    half = PIL.Image.fromarray((np.clip(more, 0, 1) * 255 + 0.5).astype(np.uint8)).resize((2048, 1024), PIL.Image.BOX)
    half.save(os.path.join(OUT, 'jungle-more.jpg'), quality=86, subsampling=0)
    backdrop(color, more[..., 0])
    print(*(f'{n} {os.path.getsize(os.path.join(OUT, n)) // 1024} KB' for n in ('jungle.jpg', 'jungle-more.jpg', 'behind.jpg')))


if __name__ == '__main__':
    words = sys.argv[1:]
    draft = '--draft' in words
    names = [word for word in words if not word.startswith('--')]
    if '--leaves' in words:
        for name, make in PICTURES.items():
            make(name)
    for name in names:
        render(name, draft)
    if '--pack' in words:
        assemble()
