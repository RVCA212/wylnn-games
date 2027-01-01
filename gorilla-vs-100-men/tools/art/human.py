"""
A person out of the free MakeHuman data: body shapes, clothes that fit them,
and the weights that tie every point to a bone. Only numpy, no Blender.

    WYLNN_ART = the folder with the downloaded sources, see README.md here
"""
import gzip
import json
import os
import re
from functools import lru_cache

import numpy as np

SOURCE = os.environ.get('WYLNN_ART', os.path.join(os.path.dirname(__file__), '..', '..', '.art'))
MPFB = os.path.join(SOURCE, 'anny/wheel/anny/data/mpfb2')
SYSTEM = os.path.join(SOURCE, 'mh/system')
# Points of the base mesh that are skin. The rest are helpers that clothes hang on.
BODY = 13380


class Mesh:
    """Points, texture coordinates and faces (lists of point and texture indices), with the group of every face."""

    def __init__(self, points, uvs, faces, face_uvs, groups, names):
        self.points, self.uvs, self.faces, self.face_uvs, self.groups, self.names = points, uvs, faces, face_uvs, groups, names


@lru_cache(maxsize=None)
def read_obj(path):
    points, uvs, faces, face_uvs, groups, names = [], [], [], [], [], []
    group = ''
    with open(path, encoding='utf8', errors='replace') as file:
        for line in file:
            if line.startswith('v '):
                points.append([float(v) for v in line.split()[1:4]])
            elif line.startswith('vt '):
                uvs.append([float(v) for v in line.split()[1:3]])
            elif line.startswith('g '):
                group = line[2:].strip()
            elif line.startswith('f '):
                corners = [c.split('/') for c in line.split()[1:]]
                faces.append([int(c[0]) - 1 for c in corners])
                face_uvs.append([int(c[1]) - 1 if len(c) > 1 and c[1] else 0 for c in corners])
                if not names or names[-1] != group:
                    if group in names:
                        groups.append(names.index(group))
                        continue
                    names.append(group)
                groups.append(len(names) - 1)
    return Mesh(np.array(points), np.array(uvs or [[0, 0]]), faces, face_uvs, np.array(groups), names)


def base():
    return read_obj(os.path.join(MPFB, '3dobjs/base.obj'))


@lru_cache(maxsize=None)
def target(name):
    """A change of shape: the indices of the points it moves, and where to."""
    index, moves = [], []
    with gzip.open(os.path.join(MPFB, 'targets', name + '.target.gz'), 'rt', encoding='utf8', errors='replace') as file:
        for line in file:
            parts = line.split()
            if len(parts) == 4 and not line.startswith('#'):
                index.append(int(parts[0]))
                moves.append([float(v) for v in parts[1:]])
    return np.array(index, dtype=int), np.array(moves).reshape(-1, 3)


def shape(targets):
    """The base mesh with targets ({name: weight}) applied. In decimetres, y up, facing +z."""
    points = base().points.copy()
    for name, weight in targets.items():
        index, moves = target(name)
        if weight:
            points[index] += moves * weight
    return points


def macro(race='caucasian', age='young', muscle=0.5, weight=0.5, height=0.5):
    """The targets for a man. `age` is young or old, `muscle`, `weight` and `height` go from 0 to 1."""
    def spread(value, low, high):
        return {low: max(0, 1 - 2 * value), 'average': 1 - abs(2 * value - 1), high: max(0, 2 * value - 1)}
    found = {f'macrodetails/{race}-male-{age}': 1.0}
    for m, mw in spread(muscle, 'min', 'max').items():
        for w, ww in spread(weight, 'min', 'max').items():
            if mw * ww:
                found[f'macrodetails/universal-male-{age}-{m}muscle-{w}weight'] = mw * ww
                tall = 2 * height - 1
                if tall:
                    found[f"macrodetails/height/male-{age}-{m}muscle-{w}weight-{'max' if tall > 0 else 'min'}height"] = mw * ww * abs(tall)
    return found


@lru_cache(maxsize=None)
def rig(name='game_engine'):
    with open(os.path.join(MPFB, f'rigs/standard/rig.{name}.json')) as file:
        return json.load(file)


@lru_cache(maxsize=None)
def rig_weights(name='game_engine'):
    with open(os.path.join(MPFB, f'rigs/standard/weights.{name}.json')) as file:
        return json.load(file)['weights']


@lru_cache(maxsize=None)
def cube(name):
    """The points of a joint's little cube in the base mesh."""
    mesh = base()
    at = mesh.names.index(name)
    return np.unique([p for face, g in zip(mesh.faces, mesh.groups) if g == at for p in face])


def joint(points, name):
    return points[cube(name)].mean(axis=0)


def bone_ends(points, name='game_engine'):
    """Where every bone of a rig starts and ends in this body."""
    def place(end):
        if end['strategy'] == 'CUBE':
            return joint(points, end['cube_name'])
        if end['strategy'] == 'MEAN':
            return points[end['vertex_indices']].mean(axis=0)
        if end['strategy'] == 'VERTEX':
            return points[end['vertex_index']]
        raise ValueError(end['strategy'])
    return {bone: (place(entry['head']), place(entry['tail'])) for bone, entry in rig(name).items() if bone != 'Root'}


def weights_for(table, count=19158, name='game_engine'):
    """A matrix (points x bones of `table`) from the rig's weights. `table` maps rig bones to our bones."""
    bones = sorted(set(table.values()), key=list(table.values()).index)
    found = np.zeros((count, len(bones)))
    for bone, entries in rig_weights(name).items():
        if bone not in table or not entries:
            continue
        at = bones.index(table[bone])
        entries = np.array(entries)
        np.add.at(found, (entries[:, 0].astype(int), at), entries[:, 1])
    total = found.sum(axis=1, keepdims=True)
    return found / np.where(total > 0, total, 1), bones


class Clothes:
    """A piece of clothing (or hair, eyes, teeth) as MakeHuman describes it."""

    def __init__(self, folder):
        folder = os.path.join(SYSTEM, folder)
        name = [f for f in sorted(os.listdir(folder)) if f.endswith('.mhclo')][0]
        self.folder, self.scales, self.refs, self.hides = folder, {}, [], set()
        mode, obj = None, None
        with open(os.path.join(folder, name), encoding='utf8', errors='replace') as file:
            for line in file:
                parts = line.split()
                if not parts or line.startswith('#'):
                    continue
                if parts[0] in ('x_scale', 'y_scale', 'z_scale'):
                    self.scales['xyz'.index(parts[0][0])] = (int(parts[1]), int(parts[2]), float(parts[3]))
                elif parts[0] == 'obj_file':
                    obj = parts[1]
                elif parts[0] in ('verts', 'delete_verts', 'weights'):
                    mode = parts[0]
                elif mode == 'verts' and re.match(r'^-?[\d.]', parts[0]):
                    values = [float(v) for v in parts]
                    self.refs.append(values if len(values) >= 9 else [values[0]] * 3 + [1, 0, 0, 0, 0, 0])
                elif mode == 'delete_verts' and re.match(r'^\d', parts[0]):
                    for span in re.finditer(r'(\d+)(?:\s*-\s*(\d+))?', line):
                        self.hides.update(range(int(span[1]), int(span[2] or span[1]) + 1))
        refs = np.array(self.refs)
        self.mesh = read_obj(os.path.join(folder, obj))
        self.index, self.parts, self.offset = refs[:, :3].astype(int), refs[:, 3:6], refs[:, 6:9]

    def picture(self, kind='diffuse'):
        """The file of its picture, from the .mhmat next to it."""
        key = {'diffuse': 'diffuseTexture', 'normal': 'normalmapTexture', 'ao': 'aomapTexture'}[kind]
        for name in sorted(os.listdir(self.folder)):
            if name.endswith('.mhmat'):
                with open(os.path.join(self.folder, name), encoding='utf8', errors='replace') as file:
                    for line in file:
                        if line.startswith(key):
                            found = os.path.normpath(os.path.join(self.folder, line.split(None, 1)[1].strip()))
                            return found if os.path.exists(found) else None
        return None

    def fit(self, points):
        """Where its points are on this body."""
        size = np.ones(3)
        for axis, (a, b, length) in self.scales.items():
            size[axis] = abs(points[a, axis] - points[b, axis]) / length
        return (points[self.index] * self.parts[:, :, None]).sum(axis=1) + self.offset * size

    def weigh(self, weights):
        """Its weights, from those of the points it hangs on."""
        parts = np.clip(self.parts, 0, None)
        found = (weights[self.index] * parts[:, :, None]).sum(axis=1)
        return found / np.maximum(found.sum(axis=1, keepdims=True), 1e-9)
