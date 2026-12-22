"""Шаг 3: blender -b stage_N.blend --python bake.py -- key1 key2 ... : печёт color / normal / ORM в textures/"""
import bpy, sys, numpy as np, time
HERE = '/Users/alex/test/game-frost-opus-5.6/blender'
keys = sys.argv[sys.argv.index('--') + 1:]
sc = bpy.context.scene
sc.render.engine = 'CYCLES'
p = bpy.context.preferences.addons['cycles'].preferences
p.compute_device_type = 'METAL'; p.get_devices()
for d in p.devices: d.use = d.type == 'METAL'
sc.cycles.device = 'GPU'; sc.cycles.use_denoising = False
sc.render.bake.margin = 6; sc.render.bake.use_clear = True
for m in bpy.data.materials:
    if m.get('glow') or not m.node_tree: continue
    nt = m.node_tree
    out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    ao = nt.nodes.new('ShaderNodeAmbientOcclusion'); ao.samples = 8; ao.inputs['Distance'].default_value = 2.6
    cb = nt.nodes.new('ShaderNodeCombineColor')
    nt.links.new(ao.outputs['AO'], cb.inputs[0])
    for i, nm in ((1, 'Roughness'), (2, 'Metallic')):
        s = bs.inputs[nm]
        if s.links: nt.links.new(s.links[0].from_socket, cb.inputs[i])
        else: cb.inputs[i].default_value = s.default_value
    em = nt.nodes.new('ShaderNodeEmission'); em.name = 'BK_EM'; im = nt.nodes.new('ShaderNodeTexImage'); im.name = 'BK_IM'; cb.name = 'BK_ORM'
def wire(mode):
    for m in bpy.data.materials:
        nt = m.node_tree
        if not nt or 'BK_EM' not in nt.nodes: continue
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL'); bs = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'); em = nt.nodes['BK_EM']
        src = {'color': bs.inputs['Base Color'].links[0].from_socket, 'orm': nt.nodes['BK_ORM'].outputs[0]}.get(mode)
        if src: nt.links.new(src, em.inputs[0])
        nt.links.new((em if src else bs).outputs[0], out.inputs[0])
gm = bpy.data.meshes.new('gnd'); gm.from_pydata([(-14, -14, 0), (14, -14, 0), (14, 14, 0), (-14, 14, 0)], [], [(0, 1, 2, 3)]); gnd = bpy.data.objects.new('gnd', gm); sc.collection.objects.link(gnd)
for key in keys:
    t0 = time.time(); root = bpy.data.objects[key]; res = root['tex']; col = bpy.data.collections[key]
    for c in bpy.data.collections: c.hide_render = True
    srcs = [o for o in col.objects if o.type == 'MESH']
    tmp = []
    for o in srcs:
        q = o.copy(); q.data = o.data.copy(); sc.collection.objects.link(q); q.parent = None; q.modifiers.clear(); q.matrix_world = o.matrix_world; tmp.append(q)
    bpy.context.view_layer.update(); bpy.ops.object.select_all(action='DESELECT')
    for q in tmp: q.select_set(True)
    ob = tmp[0]; bpy.context.view_layer.objects.active = ob
    if len(tmp) > 1: bpy.ops.object.join()
    import bmesh
    bm = bmesh.new(); bm.from_mesh(ob.data); gl = [('glow' in m.name or 'glass' in m.name) for m in ob.data.materials]
    bmesh.ops.delete(bm, geom=[f for f in bm.faces if gl[f.material_index]], context='FACES'); bm.to_mesh(ob.data); bm.free()
    ob.data.uv_layers.active = ob.data.uv_layers['UVMap']; ob.data.uv_layers['UVMap'].active_render = True
    for i, m in enumerate(ob.data.materials):   # пустые glow-слоты
        if gl[i]: ob.data.materials[i] = bpy.data.materials['iron']
    gnd.location = root.location; gnd.hide_render = key in ('airship', 'robot', 'worker', 'walker')
    img = {}
    for mode in ('color', 'orm', 'normal'):
        q = res // 2 if mode == 'normal' else res   # нормали и ORM в вебе вдвое меньше цвета
        im = bpy.data.images.new(f'{key}_{mode}', q, q, float_buffer=False); im.colorspace_settings.name = 'sRGB' if mode == 'color' else 'Non-Color'
        img[mode] = im; wire(mode)
        for m in bpy.data.materials:
            if m.node_tree and 'BK_IM' in m.node_tree.nodes: n = m.node_tree.nodes['BK_IM']; n.image = im; m.node_tree.nodes.active = n
        sc.cycles.samples = 12 if mode != 'normal' else 16
        bpy.ops.object.bake(type='NORMAL' if mode == 'normal' else 'EMIT')
    c = np.empty(res * res * 4, np.float32); a = c.copy(); img['color'].pixels.foreach_get(c); img['orm'].pixels.foreach_get(a)
    f = (.42 + .58 * np.clip(a[0::4], 0, 1) ** .9)   # часть AO прямо в цвет - контактные тени держатся при любом свете
    for i in range(3): c[i::4] *= f
    c[3::4] = 1; img['color'].pixels.foreach_set(c)
    h = a.reshape(res, res, 4); h = (h[0::2, 0::2] + h[1::2, 0::2] + h[0::2, 1::2] + h[1::2, 1::2]) / 4; h[..., 3] = 1
    bpy.data.images.remove(img['orm']); im = img['orm'] = bpy.data.images.new(f'{key}_orm', res // 2, res // 2); im.colorspace_settings.name = 'Non-Color'; im.pixels.foreach_set(h.ravel())
    for mode, im in img.items(): im.filepath_raw = f'{HERE}/textures/{key}_{mode}.png'; im.file_format = 'PNG'; im.save()
    bpy.data.objects.remove(ob)
    print('BAKED', key, res, round(time.time() - t0, 1), 's', flush=True)
