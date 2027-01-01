"""What gorilla.py and men.py both do with meshes: normals, fewer triangles, finer ones, and looking things up on a surface."""
import bpy
import numpy as np

import blend


def normals_of(points, faces):
    found = np.zeros_like(points)
    for face in triangles(faces):
        a, b, c = points[face[:, 0]], points[face[:, 1]], points[face[:, 2]]
        n = np.cross(b - a, c - a)
        for k in range(3):
            np.add.at(found, face[:, k], n)
    return found / np.maximum(np.linalg.norm(found, axis=1, keepdims=True), 1e-12)


def triangles(faces):
    """One array of triangles, in a list so that it can be looped over."""
    found = []
    for face in faces:
        for i in range(1, len(face) - 1):
            found.append((face[0], face[i], face[i + 1]))
    return [np.array(found, dtype=int)]


def split_corners(faces, face_uvs):
    """Points for every pair of a point and a texture place. Returns (point, uv, faces)."""
    known, where, place, out = {}, [], [], []
    for face, uvs in zip(faces, face_uvs):
        corners = []
        for key in zip(face, uvs):
            if key not in known:
                known[key] = len(where)
                where.append(key[0])
                place.append(key[1])
            corners.append(known[key])
        out.append(corners)
    return np.array(where), np.array(place), out


def read_back(thing):
    """Points, normals and faces of a Blender object after its modifiers."""
    data = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    n = len(data.vertices)
    where, out = np.empty(n * 3, np.float32), np.empty(n * 3, np.float32)
    data.vertices.foreach_get('co', where)
    data.vertices.foreach_get('normal', out)
    return blend.from_blender(where.reshape(-1, 3)), blend.from_blender(out.reshape(-1, 3)), [list(f.vertices) for f in data.polygons]


def finer(points, faces, levels):
    thing = blend.mesh('fine', points, faces)
    change = thing.modifiers.new('fine', 'SUBSURF')
    change.levels = levels
    found = read_back(thing)
    bpy.data.objects.remove(thing)
    return found


def fewer(points, faces, count, uvs=None, face_uvs=None):
    """About `count` triangles of the same shape. With `uvs` the picture on it stays where it is."""
    thing = blend.mesh('fewer', points, faces, uvs, face_uvs)
    now = len(triangles(faces)[0])
    change = thing.modifiers.new('fewer', 'DECIMATE')
    change.ratio = min(1, count / now)
    change.use_collapse_triangulate = True
    data = thing.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh()
    n = len(data.vertices)
    where = np.empty(n * 3, np.float32)
    data.vertices.foreach_get('co', where)
    found = [list(f.vertices) for f in data.polygons]
    where = blend.from_blender(where.reshape(-1, 3))
    if uvs is None:
        bpy.data.objects.remove(thing)
        return where, found
    flat = np.empty(len(data.loops) * 2, np.float32)
    data.uv_layers[0].data.foreach_get('uv', flat)
    flat = flat.reshape(-1, 2)
    places, corner_uvs = np.unique(np.round(flat, 5), axis=0, return_inverse=True)
    corner_uvs = corner_uvs.ravel()
    loops = [list(f.loop_indices) for f in data.polygons]
    found_uvs = [[int(corner_uvs[c]) for c in loop] for loop in loops]
    bpy.data.objects.remove(thing)
    return where, found, places, found_uvs


def nearest(points, among):
    from scipy.spatial import cKDTree
    return cKDTree(among).query(points)[1]


def nearest_on(points, mesh_points, mesh_faces, values):
    """Values of a mesh at the closest place on it, softly between its points."""
    from mathutils.bvhtree import BVHTree
    from mathutils import Vector
    tri = triangles(mesh_faces)[0]
    tree = BVHTree.FromPolygons([Vector(p) for p in mesh_points], [list(map(int, t)) for t in tri])
    out = np.zeros((len(points),) + values.shape[1:])
    for i, p in enumerate(points):
        where, _, index, _ = tree.find_nearest(Vector(p))
        a, b, c = mesh_points[tri[index]]
        q = np.array(where)
        v0, v1, v2 = b - a, c - a, q - a
        d00, d01, d11, d20, d21 = v0 @ v0, v0 @ v1, v1 @ v1, v2 @ v0, v2 @ v1
        den = d00 * d11 - d01 * d01
        if den < 1e-14:
            part = np.array([1.0, 1.0, 1.0])
        else:
            v, w = (d11 * d20 - d01 * d21) / den, (d00 * d21 - d01 * d20) / den
            part = np.clip([1 - v - w, v, w], 0, 1)
        out[i] = (values[tri[index]].T * part).T.sum(axis=0) / part.sum()
    return out
