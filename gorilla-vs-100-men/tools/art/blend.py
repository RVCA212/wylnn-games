"""Small helpers around Blender's Python module: meshes from arrays, plain materials, light, camera and pictures."""
import math
import os

import bpy
import numpy as np
from mathutils import Matrix, Vector


def clear():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.device = 'CPU'
    scene.cycles.use_denoising = True
    scene.render.threads_mode = 'FIXED'
    scene.render.threads = os.cpu_count()
    scene.view_settings.view_transform = 'Standard'
    return scene


def to_blender(points):
    """From y up (the game, metres) to Blender's z up."""
    points = np.asarray(points, dtype=float)
    return np.stack([points[:, 0], -points[:, 2], points[:, 1]], axis=1)


def from_blender(points):
    points = np.asarray(points, dtype=float)
    return np.stack([points[:, 0], points[:, 2], -points[:, 1]], axis=1)


def mesh(name, points, faces, uvs=None, face_uvs=None, smooth=True):
    """An object out of points (y up) and faces. `uvs` with `face_uvs`, as in an .obj."""
    data = bpy.data.meshes.new(name)
    data.from_pydata(to_blender(points).tolist(), [], [list(map(int, face)) for face in faces])
    if uvs is not None:
        layer = data.uv_layers.new(name='UVMap')
        flat = [corner for face in (face_uvs if face_uvs is not None else faces) for corner in face]
        layer.data.foreach_set('uv', np.asarray(uvs)[flat].astype(np.float32).ravel())
    data.validate()
    if smooth:
        data.shade_smooth()
    thing = bpy.data.objects.new(name, data)
    bpy.context.scene.collection.objects.link(thing)
    return thing


def picture(path, colour=True):
    image = bpy.data.images.load(path, check_existing=True)
    image.colorspace_settings.name = 'sRGB' if colour else 'Non-Color'
    return image


def material(name, colour=(0.8, 0.8, 0.8), image=None, alpha=False, normal=None, rough=0.8, metal=0.0, tint=None):
    made = bpy.data.materials.new(name)
    made.use_nodes = True
    nodes, links = made.node_tree.nodes, made.node_tree.links
    shader = nodes['Principled BSDF']
    shader.inputs['Base Color'].default_value = (*colour, 1)
    shader.inputs['Roughness'].default_value = rough
    shader.inputs['Metallic'].default_value = metal
    if image:
        at = nodes.new('ShaderNodeTexImage')
        at.image = picture(image)
        out = at.outputs['Color']
        if tint is not None:
            mix = nodes.new('ShaderNodeMix')
            mix.data_type, mix.blend_type = 'RGBA', 'MULTIPLY'
            mix.inputs['Factor'].default_value = 1
            links.new(out, mix.inputs[6])
            mix.inputs[7].default_value = (*tint, 1)
            out = mix.outputs[2]
        links.new(out, shader.inputs['Base Color'])
        if alpha:
            links.new(at.outputs['Alpha'], shader.inputs['Alpha'])
    if normal:
        at = nodes.new('ShaderNodeTexImage')
        at.image = picture(normal, colour=False)
        bend = nodes.new('ShaderNodeNormalMap')
        links.new(at.outputs['Color'], bend.inputs['Color'])
        links.new(bend.outputs['Normal'], shader.inputs['Normal'])
    return made


def sun(direction=(0.4, 0.8, 0.45), strength=4.0, colour=(1, 0.95, 0.85), angle=0.02):
    """A sun that stands in `direction` (y up)."""
    light = bpy.data.lights.new('sun', 'SUN')
    light.energy, light.color, light.angle = strength, colour, angle
    thing = bpy.data.objects.new('sun', light)
    way = Vector(to_blender([direction])[0])
    thing.rotation_euler = way.to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(thing)
    return thing


def sky(colour=(0.5, 0.6, 0.7), strength=0.8):
    world = bpy.data.worlds.new('world')
    world.use_nodes = True
    world.node_tree.nodes['Background'].inputs[0].default_value = (*colour, 1)
    world.node_tree.nodes['Background'].inputs[1].default_value = strength
    bpy.context.scene.world = world


def camera(eye, look, fov=40, ortho=None):
    """A camera at `eye` that looks at `look` (y up). `fov` is vertical, in degrees."""
    data = bpy.data.cameras.new('camera')
    data.sensor_fit = 'VERTICAL'
    data.angle = math.radians(fov)
    if ortho:
        data.type, data.ortho_scale = 'ORTHO', ortho
    thing = bpy.data.objects.new('camera', data)
    a, b = Vector(to_blender([eye])[0]), Vector(to_blender([look])[0])
    thing.location = a
    thing.rotation_euler = (a - b).to_track_quat('Z', 'Y').to_euler()
    bpy.context.scene.collection.objects.link(thing)
    bpy.context.scene.camera = thing
    return thing


def render(path, width, height, samples=32, transparent=False):
    scene = bpy.context.scene
    scene.render.resolution_x, scene.render.resolution_y = width, height
    scene.render.resolution_percentage = 100
    scene.cycles.samples = samples
    scene.render.film_transparent = transparent
    kind = 'PNG' if path.endswith('.png') else 'JPEG'
    scene.render.image_settings.file_format = kind
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
