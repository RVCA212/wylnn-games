"""
Builds the men. There are ten kinds: a body, a face, hair or a hat, and clothes. The game draws each kind many times,
and gives every man colors of his own, so the clothes are baked in grey.

    python tools/art/men.py kind 0        one kind, to the work folder (run several at once)
    python tools/art/men.py pack          all kinds together: assets/men.glb, assets/men.jpg, assets/men-bumps.jpg
"""
import os
import sys

import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import human  # noqa: E402
import noise  # noqa: E402
from gorilla_shape import neighbours, relax, smooth_step  # noqa: E402

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'assets')
WORK = os.environ.get('WYLNN_WORK', '/tmp')
TILE, COLUMNS, ROWS = 768, 4, 3
# How many triangles a man has from close by, from a few steps away, and from afar.
LEVELS = (2300, 1050, 420)
SKIN, HAIR, TOP, BOTTOM, FIXED = range(5)

BONES = ['hips', 'spine', 'chest', 'head', 'armL', 'foreL', 'handL', 'armR', 'foreR', 'handR', 'thighL', 'shinL', 'footL', 'thighR', 'shinR', 'footR']
PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14]
TABLE = {'pelvis': 'hips', 'spine_01': 'spine', 'spine_02': 'spine', 'spine_03': 'chest', 'neck_01': 'head', 'head': 'head'}
for side in 'lr':
    S = side.upper()
    TABLE.update({f'clavicle_{side}': 'chest', f'upperarm_{side}': 'arm' + S, f'lowerarm_{side}': 'fore' + S, f'hand_{side}': 'hand' + S,
                  f'thigh_{side}': 'thigh' + S, f'calf_{side}': 'shin' + S, f'foot_{side}': 'foot' + S, f'ball_{side}': 'foot' + S})
    for finger in ('thumb', 'index', 'middle', 'ring', 'pinky'):
        for k in ('01', '02', '03'):
            TABLE[f'{finger}_{k}_{side}'] = 'hand' + S

SHOUT = {'expression/units/caucasian/mouth-open': 1.0, 'expression/units/caucasian/eyebrows-left-down': 1.0, 'expression/units/caucasian/eyebrows-right-down': 1.0,
         'expression/units/caucasian/mouth-retraction': 0.4}
GRIM = {'expression/units/caucasian/eyebrows-left-down': 1.0, 'expression/units/caucasian/eyebrows-right-down': 1.0, 'expression/units/caucasian/mouth-compression': 0.5}

KINDS = [
    dict(name='tee', body=dict(race='caucasian', muscle=0.55, weight=0.5), skin='young_caucasian_male', suit='male_casualsuit04', shoes='shoes05', plain=True, hair='short', face=SHOUT),
    dict(name='sleeves', body=dict(race='african', muscle=0.6, weight=0.45), skin='young_african_male', suit='male_casualsuit02', shoes='shoes06', plain=True, hair='buzz', beard='goatee', face=GRIM),
    dict(name='stripes', body=dict(race='asian', muscle=0.5, weight=0.5), skin='young_asian_male', suit='male_casualsuit03', shoes='shoes03', hair='mop', face=SHOUT),
    dict(name='shirt', body=dict(race='caucasian', age='old', muscle=0.5, weight=0.7), skin='middleage_caucasian_male', suit='male_casualsuit01', shoes='shoes01', hair='bald', beard='full', face=GRIM),
    dict(name='jacket', body=dict(race='african', muscle=0.6, weight=0.6), skin='middleage_african_male', suit='male_casualsuit05', shoes='shoes05', hair='afro', beard='short', face=SHOUT),
    dict(name='shorts', body=dict(race='caucasian', muscle=0.5, weight=0.85), skin='young_caucasian_male2', suit='male_casualsuit06', shoes='shoes05', plain=True, cut='shorts', hair='cap', beard='short', face=SHOUT),
    dict(name='overalls', body=dict(race='caucasian', age='old', muscle=0.55, weight=0.65), skin='old_caucasian_male', suit='male_worksuit01', shoes='shoes02', hair='beanie', beard='full', face=GRIM),
    dict(name='suit', body=dict(race='asian', muscle=0.5, weight=0.55), skin='middleage_asian_male', suit='male_elegantsuit01', shoes='shoes04', hair='short', face=SHOUT),
    dict(name='long', body=dict(race='caucasian', muscle=0.45, weight=0.4), skin='young_caucasian_male', suit='male_casualsuit06', shoes='shoes06', plain=True, hair='long', beard='full', face=GRIM),
    dict(name='bare', body=dict(race='african', muscle=0.95, weight=0.55), skin='young_african_male', suit='male_casualsuit04', shoes='shoes06', cut='bare', hair='buzz', face=SHOUT),
]


def standard():
    """The joints that all men share, in the man's decimetres."""
    return human.bone_ends(human.shape(human.macro('caucasian')))


def turned(axis, angle):
    axis = axis / np.linalg.norm(axis)
    k = np.array([[0, -axis[2], axis[1]], [axis[2], 0, -axis[0]], [-axis[1], axis[0], 0]])
    return np.eye(3) + np.sin(angle) * k + (1 - np.cos(angle)) * k @ k


def half_fist(ends):
    """Closes the hands a little. Returns a turn for every bone of a finger, and where the bone starts then, in the place of `ends`."""
    found = {}
    for side in 'lr':
        across = ends[f'pinky_01_{side}'][0] - ends[f'index_01_{side}'][0]
        along = ends[f'middle_02_{side}'][1] - ends[f'middle_01_{side}'][0]
        palm = np.cross(across, along)
        if palm @ (ends[f'thumb_03_{side}'][1] - ends[f'index_01_{side}'][0]) < 0:
            palm = -palm
        axis = np.cross(along, palm)
        for finger, angles in {'index': (50, 62, 40), 'middle': (58, 66, 42), 'ring': (62, 68, 42), 'pinky': (64, 68, 42), 'thumb': (8, 22, 30)}.items():
            turn, start = np.eye(3), ends[f'{finger}_01_{side}'][0]
            for k, angle in enumerate(angles):
                bone = f'{finger}_0{k + 1}_{side}'
                if k:
                    start = start + turn @ (ends[bone][0] - ends[f'{finger}_0{k}_{side}'][0])
                turn = turned(axis, np.radians(angle)) @ turn
                found[bone] = (turn, start)
    return found


def to_standard(points, moved):
    """Takes a body of any size to the shared joints. `moved` are more points that hang on the body's weights: [(points, weights)]."""
    old, new = human.bone_ends(points), standard()
    table = {bone: bone for bone in old}
    weights, bones = human.weights_for(table)
    fists = half_fist({bone: (new[bone][0], new[bone][0] + (ends[1] - ends[0])) for bone, ends in new.items()})
    found = []
    for some, share in [(points, weights)] + moved(weights):
        out, total = np.zeros_like(some), share.sum(axis=1, keepdims=True)
        for at, bone in enumerate(bones):
            a, b = old[bone]
            na, nb = new[bone]
            size = np.linalg.norm(nb - na) / np.linalg.norm(b - a)
            # Hands and heads keep their own size.
            size = 1 + (size - 1) * (0.5 if bone in ('head', 'neck_01') or '_0' in bone or bone.startswith('hand') else 1)
            turn, start = fists.get(bone, (None, na))
            own = (some - a) * size
            out += share[:, at:at + 1] * ((own if turn is None else own @ turn.T) + start)
        out += (1 - total) * some
        found.append(out)
    return found


def skeleton():
    """The bones of all men in metres, with the ground at 0, and how far the ground is under the middle of the body."""
    ends = standard()
    floor = 0.818
    starts = {}
    for bone, ours in TABLE.items():
        starts.setdefault(ours, ends[bone][0])
    tips = {'hips': ends['spine_01'][0], 'spine': ends['spine_03'][0], 'chest': ends['neck_01'][0], 'head': ends['head'][1] + np.array([0, 0.6, 0])}
    for s in 'lr':
        side = s.upper()
        tips.update({'arm' + side: ends['lowerarm_' + s][0], 'fore' + side: ends['hand_' + s][0], 'hand' + side: ends['middle_02_' + s][1],
                     'thigh' + side: ends['calf_' + s][0], 'shin' + side: ends['foot_' + s][0], 'foot' + side: ends['ball_' + s][1]})
    place = lambda p: np.round(p * 0.1 + [0, floor, 0], 4).tolist()
    return [{'name': name, 'parent': PARENT[i], 'from': place(starts[name]), 'to': place(tips[name])} for i, name in enumerate(BONES)], floor


def scalp_line(points):
    """How far over the edge of the hair a place on the head is, in decimetres."""
    edge = np.interp(points[:, 2], [-0.6, -0.25, 0.1, 0.45, 0.72, 0.95, 1.2, 1.5, 1.9], [8.10, 8.15, 8.62, 9.00, 8.72, 9.05, 9.40, 9.52, 9.6])
    return points[:, 1] - edge


# ---- One kind

def build(number):
    import blend
    import bpy
    import mesh_tools as tools
    import PIL.Image

    kind = KINDS[number]
    blend.clear()
    bpy.context.scene.render.threads = 1
    bpy.context.scene.cycles.use_denoising = False
    shape = human.macro(**kind['body'])
    shape.update(kind.get('face', {}))
    body = human.shape(shape)
    base = human.base()
    # The head, before the body is moved to the shared joints: where the painter knows his way around.
    suit = human.Clothes('clothes/' + kind['suit'])
    shoes = human.Clothes('clothes/' + kind['shoes'])
    eyes = human.Clothes('eyes/low-poly')
    fitted = [suit.fit(body), shoes.fit(body), eyes.fit(body)]
    weights16, _ = human.weights_for(TABLE)
    at_bones = [list(dict.fromkeys(TABLE.values())).index(name) for name in BONES]
    weights16 = weights16[:, at_bones]
    raw = body
    body, *fitted = to_standard(body, lambda weights: [(points, piece.weigh(weights)) for points, piece in zip(fitted, (suit, shoes, eyes))])
    # The head of everybody stands where the average head does; the painter's map is that of this body.
    hides = set(suit.hides) | set(shoes.hides)
    cut = kind.get('cut')
    if cut == 'shorts':
        hides = {v for v in suit.hides if raw[v, 1] > -2.0} | set(shoes.hides)
    if cut == 'bare':
        hides = {v for v in suit.hides if -1.9 < raw[v, 1] < 1.5} | set(shoes.hides)

    pieces = []

    def piece(name, points, faces, uvs, face_uvs, part, weights, picture=None, bump=None, shade=None, budget=100):
        used = np.unique([v for face in faces for v in face])
        to = np.full(len(points), -1)
        to[used] = np.arange(len(used))
        pieces.append(dict(name=name, points=points[used] * 0.1, faces=[[int(to[v]) for v in face] for face in faces], uvs=uvs, face_uvs=face_uvs, part=part,
                           weights=weights[used], picture=picture, bump=bump, shade=shade, budget=budget))

    # Skin. The inside of the mouth is only there when it is open.
    mouth = [all(base.uvs[c, 1] < 0.15 for c in uvs) and max(face) < human.BODY and weights16[face[0], 3] > 0.5 for face, uvs in zip(base.faces, base.face_uvs)]
    shouting = kind.get('face') is SHOUT
    skin = [i for i, face in enumerate(base.faces) if max(face) < human.BODY and not any(v in hides for v in face) and (shouting or not mouth[i])]
    head = [i for i in skin if weights16[base.faces[i], 3].mean() > 0.5]
    rest = [i for i in skin if weights16[base.faces[i], 3].mean() <= 0.5]
    folder = os.path.join(human.SYSTEM, 'skins', kind['skin'])
    picture = os.path.join(folder, [f for f in sorted(os.listdir(folder)) if f.endswith('.png')][0])
    piece('head', body, [base.faces[i] for i in head], base.uvs, [base.face_uvs[i] for i in head], SKIN, weights16, picture, budget=560)
    piece('limbs', body, [base.faces[i] for i in rest], base.uvs, [base.face_uvs[i] for i in rest], SKIN, weights16, picture, budget={'bare': 900, 'shorts': 620}.get(cut, 330))
    piece('eyes', fitted[2], eyes.mesh.faces, eyes.mesh.uvs, eyes.mesh.face_uvs, FIXED, eyes.weigh(weights16), os.path.join(human.SYSTEM, 'eyes/materials/brown_eye.png'), budget=44)

    # Clothes, taken apart into shirt, trousers and the rest.
    where = suit.fit(raw)
    group = np.arange(len(where))

    def root(i):
        while group[i] != i:
            group[i] = group[group[i]]
            i = group[i]
        return i
    for face in suit.mesh.faces:
        for other in face[1:]:
            group[root(face[0])] = root(other)
    roots = np.array([root(i) for i in range(len(where))])
    tops, bottoms, others = [], [], []
    for i, face in enumerate(suit.mesh.faces):
        own = where[roots == roots[face[0]]]
        high, low, middle = own[:, 1].max(), own[:, 1].min(), where[face, 1].mean()
        scale = np.ptp(raw[:human.BODY, 1]) / 17.48
        if kind['suit'] == 'male_casualsuit01':
            (tops if middle > 1.45 * scale else bottoms).append(i)
        elif kind['suit'] == 'male_elegantsuit01':
            others.append(i)
        elif kind['suit'] == 'male_worksuit01':
            (bottoms if low < -4 else tops if high > 5 else others).append(i)
        elif kind['suit'] == 'male_casualsuit05':
            (bottoms if low < -4 else others if np.ptp(own[:, 0]) < 3.5 and low < 2 else tops).append(i)
        else:
            (bottoms if low < -4 else tops).append(i)
    if cut:
        bottoms = [i for i in bottoms if where[suit.mesh.faces[i], 1].mean() > -2.6]
    if cut == 'bare':
        tops = []
    for name, chosen, part, budget in (('top', tops, TOP, 560), ('bottom', bottoms, BOTTOM, 420), ('other', others, FIXED, 900 if kind['suit'] == 'male_elegantsuit01' else 120)):
        if chosen:
            piece(name, fitted[0], [suit.mesh.faces[i] for i in chosen], suit.mesh.uvs, [suit.mesh.face_uvs[i] for i in chosen], part, suit.weigh(weights16), suit.picture(), suit.picture('normal'), suit.picture('ao'), budget=budget)
    piece('shoes', fitted[1], shoes.mesh.faces, shoes.mesh.uvs, shoes.mesh.face_uvs, FIXED, shoes.weigh(weights16), shoes.picture(), shoes.picture('normal'), budget=190)

    # Hair and hats grow out of the head.
    style = kind['hair']
    line = scalp_line(raw * 1.0)
    crown = raw.copy()
    head_faces = [base.faces[i] for i in range(len(base.faces)) if max(base.faces[i]) < human.BODY and all(weights16[v, 3] > 0.5 for v in base.faces[i])]
    out = tools.normals_of(body, head_faces)
    top_y = raw[:human.BODY, 1].max()
    lift = (raw[:, 1] - top_y)
    # Places relative to the average head, so that every head fits.
    q = raw + np.array([0, 9.30 - top_y, 0])
    line = scalp_line(q + np.array([0, 0.71, 0]))

    def shell(name, chosen, thick, part, budget, smooth=6, weights=None):
        faces = [face for face in head_faces if all(chosen[v] for v in face)]
        points = body + out * thick[:, None]
        join = neighbours(faces, len(points))
        points = relax(points, join, chosen.astype(float) * 0.9, smooth)
        piece(name, points, faces, base.uvs, [[0] * len(face) for face in faces], part, weights if weights is not None else weights16, budget=budget)
        return points, faces

    wave = noise.cloudy(raw, 0.5, 3, number)
    fine = noise.cloudy(raw, 0.16, 2, number + 40)
    if style in ('short', 'mop', 'afro', 'long'):
        deep = {'short': 0.15, 'mop': 0.30, 'afro': 0.66, 'long': 0.20}[style]
        rise = smooth_step(-0.05, 0.45, line)
        over = smooth_step(8.3, 9.1, q[:, 1])
        thick = (0.03 + deep * rise * (0.45 + 0.55 * over)) * (0.75 + 0.5 * wave) + 0.05 * (fine - 0.5) * rise
        if style == 'mop':
            thick *= 1 + 0.5 * smooth_step(0.9, 1.5, raw[:, 2])
        chosen = line > (-0.12 if style != 'mop' else -0.22)
        points, faces = shell('hair', chosen, thick, HAIR, 330, 3)
        if style == 'long':
            locks = human.Clothes('hair/long01')
            hung = locks.fit(raw) + (body - raw)[cube_near(raw)].mean(axis=0)
            keep = [i for i, face in enumerate(locks.mesh.faces) if hung[face, 1].mean() < 8.9]
            share = np.zeros((len(hung), 16))
            share[:, 3] = smooth_step(6.3, 7.4, hung[:, 1])
            share[:, 2] = 1 - share[:, 3]
            piece('locks', hung, [locks.mesh.faces[i] for i in keep], locks.mesh.uvs, [locks.mesh.face_uvs[i] for i in keep], HAIR, share, budget=300)
    if style in ('cap', 'beanie'):
        tilt = q[:, 1] - 0.16 * (raw[:, 2] - 0.5)
        edge = 8.72 if style == 'cap' else 8.56
        chosen = tilt > edge - 0.06
        thick = 0.10 + 0.05 * smooth_step(edge, edge + 0.5, tilt) + (0.07 * (tilt < edge + 0.22) if style == 'beanie' else 0)
        points, faces = shell('hat', chosen, thick, TOP if style == 'cap' else BOTTOM, 260, 8)
        chosen = (line > -0.1) & (tilt < edge + 0.15)
        shell('hair', chosen, 0.04 + 0.05 * smooth_step(0, 0.3, line), HAIR, 110, 2)
        if style == 'cap':
            # The peak: a bent half moon at the front edge of the cap.
            front = [v for v in range(human.BODY) if chosen_edge(tilt[v], edge) and raw[v, 2] > 0.95 and weights16[v, 3] > 0.5]
            z0 = points[front, 2].max() - 0.12
            y0 = points[front, 1].mean() + 0.02
            grid, flat = [], []
            for layer in (0.0, -0.035):
                for r in range(4):
                    for c in range(11):
                        a = np.pi * (c / 10)
                        x = -np.cos(a) * 0.62
                        reach = np.sin(a) ** 0.7 * 0.78 * r / 3
                        grid.append([x, y0 - 0.16 * (x / 0.62) ** 2 - 0.10 * (r / 3) ** 1.5 + layer, z0 - 0.42 * (x / 0.62) ** 2 + reach])
            for layer in (0, 1):
                for r in range(3):
                    for c in range(10):
                        a = layer * 44 + r * 11 + c
                        quad = [a, a + 11, a + 12, a + 1]
                        flat.append(quad if layer == 0 else quad[::-1])
            share = np.zeros((88, 16))
            share[:, 3] = 1
            piece('peak', np.array(grid), flat, np.zeros((1, 2)), [[0] * 4 for _ in flat], TOP, share, budget=70)
    beard = kind.get('beard')
    if beard in ('full', 'goatee'):
        chin = beard_mask(q, beard) * 1.0
        chosen = chin > 0.25
        shell('beard', chosen, 0.02 + (0.20 if beard == 'full' else 0.12) * chin * (0.7 + 0.6 * wave), HAIR, 170, 2)

    # ---- One object with a new place in the picture for everything.
    all_points, all_faces, src, parts_of, count = [], [], [], [], 0
    face_piece = []
    for k, one in enumerate(pieces):
        all_points.append(one['points'])
        for face, uvs in zip(one['faces'], one['face_uvs']):
            all_faces.append([v + count for v in face])
            src.append([one['uvs'][c] for c in uvs])
            face_piece.append(k)
        count += len(one['points'])
    thing = blend.mesh('man', np.vstack(all_points), all_faces)
    data = thing.data
    source = data.uv_layers.new(name='src')
    source.data.foreach_set('uv', np.array([uv for face in src for uv in face], dtype=np.float32).ravel())
    fresh = data.uv_layers.new(name='atlas')
    fresh.data.foreach_set('uv', np.array([uv for face in src for uv in face], dtype=np.float32).ravel())
    data.uv_layers.active = fresh
    target = bpy.data.images.new('target', TILE, TILE, alpha=True, float_buffer=True)
    for k, one in enumerate(pieces):
        made = bpy.data.materials.new(one['name'])
        made.use_nodes = True
        nodes, links = made.node_tree.nodes, made.node_tree.links
        shader = nodes['Principled BSDF']
        place = nodes.new('ShaderNodeUVMap')
        place.uv_map = 'src'
        if one['picture']:
            at = nodes.new('ShaderNodeTexImage')
            at.image = blend.picture(one['picture'])
            links.new(place.outputs[0], at.inputs[0])
            links.new(at.outputs[0], shader.inputs['Base Color'])
        if one['bump']:
            at = nodes.new('ShaderNodeTexImage')
            at.image = blend.picture(one['bump'], colour=False)
            bend = nodes.new('ShaderNodeNormalMap')
            bend.uv_map = 'src'
            links.new(place.outputs[0], at.inputs[0])
            links.new(at.outputs[0], bend.inputs['Color'])
            links.new(bend.outputs[0], shader.inputs['Normal'])
        glow = nodes.new('ShaderNodeEmission')
        glow.name = 'glow'
        glow.inputs[0].default_value = ((k + 1) / 20, one['part'] / 10, 0, 1)
        goal = nodes.new('ShaderNodeTexImage')
        goal.name = 'goal'
        goal.image = target
        nodes.active = goal
        data.materials.append(made)
    data.polygons.foreach_set('material_index', np.array(face_piece, dtype=np.int32))

    # Pieces without a picture of their own get unrolled, the others keep their cuts.
    bpy.context.view_layer.objects.active = thing
    thing.select_set(True)
    bare_pieces = {k for k, one in enumerate(pieces) if one['name'] in ('hair', 'hat', 'beard', 'peak')}
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='DESELECT')
    bpy.ops.object.mode_set(mode='OBJECT')
    data.polygons.foreach_set('select', np.array([k in bare_pieces for k in face_piece]))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.uv.smart_project(angle_limit=1.15, island_margin=0.002)
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.average_islands_scale()
    bpy.ops.object.mode_set(mode='OBJECT')
    flat = np.empty(len(data.loops) * 2, np.float32)
    layer = data.uv_layers['atlas']
    layer.data.foreach_get('uv', flat)
    flat = flat.reshape(-1, 2)
    more = {'head': 2.0, 'eyes': 1.6, 'hair': 1.0, 'hat': 1.0, 'beard': 1.2, 'peak': 0.9, 'shoes': 0.8, 'locks': 0.5, 'bottom': 0.85}
    for polygon, k in zip(data.polygons, face_piece):
        flat[list(polygon.loop_indices)] *= more.get(pieces[k]['name'], 1.0)
    layer = data.uv_layers['atlas']
    layer.data.foreach_set('uv', flat.ravel())
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.006, shape_method='AABB')
    bpy.ops.object.mode_set(mode='OBJECT')
    data.uv_layers['atlas'].data.foreach_get('uv', flat_out := np.empty(len(data.loops) * 2, np.float32))
    flat = flat_out.reshape(-1, 2)

    def bake(what, samples, **more_):
        scene = bpy.context.scene
        scene.cycles.samples = samples
        target.colorspace_settings.name = 'Non-Color'
        bpy.ops.object.bake(type=what, margin=5, use_clear=True, **more_)
        return np.array(target.pixels[:], dtype=np.float32).reshape(TILE, TILE, 4)[..., :3].astype(float)

    data.uv_layers['atlas'].active_render = True
    colour = bake('DIFFUSE', 1, pass_filter={'COLOR'})
    bumps = bake('NORMAL', 1)
    shade = bake('AO', 24).mean(axis=2)
    for made in data.materials:
        nodes, links = made.node_tree.nodes, made.node_tree.links
        links.new(nodes['glow'].outputs[0], nodes['Material Output'].inputs['Surface'])
    marks = bake('EMIT', 1)
    spot = data.attributes.new('spot', 'FLOAT_VECTOR', 'POINT')
    spot.data.foreach_set('vector', np.vstack(all_points).astype(np.float32).ravel())
    for made in data.materials:
        nodes, links = made.node_tree.nodes, made.node_tree.links
        read = nodes.new('ShaderNodeAttribute')
        read.attribute_name = 'spot'
        move = nodes.new('ShaderNodeVectorMath')
        move.inputs[1].default_value = (2, 2, 2)
        links.new(read.outputs['Vector'], move.inputs[0])
        links.new(move.outputs[0], nodes['glow'].inputs[0])
    places = (bake('EMIT', 1) - 2) * 10
    owner = np.round(marks[..., 0] * 20).astype(int) - 1

    # ---- The painter: everything in grey that gets its color in the game.
    done = np.zeros((TILE, TILE, 3))
    cloth_shade = np.ones((TILE, TILE))
    flat_places = places.reshape(-1, 3)
    drop = np.median((body - raw)[weights16[:, 3] > 0.9], axis=0)
    hp = flat_places - drop + np.array([0, 9.30 - top_y, 0])
    grain = noise.cloudy(flat_places, 0.25, 3, 11).reshape(TILE, TILE)
    thread = noise.value(flat_places, 0.03, 12).reshape(TILE, TILE)
    for k, one in enumerate(pieces):
        mask = owner == k
        if not mask.any():
            continue
        own = colour[mask]
        light = own @ np.array([0.3, 0.55, 0.15])
        if one['part'] in (TOP, BOTTOM) and (one['picture'] is None or (kind.get('plain') and one['name'] == 'top') or one['name'] in ('hat', 'peak')):
            done[mask] = (0.56 * (0.90 + 0.14 * grain[mask] + 0.08 * thread[mask]))[:, None]
            if one['name'] == 'hat' and style == 'beanie':
                ribs = np.sin(np.arctan2(flat_places[mask.ravel(), 0], flat_places[mask.ravel(), 2] - 0.5) * 60)
                done[mask] *= (0.90 + 0.10 * ribs)[:, None]
        elif one['part'] in (TOP, BOTTOM):
            value = light / max(np.median(light), 1e-3)
            done[mask] = np.clip(0.50 * value ** (0.5 if one['name'] == 'bottom' else 0.9), 0.24, 1)[:, None]
        elif one['part'] == HAIR:
            at = flat_places[mask.ravel()]
            comb = noise.value(at * np.array([1, 0.22, 0.45]), 0.035, 5) * 0.6 + noise.value(at * np.array([1, 0.3, 0.3]), 0.10, 6) * 0.4
            done[mask] = (0.18 + 0.75 * comb)[:, None]
        else:
            done[mask] = own
        if one['name'] == 'head':
            at = hp[mask.ravel()]
            done[mask] = paint_face(done[mask], at, kind, noise, number)
    # Seams that only few triangles uncover are in the dark here. They must not show as holes.
    cloth = np.isin(owner, [k for k, one in enumerate(pieces) if one['part'] in (TOP, BOTTOM)])
    light = np.where(cloth, 0.52 + 0.48 * shade, 0.34 + 0.66 * shade)
    done *= light[..., None]

    def screen(c):
        c = np.clip(c, 0, 1)
        return np.where(c <= 0.0031308, c * 12.92, 1.055 * c ** (1 / 2.4) - 0.055)

    bumps[..., 1] = 1 - bumps[..., 1]
    PIL.Image.fromarray((screen(done) * 255 + 0.5).astype(np.uint8)[::-1]).save(os.path.join(WORK, f'man{number}.png'))
    PIL.Image.fromarray((np.clip(bumps, 0, 1) * 255 + 0.5).astype(np.uint8)[::-1]).save(os.path.join(WORK, f'man{number}-bumps.png'))

    # ---- Fewer and fewer triangles.
    loops, at = [], 0
    for face in all_faces:
        loops.append(list(range(at, at + len(face))))
        at += len(face)
    saved = {}
    total = sum(one['budget'] for one in pieces)
    for level, wanted in enumerate(LEVELS):
        out_points, out_normals, out_uvs, out_weights, out_parts, out_faces, count = [], [], [], [], [], [], 0
        start = face_at = 0
        for k, one in enumerate(pieces):
            n = len(one['faces'])
            corner_uv = [loops[face_at + i] for i in range(n)]
            face_at += n
            if level == 2 and one['name'] == 'eyes':
                continue
            budget = max(8, round(one['budget'] / total * wanted))
            few_points, few_faces, few_uvs, few_face_uvs = tools.fewer(one['points'], one['faces'], budget, flat, corner_uv)
            smooth = tools.normals_of(one['points'], one['faces'])
            near = tools.nearest(few_points, one['points'])
            few_normals = smooth[near]
            pick, place, corners = tools.split_corners(few_faces, few_face_uvs)
            out_points.append(few_points[pick])
            out_normals.append(few_normals[pick])
            out_uvs.append(few_uvs[place])
            out_weights.append(one['weights'][near][pick])
            out_parts.append(np.full(len(pick), one['part']))
            tri = tools.triangles(corners)[0]
            out_faces.append(tri + count)
            count += len(pick)
        for name, value in (('points', np.vstack(out_points)), ('normals', np.vstack(out_normals)), ('uvs', np.vstack(out_uvs)), ('weights', np.vstack(out_weights)), ('parts', np.concatenate(out_parts)), ('faces', np.vstack(out_faces))):
            saved[f'{name}{level}'] = value
        print(kind['name'], 'level', level, count, 'points', len(saved[f'faces{level}']), 'triangles')
    np.savez_compressed(os.path.join(WORK, f'man{number}.npz'), **saved)


def chosen_edge(value, edge):
    return abs(value - edge) < 0.14


def cube_near(points):
    return np.where((points[:, 1] > 8.5) & (np.arange(len(points)) < human.BODY))[0][:200]


def beard_mask(q, kind):
    """Where a beard grows, from 0 to 1, on a head whose top is at 9.30 (the eyes are then near 8.15)."""
    x, y, z = np.abs(q[:, 0]), q[:, 1] + 0.71, q[:, 2]
    jaw = smooth_step(8.28, 8.05, y) * smooth_step(7.15, 7.45, y) * smooth_step(0.45, 0.75, z)
    cheek = smooth_step(0.0, 0.22, 8.72 - y - 1.15 * np.clip(0.62 - x, 0, 1) + 0.25 * np.clip(0.9 - z, 0, 1)) * smooth_step(7.15, 7.45, y) * smooth_step(0.50, 0.72, z)
    lips = np.exp(-(((y - 8.10) / 0.085) ** 2 + (x / 0.26) ** 2)) * (z > 1.3)
    moustache = np.exp(-(((y - 8.245) / 0.05) ** 2)) * smooth_step(0.34, 0.26, x) * (z > 1.3)
    if kind == 'goatee':
        found = np.maximum(jaw * smooth_step(0.36, 0.22, x) * smooth_step(1.0, 1.2, z), moustache)
    else:
        found = np.maximum(np.maximum(jaw, cheek), moustache)
    return np.clip(found * (1 - 1.2 * lips), 0, 1)


def paint_face(colour, q, kind, noise_, number):
    """Brows, stubble, short hair and a mouth on the bare skin."""
    y = q[:, 1] + 0.71
    x, z = np.abs(q[:, 0]), q[:, 2]
    dark = np.array([0.020, 0.014, 0.011])
    speck = noise_.value(q, 0.022, number) * 0.6 + noise_.value(q, 0.05, number + 7) * 0.4
    # Brows
    line = np.stack([np.interp(x, [0.10, 0.34, 0.56], [9.00, 9.09, 8.99])], axis=1)[:, 0]
    thick = np.interp(x, [0.08, 0.2, 0.45, 0.58], [0.030, 0.050, 0.040, 0.012])
    brow = np.exp(-((y - line) / thick) ** 2) * ((x > 0.07) & (x < 0.60) & (z > 0.95))
    colour = colour * (1 - 0.82 * brow[:, None]) + dark * 0.82 * brow[:, None]
    over = scalp_line(q + np.array([0, 0.71, 0]))
    style = kind['hair']
    if style in ('buzz', 'short', 'mop', 'afro', 'long', 'cap', 'beanie'):
        cover = smooth_step(-0.06, 0.10, over + 0.10 * (speck - 0.5))
        strong = 0.93
        colour = colour * (1 - strong * cover[:, None]) + dark * (0.6 + 0.9 * speck[:, None]) * strong * cover[:, None]
    elif style == 'bald':
        cover = smooth_step(-0.02, 0.10, over) * smooth_step(9.35, 9.1, y + 0.3 * np.clip(z, 0, 2))
        colour = colour * (1 - 0.6 * cover[:, None]) + dark * 2 * 0.6 * cover[:, None]
    beard = kind.get('beard')
    if beard:
        mask = beard_mask(q, beard)
        strong = 0.90 if beard == 'full' else 0.72
        colour = colour * (1 - strong * mask[:, None]) + dark * (0.6 + 1.0 * speck[:, None]) * strong * mask[:, None]
    else:
        mask = beard_mask(q, 'full')
        colour = colour * (1 - 0.16 * mask[:, None])
    return colour


def four(weights):
    order = np.argsort(-weights, axis=1)[:, :4]
    some = np.take_along_axis(weights, order, axis=1)
    some = some / np.maximum(some.sum(axis=1, keepdims=True), 1e-9)
    whole = np.floor(some * 255).astype(int)
    whole[:, 0] += 255 - whole.sum(axis=1)
    return order.astype(np.uint8), whole.astype(np.uint8)


def pack_all():
    import PIL.Image
    from pack import pack
    bones, floor = skeleton()
    lists, kinds = {}, []
    sheet = PIL.Image.new('RGB', (COLUMNS * TILE, ROWS * TILE), (90, 80, 70))
    bumps = PIL.Image.new('RGB', (COLUMNS * TILE, ROWS * TILE), (128, 128, 255))
    for k, kind in enumerate(KINDS):
        data = np.load(os.path.join(WORK, f'man{k}.npz'))
        cx, cy = k % COLUMNS, k // COLUMNS
        sheet.paste(PIL.Image.open(os.path.join(WORK, f'man{k}.png')), (cx * TILE, cy * TILE))
        bumps.paste(PIL.Image.open(os.path.join(WORK, f'man{k}-bumps.png')), (cx * TILE, cy * TILE))
        kinds.append({'name': kind['name']})
        for level in range(len(LEVELS)):
            points = data[f'points{level}'] + np.array([0, floor, 0])
            order, whole = four(data[f'weights{level}'])
            uv = (data[f'uvs{level}'] * [1, -1] + [0, 1] + [cx, cy]) / [COLUMNS, ROWS]
            name = f'{k}.{level}'
            lists[name + '.at'] = np.hstack([np.round(points / 2.2 * 32767), data[f'parts{level}'][:, None]]).clip(-32767, 32767).astype(np.int16)
            lists[name + '.normal'] = np.hstack([np.round(data[f'normals{level}'] * 127), np.zeros((len(points), 1))]).clip(-127, 127).astype(np.int8)
            lists[name + '.uv'] = np.round(uv * 65535).clip(0, 65535).astype(np.uint16)
            lists[name + '.bones'], lists[name + '.weights'] = order, whole
            lists[name + '.faces'] = data[f'faces{level}'].astype(np.uint16).ravel()
    notes = {'size': 2.2, 'kinds': kinds, 'bones': bones}
    size = pack(os.path.join(OUT, 'men.glb'), lists, notes)
    sheet.save(os.path.join(OUT, 'men.jpg'), quality=84, subsampling=0)
    bumps.resize((COLUMNS * TILE // 2, ROWS * TILE // 2), PIL.Image.LANCZOS).save(os.path.join(OUT, 'men-bumps.jpg'), quality=86, subsampling=0)
    for name in ('men.glb', 'men.jpg', 'men-bumps.jpg'):
        print(name, os.path.getsize(os.path.join(OUT, name)) // 1024, 'KB')


if __name__ == '__main__':
    if sys.argv[1] == 'kind':
        build(int(sys.argv[2]))
    else:
        pack_all()
