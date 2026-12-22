"""Шаг 1: собирает исходник kotel9_source.blend (высокая детализация)."""
import bpy, sys, os, math, json, importlib
HERE = '/Users/alex/test/game-frost-opus-5.6/blender'
sys.path.insert(0, HERE)
import prims, mats, assets
for m in (prims, mats, assets):
    importlib.reload(m)

for o in list(bpy.data.objects): bpy.data.objects.remove(o)
for c in list(bpy.data.collections): bpy.data.collections.remove(c)
for m in list(bpy.data.meshes): bpy.data.meshes.remove(m)
for m in list(bpy.data.materials): bpy.data.materials.remove(m)

M = mats.make_all()
assets.build(M)

# скелет робота
rb = bpy.data.objects['robot']
arm = bpy.data.armatures.new('robot_rig'); ao = bpy.data.objects.new('robot_rig', arm)
bpy.data.collections['robot'].objects.link(ao); ao.parent = rb; ao.show_in_front = True; arm.display_type = 'STICK'
bpy.context.view_layer.objects.active = ao
bpy.ops.object.mode_set(mode='EDIT')
for n, (h, t, p) in assets.ROBOT_BONES.items():
    b = arm.edit_bones.new(n); b.head = h; b.tail = t
    if p: b.parent = arm.edit_bones[p]
bpy.ops.object.mode_set(mode='OBJECT')

# у рабочего в исходнике показан один комплект снаряжения, остальные варианты скрыты
for o in bpy.data.collections['worker'].objects:
    if o.get('limb') in (21, 22, 32): o.hide_render = True; o.hide_set(True)

# статистика исходника
bpy.context.view_layer.update()
dg = bpy.context.evaluated_depsgraph_get()
stats = {}
for key in assets.ASSETS:
    t = 0
    for o in bpy.data.collections[key].objects:
        if o.type == 'MESH':
            me = o.evaluated_get(dg).data
            t += len(me.loop_triangles) if len(me.loop_triangles) else sum(len(p.vertices) - 2 for p in me.polygons)
    stats[key] = dict(title=assets.ASSETS[key][0], source_tris=t, parts=sum(o.type == 'MESH' for o in bpy.data.collections[key].objects))
json.dump(stats, open(f'{HERE}/stats_source.json', 'w'), ensure_ascii=False, indent=1)

# сцена для просмотра
sc = bpy.context.scene
gp = bpy.data.meshes.new('floor'); gp.from_pydata([(-20, -20, 0), (125, -20, 0), (125, 105, 0), (-20, 105, 0)], [], [(0, 1, 2, 3)])
fl = bpy.data.objects.new('floor', gp); sc.collection.objects.link(fl); gp.materials.append(M['snow'])
gp.attributes.new('gp', 'FLOAT_VECTOR', 'POINT').data.foreach_set('vector', [c for v in gp.vertices for c in v.co])
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.data.angle = .1; sun.rotation_euler = (.9, .15, -.7); sc.collection.objects.link(sun)
w = sc.world or bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True
bg = w.node_tree.nodes.get('Background')
if bg: bg.inputs[0].default_value = (.35, .45, .6, 1); bg.inputs[1].default_value = .7
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
sc.view_settings.view_transform = 'AgX'
bpy.ops.wm.save_as_mainfile(filepath=f'{HERE}/kotel9_source.blend')
result = stats
print(json.dumps(stats, ensure_ascii=False))
