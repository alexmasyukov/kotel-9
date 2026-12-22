"""Шаг 2: из kotel9_source.blend делает kotel9_web.blend.
 - пересобирает каждую деталь в low-poly (уровень 'web'), выкидывает фаски
 - удаляет грани, которых не видно ни с одной точки снаружи
 - склеивает детали: один меш на анимируемый узел
 - раскладывает единый UV-атлас на объект
"""
import bpy, bmesh, sys, json, math, random
HERE = '/Users/alex/test/game-frost-opus-5.6/blender'
sys.path.insert(0, HERE)
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
from prims import build_mesh

OPEN = {'lathe', 'tent', 'leaf', 'tree', 'vault', 'cones', 'archfill', 'snow', 'lump', 'rivets'}
rnd = random.Random(1)
DIRS = []
for i in range(36):
    z = (i + .5) / 36; a = i * 2.39996
    DIRS.append(Vector((math.sqrt(1 - z * z) * math.cos(a), math.sqrt(1 - z * z) * math.sin(a), z)))


def cull(parts, occl):
    """parts: [(mesh, matrix, kind)] ; occl: BVH статичной геометрии"""
    killed = 0
    for me, M, kind in parts:
        bm = bmesh.new(); bm.from_mesh(me)
        dead = []
        R = M.to_3x3()
        for f in bm.faces:
            n = (R @ f.normal).normalized()
            q = n.to_track_quat('Z', 'Y')
            c = M @ f.calc_center_median()
            pts = [c] + [c.lerp(M @ v.co, .8) for v in f.verts]
            vis = False
            for side in ((1, -1) if kind in OPEN else (1,)):
                for p in pts:
                    o = p + n * side * .006
                    for d in DIRS:
                        w = q @ d
                        if side < 0: w = -w
                        h = occl.ray_cast(o, w)
                        if h[0] is None or h[3] > 2.2:
                            vis = True; break
                    if vis: break
                if vis: break
            if not vis: dead.append(f)
        killed += sum(len(f.verts) - 2 for f in dead)
        if dead:
            bmesh.ops.delete(bm, geom=dead, context='FACES'); bm.to_mesh(me)
        bm.free()
    return killed


sc = bpy.context.scene
src = json.load(open(f'{HERE}/stats_source.json'))
for name in ('floor',):
    if name in bpy.data.objects: bpy.data.objects.remove(bpy.data.objects[name])
part, only = sys.argv[sys.argv.index('--') + 1], sys.argv[sys.argv.index('--') + 2:]
for key in src:   # чужие коллекции в этой части не нужны
    if key not in only:
        for o in list(bpy.data.collections[key].objects): bpy.data.objects.remove(o)
        bpy.data.collections.remove(bpy.data.collections[key])
stats = {}
for key in only:
    col = bpy.data.collections[key]
    root = bpy.data.objects[key]
    bpy.context.view_layer.update()
    groups, stat = {}, []
    ROOTI = root.matrix_world.inverted()
    for o in [o for o in col.objects if o.get('ghost')]: bpy.data.objects.remove(o)
    for o in [o for o in col.objects if o.type == 'MESH']:
        p = json.loads(o['prim'])
        me = build_mesh(p, 'web', o.name + '_w', o['seed'])
        me.materials.append(o.data.materials[0])
        n = len(me.polygons)
        me.attributes.new('grp', 'INT', 'FACE').data.foreach_set('value', [1 if p['k'] == 'rivets' else 0] * n)
        if key == 'worker':
            uv = me.uv_layers.new(name='UVMap'); u2 = me.uv_layers.new(name='limb')
            u2.data.foreach_set('uv', [float(o['limb']), 1.0 - float(o['tint'])] * len(me.loops))
        groups.setdefault(o.parent.name, []).append((me, o.matrix_local.copy(), p['k'], o.get('bone')))
        glass = 'glass' in me.materials[0].name
        if o.parent == root and not glass:
            stat.append((me, o.matrix_local.copy(), p['k']))
    before = sum(sum(len(f.vertices) - 2 for f in me.polygons) for g in groups.values() for me, *_ in g)
    killed = 0
    if key not in ('worker', 'robot', 'tree_a', 'tree_b') and stat:
        vs, fs = [], []
        for me, M, kd in stat:
            b = len(vs)
            vs += [M @ v.co for v in me.vertices]; fs += [[b + i for i in f.vertices] for f in me.polygons]
        killed = cull(stat, BVHTree.FromPolygons(vs, fs))
    for o in [o for o in col.objects if o.type == 'MESH']:
        bpy.data.objects.remove(o)
    outs = []
    for pname, g in groups.items():
        par = bpy.data.objects[pname]
        tmp = []
        for me, M, kd, bone in g:
            o = bpy.data.objects.new('t', me); col.objects.link(o); o.matrix_world = M
            if bone: o.vertex_groups.new(name=bone).add(range(len(me.vertices)), 1.0, 'REPLACE')
            tmp.append(o)
        bpy.context.view_layer.update()
        bpy.ops.object.select_all(action='DESELECT')
        act = tmp[0]
        for o in tmp: o.select_set(True)
        bpy.context.view_layer.objects.active = act
        if len(tmp) > 1: bpy.ops.object.join()
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        act.parent = par; act.matrix_parent_inverse = Matrix(); act.matrix_basis = Matrix()
        act.name = f'{pname}_mesh' ; act.data.name = act.name
        outs.append(act)
    # UV атлас
    bpy.context.view_layer.update()
    bpy.ops.object.select_all(action='DESELECT')
    for o in outs:
        o.select_set(True)
        if 'UVMap' not in o.data.uv_layers: o.data.uv_layers.new(name='UVMap')
        o.data.uv_layers.active = o.data.uv_layers['UVMap']; o.data.uv_layers['UVMap'].active_render = True
        gl = [('glow' in m.name or 'glass' in m.name) for m in o.data.materials]
        g = o.data.attributes['grp'].data
        for f in o.data.polygons: f.select = (g[f.index].value == 0 and not gl[f.material_index])
        for v in o.data.vertices: v.select = False
        for e in o.data.edges: e.select = False
    bpy.context.view_layer.objects.active = outs[0]
    sc.tool_settings.mesh_select_mode = (False, False, True)
    bpy.ops.object.mode_set(mode='EDIT')
    m = 3 / root['tex']
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=m, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.average_islands_scale()
    bpy.ops.uv.pack_islands(rotate=True, margin=m, margin_method='FRACTION')
    bpy.ops.object.mode_set(mode='OBJECT')
    tris = 0
    for o in outs:
        me = o.data; uv = me.uv_layers['UVMap'].data; g = me.attributes['grp'].data
        for f in me.polygons:
            tris += len(f.vertices) - 2
            if g[f.index].value:
                cy = .02 + .035 * (f.material_index % 26)
                q = f.index % 4
                pts = [(math.cos(math.pi / 2 * (q + j)) * .005, math.sin(math.pi / 2 * (q + j)) * .005) for j in (0, 1)] + [(0, 0)]
                for li, (a, b) in zip(f.loop_indices, pts): uv[li].uv = (.992 + a, cy + b)
            else:
                for li in f.loop_indices: uv[li].uv = uv[li].uv * .98
    stats[key] = {**src[key], 'web_tris': tris, 'culled': killed, 'nodes': len(outs), 'tex': root['tex']}
    print(key, src[key]['source_tris'], '->', before, '->', tris, 'culled', killed)
# скелет: привязка
if 'robot' in only:
    r = bpy.data.objects['robot_mesh']; md = r.modifiers.new('rig', 'ARMATURE'); md.object = bpy.data.objects['robot_rig']
for me in list(bpy.data.meshes):
    if me.users == 0: bpy.data.meshes.remove(me)
json.dump(stats, open(f'{HERE}/stage_{part}.json', 'w'), ensure_ascii=False, indent=1)
bpy.ops.wm.save_as_mainfile(filepath=f'{HERE}/stage_{part}.blend')
print('TOTAL', sum(s['source_tris'] for s in stats.values()), '->', sum(s['web_tris'] for s in stats.values()))
