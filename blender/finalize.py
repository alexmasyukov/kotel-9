"""Шаг 4: stage_*.blend + textures/ -> kotel9_web.blend и web/public/models/*.glb"""
import bpy, os, json
HERE = '/Users/alex/test/game-frost-opus-5.6/blender'; OUT = HERE + '/../web/public/models'
os.makedirs(OUT, exist_ok=True)
import glob, re
stats = {}
order = list(json.load(open(f'{HERE}/stats_source.json')))
for f in sorted(glob.glob(f'{HERE}/stage_[0-9].json')):   # сводим части в один файл
    part = json.load(open(f)); stats.update(part)
    with bpy.data.libraries.load(f.replace('.json', '.blend')) as (src, dst): dst.collections = [k for k in part]
    for c in dst.collections: bpy.context.scene.collection.children.link(c)
stats = {k: stats[k] for k in order}
for m in list(bpy.data.materials):
    b = re.sub(r'\.\d{3}$', '', m.name)
    if b != m.name and b in bpy.data.materials: m.user_remap(bpy.data.materials[b])
json.dump(stats, open(f'{HERE}/stats_web.json', 'w'), ensure_ascii=False, indent=1)
sc = bpy.context.scene
sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN')); sun.data.energy = 3; sun.rotation_euler = (.9, .15, -.7); sc.collection.objects.link(sun)
cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam')); sc.collection.objects.link(cam); sc.camera = cam
occ = bpy.data.node_groups.new('glTF Material Output', 'ShaderNodeTree'); occ.interface.new_socket('Occlusion', in_out='INPUT', socket_type='NodeSocketFloat')
def atlas(key):
    m = bpy.data.materials.new(f'{key}_atlas'); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear()
    bs = nt.nodes.new('ShaderNodeBsdfPrincipled'); out = nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(bs.outputs[0], out.inputs[0])
    def tex(mode, y):
        n = nt.nodes.new('ShaderNodeTexImage'); n.location = (-700, y); im = bpy.data.images.load(f'{HERE}/textures/{key}_{mode}.webp'); im.name = f'{key}_{mode}'
        im.colorspace_settings.name = 'sRGB' if mode == 'color' else 'Non-Color'
        n.image = im; return n
    nt.links.new(tex('color', 300).outputs[0], bs.inputs['Base Color'])
    s = nt.nodes.new('ShaderNodeSeparateColor'); s.location = (-350, 0); nt.links.new(tex('orm', 0).outputs[0], s.inputs[0]); nt.links.new(s.outputs[1], bs.inputs['Roughness']); nt.links.new(s.outputs[2], bs.inputs['Metallic'])
    g = nt.nodes.new('ShaderNodeGroup'); g.node_tree = occ; nt.links.new(s.outputs[0], g.inputs[0])
    n = nt.nodes.new('ShaderNodeNormalMap'); n.location = (-350, -300); nt.links.new(tex('normal', -300).outputs[0], n.inputs[1]); nt.links.new(n.outputs[0], bs.inputs['Normal'])
    m.use_backface_culling = False
    return m
for key in stats:
    A = atlas(key)
    for o in [o for o in bpy.data.collections[key].objects if o.type == 'MESH']:
        me = o.data; old = list(me.materials); new = [A]; mp = []
        for m in old:
            if 'glow' in m.name or 'glass' in m.name: new.append(m); mp.append(len(new) - 1)
            else: mp.append(0)
        idx = [mp[f.material_index] for f in me.polygons]
        me.materials.clear(); used = sorted(set(idx)); [me.materials.append(new[i]) for i in used]
        me.polygons.foreach_set('material_index', [used.index(i) for i in idx]); me.update()
        for a in ('gp', 'rnd', 'grp'):
            if a in me.attributes: me.attributes.remove(me.attributes[a])
for m in list(bpy.data.materials):
    if m.users == 0: bpy.data.materials.remove(m)
bpy.ops.file.pack_all()
bpy.ops.wm.save_as_mainfile(filepath=f'{HERE}/kotel9_web.blend')
for key in stats:
    r = bpy.data.objects[key]; loc = r.location.copy(); r.location = (0, 0, 0)
    bpy.ops.object.select_all(action='DESELECT')
    for o in bpy.data.collections[key].objects: o.hide_set(False); o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/{key}.glb', export_format='GLB', use_selection=True, export_image_format='NONE', export_animations=False, export_yup=True, export_attributes=False, export_skins=True, export_def_bones=False, export_extras=False)
    r.location = loc
    stats[key]['kb'] = round(os.path.getsize(f'{OUT}/{key}.glb') / 1024)
json.dump(stats, open(f'{HERE}/stage_stats.json', 'w'), ensure_ascii=False)   # размеры допишет pack.mjs
