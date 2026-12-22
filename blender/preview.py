"""blender -b file.blend --python preview.py -- outdir key1 key2 ...  : превью объектов (Cycles, быстро)"""
import bpy, sys, math
from mathutils import Vector
argv = sys.argv[sys.argv.index('--') + 1:]
out, keys = argv[0], argv[1:]
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
try:
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'METAL'; p.get_devices()
    for d in p.devices: d.use = True
    sc.cycles.device = 'GPU'
except Exception as e: print('gpu', e)
sc.cycles.samples = 14; sc.cycles.use_denoising = True
sc.render.resolution_x = sc.render.resolution_y = 520
cam = sc.camera
for key in keys:
    col = bpy.data.collections[key]
    lo, hi = Vector((1e9,) * 3), Vector((-1e9,) * 3)
    for o in col.all_objects:
        if o.type == 'MESH':
            for c in o.bound_box:
                v = o.matrix_world @ Vector(c)
                lo = Vector(map(min, lo, v)); hi = Vector(map(max, hi, v))
    c = (lo + hi) / 2; r = (hi - lo).length / 2
    d = Vector((.55, -1, .42)).normalized()
    cam.data.lens = 60; cam.data.clip_end = 500
    cam.location = c + d * r * 3.1
    cam.rotation_euler = (-d).to_track_quat('-Z', 'Y').to_euler()
    for k in bpy.data.collections: k.hide_render = k.name != key
    sc.render.filepath = f'{out}/{key}.png'
    bpy.ops.render.render(write_still=True)
