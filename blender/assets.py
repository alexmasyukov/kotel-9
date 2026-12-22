"""Все объекты сцены «Котёл-9». Фронт объектов смотрит в -Y."""
import bpy, math, json, random
from mathutils import Vector, Matrix, Euler
from prims import build_mesh, TAU

pi = math.pi
ASSETS = {}


def asset(key, title, tex=1024):
    def w(fn):
        ASSETS[key] = (title, tex, fn)
        return fn
    return w


class Kit:
    def __init__(s, key, title, tex, origin, mats):
        s.key, s.mats, s.n = key, mats, 0
        s.col = bpy.data.collections.new(key)
        bpy.context.scene.collection.children.link(s.col)
        s.root = bpy.data.objects.new(key, None)
        s.root.empty_display_size = 1
        s.root.location = origin
        s.root['asset'] = key; s.root['title'] = title; s.root['tex'] = tex
        s.col.objects.link(s.root)
        s.node, s.m, s.tag = s.root, Matrix(), {}
        s.rnd = random.Random(key)

    # --- структура ---
    def begin(s, name, loc=(0, 0, 0), rot=(0, 0, 0)):
        e = bpy.data.objects.new(f'{s.key}__{name}', None)
        e.empty_display_size = .4
        e['node'] = name
        s.col.objects.link(e); e.parent = s.root
        e.matrix_local = s.m @ Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4()
        s._save = s.m; s.node, s.m = e, Matrix()
        return e

    def end(s):
        s.node, s.m = s.root, s._save

    def mark(s, name, loc):
        """точка-эмиттер: дым, пар, свет"""
        s.begin(name, loc); s.end()

    def at(s, loc=(0, 0, 0), rz=0.0, rot=None):
        k = s

        class C:
            def __enter__(c): c.o = k.m; k.m = k.m @ Matrix.Translation(loc) @ Euler(rot or (0, 0, rz)).to_matrix().to_4x4()
            def __exit__(c, *a): k.m = c.o
        return C()

    def add(s, prim, mat, loc=(0, 0, 0), rot=(0, 0, 0), bev=None, M=None):
        s.n += 1
        me = build_mesh(prim, 'hi', f'{s.key}_{s.n:03d}_{prim["k"]}', s.n)
        o = bpy.data.objects.new(me.name, me)
        me.materials.append(s.mats[mat])
        s.col.objects.link(o); o.parent = s.node
        o.matrix_local = s.m @ (M if M is not None else Matrix.Translation(loc) @ Euler(rot).to_matrix().to_4x4())
        o['prim'] = json.dumps(prim); o['seed'] = s.n
        for k, v in s.tag.items():
            o[k] = v
        if bev is None:
            bev = .03 if prim['k'] in ('box', 'extr', 'gear', 'arch') else (.02 if prim['k'] == 'cyl' and prim['r'] > .15 else 0)
        if bev:
            b = o.modifiers.new('Bevel', 'BEVEL'); b.width = bev; b.segments = 2; b.limit_method = 'ANGLE'; b.angle_limit = .7
            b.harden_normals = True
        return o

    # --- сахар ---
    def box(s, size, mat, loc=(0, 0, 0), rot=(0, 0, 0), t=1.0, ty=None, **k):
        p = dict(k='box', s=list(size), t=t)
        if ty is not None: p['ty'] = ty
        return s.add(p, mat, loc, rot, **k)

    def cyl(s, r, h, mat, loc=(0, 0, 0), rot=(0, 0, 0), r2=None, n=None, cap=1, **k):
        p = dict(k='cyl', r=r, h=h, r2=r if r2 is None else r2, cap=cap)
        if n: p['n'] = n
        return s.add(p, mat, loc, rot, **k)

    def between(s, a, b, r, mat, r2=None, n=None):
        a, b = Vector(a), Vector(b)
        M = Matrix.Translation(a) @ (b - a).to_track_quat('Z', 'Y').to_matrix().to_4x4()
        p = dict(k='cyl', r=r, h=(b - a).length, r2=r if r2 is None else r2, cap=1)
        if n: p['n'] = n
        return s.add(p, mat, M=M)

    def beam(s, a, b, w, h, mat):
        a, b = Vector(a), Vector(b)
        d = b - a
        up = 'Y' if abs(d.normalized().z) < .98 else 'X'
        M = Matrix.Translation((a + b) / 2) @ d.to_track_quat('X', 'Z' if up == 'Y' else 'Y').to_matrix().to_4x4()
        return s.add(dict(k='box', s=[d.length, w, h], t=1.0), mat, M=M)

    def lathe(s, p, mat, loc=(0, 0, 0), rot=(0, 0, 0), n=None, sm=0, sa=None, **k):
        d = dict(k='lathe', p=[list(q) for q in p], sm=sm)
        if n: d['n'] = n
        if sa: d['sa'] = sa
        return s.add(d, mat, loc, rot, **k)

    def torus(s, R, r, mat, loc=(0, 0, 0), rot=(0, 0, 0), n=None):
        d = dict(k='torus', R=R, r=r)
        if n: d['n'] = n
        return s.add(d, mat, loc, rot)

    def pipe(s, pts, r, mat, loc=(0, 0, 0), rot=(0, 0, 0), f=None, flange=None):
        d = dict(k='pipe', p=[list(q) for q in pts], r=r)
        if f: d['f'] = f
        o = s.add(d, mat, loc, rot)
        if flange:
            for a, b in ((pts[0], pts[1]), (pts[-1], pts[-2])):
                a, b = Vector(a), Vector(b)
                s.between(a, a + (b - a).normalized() * r * .7, r * 1.5, flange)
        return o

    def gear(s, R, T, w, mat, loc=(0, 0, 0), rot=(0, 0, 0), sp=6, **k):
        return s.add(dict(k='gear', R=R, T=T, w=w, sp=sp), mat, loc, rot, **k)

    def rivets(s, pts, size, mat='steel', loc=(0, 0, 0), rot=(0, 0, 0)):
        return s.add(dict(k='rivets', p=[[round(c, 3) for c in q] for q in pts], s=size), mat, loc, rot, bev=0)

    def rring(s, R, z, n, size, mat='steel', ph=0.0, loc=(0, 0, 0), rot=(0, 0, 0)):
        s.rivets([(R * math.cos(TAU * i / n + ph), R * math.sin(TAU * i / n + ph), z, math.cos(TAU * i / n + ph), math.sin(TAU * i / n + ph), 0) for i in range(n)], size, mat, loc, rot)

    def rline(s, a, b, n, nrm, size, mat='steel'):
        a, b = Vector(a), Vector(b)
        s.rivets([(*(a + (b - a) * (i / max(1, n - 1))), *nrm) for i in range(n)], size, mat)

    def snow(s, w, d, h, loc=(0, 0, 0), rot=(0, 0, 0), q=5):
        return s.add(dict(k='snow', s=[w, d, h], seed=s.n, q=q), 'snow', loc, rot, bev=0)

    def snowv(s, w, d, h, R, sq, a0, loc, q=6):
        return s.add(dict(k='snow', s=[w, d, h], seed=s.n, q=q, R=R, sq=sq, a0=a0), 'snow', loc, bev=0)

    def lump(s, sx, sy, sz, mat, loc=(0, 0, 0), rot=(0, 0, 0), nz=.35, n=9, m=3, fq=1.6):
        return s.add(dict(k='lump', s=[sx, sy, sz], seed=s.n, nz=nz, n=n, m=m, fq=fq), mat, loc, rot, bev=0)

    def icicles(s, a, b, n, h=.5):
        a, b = Vector(a), Vector(b)
        s.add(dict(k='cones', p=[[*(a + (b - a) * s.rnd.random()), s.rnd.uniform(.03, .07), h * s.rnd.uniform(.35, 1)] for _ in range(n)]), 'ice', bev=0)

    def archwin(s, w, h, loc, rot=(0, 0, 0), glow='glow_window', frame='brass', t=.1, d=.18, bars=1, out=.6):
        with s.at(loc, rot=rot), s.at((0, -d * out, 0)):
            s.add(dict(k='arch', w=w, h=h, t=t, d=d), frame)
            s.add(dict(k='archfill', w=w, h=h), glow, (0, d * .45, 0), bev=0)
            for i in range(bars):
                s.box((.05, .05, h + w * .45), 'iron', ((i + 1) / (bars + 1) * w - w / 2, d * .2, (h + w * .45) / 2), bev=.008)
            if bars:
                s.box((w, .05, .05), 'iron', (0, d * .2, h * .55), bev=.008)

    def planks(s, w, h, loc, rz=0.0, pw=.42, mat='plank', t=.12, jitter=.06):
        """дощатая стена, в плоскости XZ, низ в loc"""
        n = max(1, round(w / pw)); q = w / n
        with s.at(loc, rz):
            for i in range(n):
                j = s.rnd.uniform(-jitter, jitter)
                s.box((q * .95, t * s.rnd.uniform(.8, 1.25), h + j), mat, ((i + .5) * q - w / 2, 0, (h + j) / 2), (0, s.rnd.uniform(-.008, .008), 0), bev=.018)

    def chimney(s, r, h, loc, mat='iron', smoke=None, cap=True, bands=2):
        x, y, z = loc
        s.lathe([(r * 1.25, 0), (r * 1.25, .25), (r, .4), (r * .92, h - .5), (r * 1.3, h - .3), (r * 1.3, h), (r * .95, h), (r * .9, h - .6)], mat, loc)
        for i in range(bands):
            zz = h * (i + 1) / (bands + 1)
            s.torus(r * 1.02, r * .12, 'brass' if i % 2 else 'rusty', (x, y, z + zz))
        if cap:
            s.lathe([(r * 1.5, 0), (r * .1, r * .9), (0, r * .9)], mat, (x, y, z + h + r * .8))
            for i in range(3):
                a = TAU * i / 3
                s.cyl(.03 + r * .05, r * .95, 'iron', (x + r * 1.1 * math.cos(a), y + r * 1.1 * math.sin(a), z + h - .05))
        if smoke:
            s.mark(smoke, (x, y, z + h + (r * .9 if cap else 0)))

    def gauge(s, r, loc, rot, needle=True):
        with s.at(loc, rot=rot):   # локально смотрит в +Z
            s.lathe([(r * 1.15, 0), (r * 1.2, r * .25), (r, r * .3), (r * .98, r * .18)], 'brass')
            s.cyl(r, r * .16, 'glow_window', bev=0)
            if needle:
                s.box((r * .08, r * .8, .02), 'iron', (0, r * .3, r * .2), (0, 0, .5), bev=0)
                s.cyl(r * .12, r * .1, 'brass', (0, 0, r * .15), bev=0)

    def valve(s, r, loc, rot, mat='brass'):
        with s.at(loc, rot=rot):
            s.torus(r, r * .11, mat)
            for i in range(3):
                s.box((r * 2, r * .13, r * .1), mat, rot=(0, 0, pi * i / 3), bev=.005)
            s.cyl(r * .16, r * .7, 'steel', (0, 0, -r * .5))


# ============================================================ 1. ГЕНЕРАТОР
@asset('generator', 'Генератор «Котёл-9»', 2048)
def generator(k):
    # цоколь
    k.lathe([(9.2, 0), (9.0, .9), (8.3, 1.0), (8.2, 1.5), (0, 1.5)], 'stone', n=16)
    k.torus(8.75, .13, 'iron', (0, 0, 1.0), n=16)
    for i in range(4):
        with k.at(rz=pi / 2 * i):
            for j in range(4):
                k.box((3.2, .55, .36 * (j + 1)), 'stone', (0, -10.4 + .5 * j, .18 * (j + 1)))
            for sx in (-1, 1):
                k.box((.4, 2.6, 1.3), 'iron', (sx * 1.85, -9.7, .65), ty=.8)
                k.cyl(.07, 1.6, 'iron', (sx * 1.85, -10.6, 1.2)); k.lump(.2, .2, .28, 'glow_lamp', (sx * 1.85, -10.6, 2.8), n=8, nz=0.0)
    # топочный барабан
    k.lathe([(5.9, 1.5), (5.9, 2.0), (5.3, 2.2), (5.0, 5.2), (5.5, 5.4), (5.5, 5.8), (4.2, 6.2)], 'iron')
    k.rring(5.93, 1.76, 48, .09); k.rring(5.53, 5.6, 48, .09)
    for i in range(8):
        a = TAU * i / 8
        with k.at(rz=a):
            k.archwin(1.7, 1.25, (0, -5.75, 2.15), glow='glow_ember', frame='brass', t=.28, d=.7, bars=4)
            k.box((2.5, .7, .3), 'iron', (0, -5.75, 2.02))
            k.box((.26, .3, .5), 'steel', (0, -5.85, 4.45), t=.7)
        with k.at(rz=a + TAU / 16):
            k.add(dict(k='extr', p=[[5, 0], [7.9, 0], [7.9, .5], [7.0, 1.3], [6.3, 3.4], [5.9, 5.6], [5.2, 5.9], [4.9, 5.9]], d=.34), 'plate', (0, 0, 1.5))
            k.rivets([(x, s * .17, z + 1.5, 0, s, 0) for s in (-1, 1) for x, z in ((7.4, .3), (6.75, 1.2), (6.35, 2.2), (6.05, 3.4), (5.8, 4.6), (5.5, 5.5), (6.4, .3), (5.5, .3))], .1)
            k.box((.9, 1.1, .3), 'iron', (7.6, 0, 1.6))
    # змеевик
    for z, r in ((6.35, 4.35), (6.75, 4.35), (7.15, 4.4), (7.55, 4.55)):
        k.torus(r, .19, 'copper', (0, 0, z))
    # тело-самовар
    body = [(4.0, 6.2), (4.3, 7.2), (5.5, 8.2), (6.35, 9.7), (6.5, 11.3), (6.0, 13.1), (4.9, 14.5), (4.1, 15.2), (3.9, 15.6)]
    k.lathe(body, 'copper', sm=1, sa=60)
    for z, r in ((8.2, 5.5), (9.7, 6.36), (11.3, 6.52), (13.1, 6.02), (14.5, 4.92)):
        k.lathe([(r - .1, -.22), (r + .1, -.2), (r + .1, .2), (r - .15, .22)], 'brass', (0, 0, z)); k.rring(r + .1, z, 40, .085)
    for i in range(16):
        a = TAU * i / 16
        path = [((r + .02) * math.cos(a), (r + .02) * math.sin(a), z) for r, z in body[1:8]]
        for p, q in zip(path[:-1], path[1:]):
            k.beam(p, q, .22, .2, 'iron')
    for i in range(8):   # жаровые иллюминаторы
        a = TAU * (i + .5) / 8 + TAU / 16 * .0
        with k.at((6.42 * math.cos(a), 6.42 * math.sin(a), 10.5), rot=(0, pi / 2, a)):
            k.lathe([(.95, -.15), (.95, .22), (.68, .28), (.66, .1)], 'brass'); k.cyl(.68, .08, 'glow_ember', (0, 0, .02), bev=0)
            k.rring(.96, .1, 10, .06)
            for t in (0, 1): k.box((1.3, .09, .09), 'iron', (0, 0, .2), (0, 0, pi / 2 * t), bev=.01)
    # галерея
    k.lathe([(4.0, 15.2), (6.4, 15.45), (6.4, 15.7), (3.9, 15.7)], 'iron', sa=20)
    k.rring(6.42, 15.57, 40, .07)
    for i in range(24):
        a = TAU * i / 24
        k.cyl(.05, 1.0, 'brass', (6.25 * math.cos(a), 6.25 * math.sin(a), 15.7))
        if i % 3 == 0:
            k.beam((4.9 * math.cos(a), 4.9 * math.sin(a), 14.3), (6.2 * math.cos(a), 6.2 * math.sin(a), 15.4), .16, .2, 'iron')
    k.torus(6.25, .06, 'brass', (0, 0, 16.7)); k.torus(6.25, .04, 'brass', (0, 0, 16.2))
    # корона с щелями
    k.lathe([(3.7, 15.7), (3.6, 16.2), (3.3, 16.4), (3.3, 18.8), (3.7, 19.0), (3.7, 19.4), (3.4, 19.6), (4.9, 21.6), (5.2, 21.7), (5.2, 22.1), (4.7, 22.1), (3.2, 20.2), (0, 20.0)], 'iron')
    k.lathe([(3.9, 20.95), (0, 20.8)], 'glow_ember')
    for i in range(16):
        a = TAU * i / 16
        with k.at(rz=a):
            k.box((.42, .12, 2.0), 'glow_ember', (0, -3.3, 17.6), bev=0)
            k.box((.16, .3, 2.4), 'brass', (.33, -3.34, 17.6)); k.box((.16, .3, 2.4), 'brass', (-.33, -3.34, 17.6))
    k.rring(3.72, 19.2, 32, .08); k.rring(5.22, 21.9, 36, .09)
    for i in range(12):   # зубцы чаши
        with k.at(rz=TAU * i / 12):
            k.add(dict(k='extr', p=[[4.5, 21.2], [5.1, 21.5], [6.0, 23.2], [5.5, 25.2], [5.35, 23.4]], d=.3), 'rusty')
    k.mark('fire', (0, 0, 20.9))
    # четыре дымовые трубы
    for i in range(4):
        a = pi / 4 + pi / 2 * i
        x, y = 7.7 * math.cos(a), 7.7 * math.sin(a)
        h = 21 if i % 2 else 17.5
        k.pipe([(5.4 * math.cos(a), 5.4 * math.sin(a), 8.7), (x, y, 8.7), (x, y, 10.3)], .62, 'copper', f=1.2)
        k.cyl(.95, 7.2, 'iron', (x, y, 1.5)); k.rring(.96, 2.2, 14, .07, loc=(x, y, 0)); k.rring(.96, 7.9, 14, .07, loc=(x, y, 0))
        k.torus(.98, .12, 'brass', (x, y, 5.0))
        k.chimney(.78, h - 9.5, (x, y, 9.5), 'plate', f'smoke_{i}', cap=False, bands=4)
        k.beam((x * .8, y * .8, 13.6), (x, y, 13.6), .3, .3, 'iron')
    # маховики на боках + малые шестерни
    for i, sx in enumerate((-1, 1)):
        k.box((1.5, 2.6, 3.6), 'iron', (sx * 7.1, 0, 3.3), t=.75)
        k.begin(f'spin_gear{i}', (sx * 8.15, 0, 5.6), (0, pi / 2, 0)); k.gear(2.7, 26, .5, 'brass', sp=8); k.torus(1.95, .1, 'iron'); k.end()
        k.begin(f'spin_pinion{i}', (sx * 8.15, 3.25, 3.6), (0, pi / 2, 0)); k.gear(1.12, 11, .6, 'steel', sp=4); k.end()
        k.cyl(.35, 1.6, 'steel', (sx * 7.0, 0, 5.6), (0, sx * pi / 2, 0)); k.cyl(.2, 1.9, 'steel', (sx * 6.6, 3.25, 3.6), (0, sx * pi / 2, 0))
        k.box((1.0, .8, 2.4), 'iron', (sx * 7.1, 3.25, 2.6))
    # поршни
    for i in range(4):
        a = pi / 4 + pi / 2 * i + .42
        x, y = 7.1 * math.cos(a), 7.1 * math.sin(a)
        k.cyl(.52, 2.6, 'brass', (x, y, 1.5)); k.torus(.54, .1, 'iron', (x, y, 1.9)); k.torus(.54, .1, 'iron', (x, y, 3.9))
        k.begin(f'piston_{i}', (x, y, 4.0)); k.cyl(.17, 2.6, 'steel', (0, 0, -.9)); k.cyl(.42, .45, 'iron', (0, 0, 1.5)); k.end()
        k.beam((x * .75, y * .75, 7.6), (x * 1.03, y * 1.03, 7.4), .4, .4, 'iron')
    # кран самовара и манометры на фасаде
    k.lathe([(.9, 0), (.9, .3), (.55, .4), (.55, 1.6), (.7, 1.7), (.7, 2.0), (0, 2.0)], 'brass', (0, -5.6, 8.6), (pi / 2, 0, 0))
    k.pipe([(0, -7.2, 8.6), (0, -8.3, 8.5), (0, -8.4, 7.3)], .36, 'brass', f=.6)
    k.begin('spin_valve', (0, -7.1, 9.75)); k.valve(1.0, (0, 0, 0), (0, 0, 0)); k.end()
    k.cyl(.14, 1.2, 'steel', (0, -7.1, 8.7))
    k.mark('steam_0', (0, -8.4, 7.2))
    k.gauge(.95, (0, -6.38, 12.35), (pi / 2 - .3, 0, 0))
    for sx in (-1, 1): k.gauge(.42, (sx * 1.55, -6.2, 12.35), (pi / 2 - .3, 0, sx * .25))
    # магистрали к городу
    for i in range(8):
        with k.at(rz=TAU * (i + .5) / 8):
            k.pipe([(5.0, .75, 3.0), (8.6, .75, 3.0), (8.6, .75, .55), (11.6, .75, .55)], .3, 'copper', f=.7, flange='iron')
            k.valve(.42, (8.6, .75, 3.55), (0, 0, 0), 'canvasR' if i % 2 else 'brass')
    for i in range(3):
        a = TAU * i / 3 + .6
        k.mark(f'steam_{i + 1}', (8.0 * math.cos(a), 8.0 * math.sin(a), 6.2))


# ============================================================ 2. РОБОТ «СПРУТ»
ROBOT_BONES = {}


@asset('robot', 'Гуманоид «Спрут»', 2048)
def robot(k):
    B = ROBOT_BONES
    B.clear()
    def bone(n, h, t, par): B[n] = (tuple(h), tuple(t), par)
    bone('hips', (0, 0, 2.35), (0, 0, 2.75), None); bone('torso', (0, 0, 2.75), (0, 0, 4.1), 'hips'); bone('head', (0, -.12, 4.15), (0, -.12, 5.0), 'torso')
    T = k.tag
    T['bone'] = 'hips'
    k.lathe([(.45, 2.1), (.68, 2.3), (.7, 2.6), (.5, 2.78)], 'iron', n=None); k.torus(.7, .07, 'brass', (0, 0, 2.45))
    k.box((1.5, .5, .4), 'plate', (0, 0, 2.32)); k.rline((-.5, -.255, 2.3), (.5, -.255, 2.3), 6, (0, -1, 0), .04)
    k.add(dict(k='extr', p=[[-.3, 0], [.3, 0], [.18, -.7], [-.18, -.7]], d=.08), 'plate', (0, -.36, 2.25))
    # ноги
    for s, sx in (('L', 1), ('R', -1)):
        x = sx * .56
        bone(f'thigh_{s}', (x, 0, 2.3), (x, -.1, 1.28), 'hips'); bone(f'shin_{s}', (x, -.1, 1.28), (x, 0, .32), f'thigh_{s}'); bone(f'foot_{s}', (x, 0, .32), (x, -.45, .1), f'shin_{s}')
        T['bone'] = f'thigh_{s}'
        k.lump(.32, .32, .3, 'brass', (x, 0, 2.2), n=10); k.between((x, 0, 2.3), (x, -.1, 1.3), .19, 'iron', .15)
        k.box((.46, .5, .72), 'plate', (x + sx * .03, -.03, 1.85), t=.8); k.rivets([(x + sx * .27, y, z, sx, 0, 0) for y in (-.2, .15) for z in (1.6, 2.05)], .035)
        k.between((x, .26, 2.15), (x, .2, 1.45), .07, 'steel')
        T['bone'] = f'shin_{s}'
        k.cyl(.2, .5, 'brass', (x - .25, -.1, 1.28), (0, pi / 2, 0)); k.gear(.27, 10, .1, 'steel', (x + sx * .29, -.1, 1.28), (0, pi / 2, 0), sp=4)
        k.lathe([(.16, 1.2), (.27, 1.0), (.25, .6), (.34, .36), (.3, .28)], 'plate', (x, -.03, 0)); k.torus(.28, .04, 'brass', (x, -.03, .95)); k.torus(.33, .045, 'brass', (x, -.03, .4))
        k.pipe([(x, .15, 1.15), (x, .34, .95), (x, .32, .5), (x, .15, .4)], .05, 'copper')
        T['bone'] = f'foot_{s}'
        k.box((.62, .95, .2), 'iron', (x, -.12, .1), t=.85); k.box((.5, .5, .2), 'plate', (x, .0, .28), t=.7)
        for j in (-1, 0, 1): k.box((.15, .3, .16), 'steel', (x + j * .19, -.66, .08), t=.6)
    # торс-котёл
    T['bone'] = 'torso'
    k.lathe([(.5, 2.72), (.82, 2.9), (1.02, 3.25), (1.0, 3.65), (.78, 3.98), (.5, 4.12), (0, 4.14)], 'copper', sm=1, sa=60)
    for z, r in ((2.92, .84), (3.45, 1.04), (3.93, .84)):
        k.torus(r, .055, 'brass', (0, 0, z)); k.rring(r + .05, z, 18, .03)
    k.archwin(.62, .2, (0, -1.1, 3.0), glow='glow_ember', t=.09, d=.35, bars=3)
    k.gauge(.15, (.52, -.86, 3.68), (pi / 2, 0, .55)); k.gauge(.12, (-.55, -.86, 3.68), (pi / 2, 0, -.55), needle=False)
    k.torus(.5, .1, 'brass', (0, -.08, 4.15)); k.rring(.58, 4.15, 10, .035, loc=(0, -.08, 0))
    # спинной котёл, трубы
    k.lathe([(0, -.62), (.32, -.6), (.42, -.45), (.42, .45), (.32, .6), (0, .62)], 'iron', (0, .98, 3.45), (0, pi / 2, 0))
    for x in (-.36, 0, .36): k.torus(.43, .035, 'brass', (x, .98, 3.45), (0, pi / 2, 0))
    k.box((1.0, .5, .9), 'plate', (0, .8, 3.3))
    for sx in (-1, 1):
        k.chimney(.12, 1.35, (sx * .4, 1.12, 3.75), 'rusty', f'smoke_{0 if sx < 0 else 1}', cap=False, bands=2)
        k.pipe([(sx * .5, .9, 3.0), (sx * .9, .55, 2.85), (sx * .85, -.35, 3.0)], .06, 'copper')
        # наплечники
        k.add(dict(k='lump', s=[.42, .5, .42], seed=3, nz=0.0, n=12, m=3), 'plate', (sx * 1.16, 0, 3.66), (0, sx * .35, 0), bev=0)
        k.torus(.45, .045, 'brass', (sx * 1.15, 0, 3.68), (0, sx * .35, 0)); k.cyl(.17, .5, 'iron', (sx * .8, 0, 3.7), (0, sx * pi / 2, 0))
        k.add(dict(k='cones', p=[[0, 0, 0, .09, -.35]]), 'steel', (sx * 1.25, 0, 4.03), (0, sx * .35, 0), bev=0)
    # голова-водолаз
    T['bone'] = 'head'
    k.lathe([(.4, 4.15), (.52, 4.3), (.56, 4.55), (.46, 4.84), (.24, 5.0), (0, 5.04)], 'brass', (0, -.12, 0), sm=1, sa=60)
    k.torus(.55, .04, 'iron', (0, -.12, 4.5))
    k.box((.09, 1.0, .1), 'iron', (0, -.1, 5.03), bev=.02); k.add(dict(k='extr', p=[[-.45, 0], [.4, 0], [.1, .26], [-.35, .2]], d=.06), 'plate', (0, -.1, 5.02), (0, 0, pi / 2))
    for x, z, r, a in ((0, 4.62, .19, 0), (.3, 4.5, .12, .62), (-.3, 4.5, .12, -.62), (.17, 4.84, .07, .4)):
        d = Vector((math.sin(a), -math.cos(a), 0)); c = Vector((0, -.12, z)) + d * .49
        with k.at(c, rot=(pi / 2, 0, a)):
            k.lathe([(r * 1.35, -.08), (r * 1.35, .1), (r, .13), (r, .05)], 'iron'); k.cyl(r, .07, 'glow_eye', bev=0)
    for i in range(5): k.box((.05, .1, .22), 'steel', ((i - 2) * .085, -.6, 4.27), (.25, 0, 0), bev=.01)
    k.mark('eye', (0, -.7, 4.6))
    # руки
    for s, sx in (('L', 1), ('R', -1)):
        x = sx * 1.3
        bone(f'arm_{s}', (x, 0, 3.6), (x + sx * .1, .02, 2.62), 'torso'); bone(f'fore_{s}', (x + sx * .1, .02, 2.62), (x + sx * .06, -.2, 1.6), f'arm_{s}')
        T['bone'] = f'arm_{s}'
        k.lump(.24, .24, .24, 'steel', (x, 0, 3.55), n=9); k.between((x, 0, 3.6), (x + sx * .1, .02, 2.62), .14, 'iron'); k.between((x + sx * .02, 0, 3.4), (x + sx * .08, 0, 2.85), .22, 'plate', .19)
        k.torus(.21, .035, 'brass', (x + sx * .07, 0, 2.9))
        T['bone'] = f'fore_{s}'
        a, b = Vector((x + sx * .1, .02, 2.62)), Vector((x + sx * .06, -.2, 1.6))
        k.cyl(.17, .4, 'brass', a - Vector((.2, 0, 0)), (0, pi / 2, 0)); k.between(a, b, .13, 'iron')
        k.between(a.lerp(b, .2), a.lerp(b, .85), .19, 'plate', .27); k.between(a.lerp(b, .82), a.lerp(b, .92), .29, 'brass')
        if s == 'R':   # правая - паровой молот
            c = b + Vector((0, -.03, -.12)); k.cyl(.17, .34, 'steel', c - Vector((0, 0, .1))); k.box((.5, .9, .42), 'iron', c - Vector((0, 0, .28))); k.box((.56, .2, .48), 'steel', c - Vector((0, .42, .28))); k.box((.56, .2, .48), 'steel', c - Vector((0, -.42, .28)))
        else:          # левая - клешня
            for i in range(3):
                an = TAU * i / 3
                o = Vector((math.cos(an), math.sin(an), 0))
                p1 = b + o * .15; p2 = b + o * .34 + Vector((0, 0, -.28)); p3 = b + o * .12 + Vector((0, 0, -.6))
                k.beam(p1, p2, .12, .12, 'steel'); k.between(p2, p3, .075, 'steel', .02)
    # щупальца
    for j in range(6):
        sx = 1 if j % 2 else -1
        row = j // 2
        p = Vector((sx * (.3 + .12 * row), .95 - .1 * row, 3.95 - .42 * row))
        d = Vector((sx * (.75 + .25 * row), .75, .95 - .55 * row)).normalized()
        seg, L = 8, .56
        axis = Vector((d.y, -d.x, 0)).normalized()
        prev = 'torso'
        for i in range(seg):
            bend = (.12, .22, .34, .4, .36, .2, -.18, -.5)[i]
            d = (Matrix.Rotation(-bend, 3, axis) @ d).normalized()
            d = (d + Vector((0, -.16, 0))).normalized()
            q = p + d * L * (1 - .045 * i)
            n = f'tent{j}_{i}'
            bone(n, p, q, prev); prev = n
            T['bone'] = n
            r = .165 * (1 - i / (seg + 1.5)); r2 = .165 * (1 - (i + 1) / (seg + 1.5))
            M = Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            Lq = (q - p).length
            k.add(dict(k='lathe', p=[[0, -r * .6], [r * .85, -r * .3], [r, 0], [r * .78, Lq * .18], [r * .98, Lq * .3], [r * .74, Lq * .48], [r2 * 1.02, Lq * .62], [r2 * .72, Lq * .82], [r2 * .8, Lq]], sm=0), 'rusty' if j % 3 == 0 else 'iron', M=M, bev=0)
            k.add(dict(k='torus', R=r * 1.02, r=r * .26), 'brass', M=M)
            if i > 2 and i < 7:   # присоски
                k.rivets([(0, -r * .9, Lq * t, 0, -1, 0) for t in (.3, .62)], r * .42, 'copper')
                o = k.col.objects[-1]; o.matrix_local = M
            p = q
        if j < 2:
            k.lump(.13, .13, .16, 'glow_lamp', p, n=8, nz=0.0); k.torus(.13, .03, 'brass', p); k.mark(f'light_{j}', p)
        else:
            M = Matrix.Translation(p) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
            for i in range(3):
                a = TAU * i / 3; o = Vector((math.cos(a), math.sin(a), 0))
                k.beam(M @ (o * .04), M @ (o * .16 + Vector((0, 0, .16))), .05, .05, 'steel'); k.between(M @ (o * .16 + Vector((0, 0, .16))), M @ (o * .03 + Vector((0, 0, .38))), .03, 'steel', .008)
    T.clear()


# ============================================================ 3. РАБОЧИЙ
@asset('worker', 'Рабочий', 1024)
def worker(k):
    T = k.tag
    def limb(i, tint=0): T['limb'] = i; T['tint'] = tint
    # ноги 4 L / 5 R
    for i, sx in ((4, 1), (5, -1)):
        limb(i); x = sx * .135
        k.between((x, 0, .98), (x, 0, .5), .115, 'leather', .095); k.between((x, 0, .5), (x, .01, .16), .1, 'leather', .085)
        k.lathe([(.12, .1), (.125, .36), (.14, .4), (.1, .42)], 'fur', (x, 0, 0)); k.box((.2, .36, .13), 'leather', (x, -.06, .065), t=.85)
    # пальто
    limb(0, 1)
    k.lathe([(.36, .5), (.33, .62), (.25, 1.0), (.27, 1.2), (.28, 1.42), (.2, 1.56), (.1, 1.6)], 'coat', n=None, sa=60)
    limb(0)
    k.torus(.262, .035, 'leather', (0, 0, 1.0)); k.box((.09, .03, .09), 'brass', (0, -.285, 1.0), bev=.01)
    k.torus(.345, .035, 'fur', (0, 0, .52)); k.torus(.155, .07, 'canvasR', (0, -.01, 1.59)); k.box((.1, .05, .34), 'canvasR', (.09, -.27, 1.42), (-.12, 0, .1), bev=.01)
    k.beam((-.24, -.17, 1.5), (.24, -.19, 1.05), .05, .03, 'leather'); k.box((.16, .1, .18), 'leather', (.29, -.02, .92), bev=.02)
    for z in (1.15, 1.28, 1.41): k.rivets([(-.05, -.275, z, 0, -1, 0)], .022, 'brass')
    # руки 2 L / 3 R (висят вниз от плеча z=1.48)
    for i, sx in ((2, 1), (3, -1)):
        limb(i, 1); x = sx * .33
        k.lump(.13, .13, .1, 'coat', (sx * .29, 0, 1.44), n=8, nz=0.0); k.between((sx * .3, 0, 1.5), (x, 0, 1.2), .105, 'coat', .09); k.between((x, 0, 1.2), (x, -.01, .93), .09, 'coat', .08)
        limb(i); k.torus(.085, .03, 'fur', (x, -.01, .95)); k.box((.12, .14, .17), 'leather', (x, -.02, .84), t=.85, bev=.03)
    # голова
    limb(1)
    k.lathe([(.1, 1.58), (.135, 1.68), (.14, 1.8), (.1, 1.9), (0, 1.92)], 'skin', (0, -.01, 0), sm=1, sa=60)
    k.box((.05, .06, .07), 'skin', (0, -.155, 1.75), bev=.015)
    k.box((.2, .05, .13), 'fur', (0, -.12, 1.645), t=1.1, bev=.02)
    for sx in (-1, 1):
        k.lathe([(.05, -.02), (.05, .03), (.036, .035)], 'brass', (sx * .058, -.135, 1.8), (pi / 2, 0, 0)); k.cyl(.036, .025, 'ice', (sx * .058, -.14, 1.8), (pi / 2, 0, 0), bev=0)
    limb(20)   # ушанка
    k.lathe([(.165, 1.8), (.175, 1.86), (.16, 1.98), (.08, 2.04), (0, 2.05)], 'fur', sa=60); k.box((.22, .05, .1), 'fur', (0, -.16, 1.9), (.15, 0, 0), bev=.02)
    for sx in (-1, 1): k.box((.06, .13, .2), 'fur', (sx * .15, .0, 1.74), bev=.02)
    limb(21, 1)  # капюшон
    k.lathe([(.2, 1.56), (.205, 1.75), (.18, 1.92), (.08, 2.03), (0, 2.05)], 'coat', (0, .045, 0), sa=60)
    limb(21); k.torus(.155, .04, 'fur', (0, -.075, 1.79), (pi / 2, 0, 0))
    limb(22)   # котелок + респиратор
    k.lathe([(.25, 1.87), (.255, 1.885), (.15, 1.895), (.15, 2.0), (.1, 2.07), (0, 2.08)], 'leather', sa=50); k.torus(.152, .02, 'brass', (0, 0, 1.91))
    k.cyl(.06, .1, 'steel', (0, -.12, 1.68), (pi / 2 + .2, 0, 0)); k.cyl(.05, .06, 'copper', (.09, -.12, 1.67), (pi / 2, 0, .6))
    # инструменты
    limb(30)   # кирка в правой
    k.between((-.33, -.02, .84), (-.33, -.75, .84), .022, 'wood'); k.between((-.33, .15, .84), (-.33, -.02, .84), .022, 'wood')
    k.beam((-.33, -.7, .84), (-.33, -.66, 1.12), .045, .05, 'steel'); k.beam((-.33, -.7, .84), (-.33, -.66, .56), .045, .05, 'steel')
    limb(31)   # фонарь в левой
    k.cyl(.07, .03, 'brass', (.33, -.03, .5)); k.cyl(.052, .14, 'glow_lamp', (.33, -.03, .53), bev=0); k.lathe([(.08, 0), (.03, .07), (0, .07)], 'brass', (.33, -.03, .67)); k.torus(.05, .008, 'iron', (.33, -.03, .77), (pi / 2, 0, 0))
    limb(32)   # ящик в руках
    k.box((.52, .36, .34), 'plank', (0, -.52, 1.16)); k.box((.54, .06, .36), 'iron', (0, -.45, 1.16)); k.box((.54, .06, .36), 'iron', (0, -.6, 1.16))
    limb(33)   # ранец-котёл
    k.lathe([(0, 1.0), (.12, 1.02), (.15, 1.08), (.15, 1.4), (.12, 1.46), (0, 1.48)], 'copper', (0, .34, 0)); k.torus(.152, .018, 'brass', (0, .34, 1.15)); k.torus(.152, .018, 'brass', (0, .34, 1.34)); k.cyl(.035, .34, 'iron', (.09, .38, 1.42))
    T.clear()


# ============================================================ 4. ПАЛАТКА
@asset('tent', 'Палатка старателей')
def tent(k):
    N = 8
    k.lathe([(3.1, 0), (3.05, .18), (0, .18)], 'plank', n=N)
    k.add(dict(k='tent', N=N, R=2.45, h0=1.15, H=3.5, rt=.38), 'canvas', (0, 0, .15), bev=0)
    for i in range(N):
        a = TAU * i / N
        c, s = math.cos(a), math.sin(a)
        R = 2.45 / math.cos(pi / N)
        k.between((R * c * 1.02, R * s * 1.02, .15), (R * c * 1.02, R * s * 1.02, 1.4), .06, 'wood'); k.torus(.075, .025, 'brass', (R * c * 1.02, R * s * 1.02, 1.3))
        k.between((R * c * 1.02, R * s * 1.02, 1.32), (3.5 * c, 3.5 * s, .02), .018, 'rope'); k.between((3.48 * c, 3.48 * s, .28), (3.55 * c, 3.55 * s, -.1), .035, 'iron')
    k.torus(.42, .07, 'iron', (0, 0, 3.6)); k.lathe([(.55, 3.62), (.3, 3.85), (.25, 3.9)], 'copper')
    k.chimney(.17, 1.4, (0, 0, 3.7), 'rusty', 'smoke_0', bands=1)
    with k.at(rz=pi / N):   # вход
        k.box((1.15, .14, 1.75), 'wood', (0, -2.42, 1.0)); k.box((.92, .1, 1.55), 'glow_window', (0, -2.47, .97), bev=0)
        k.add(dict(k='extr', p=[[-.62, 0], [-.1, 0], [-.42, 1.65], [-.62, 1.7]], d=.06), 'canvasR', (0, -2.58, .2), (0, 0, .1)); k.add(dict(k='extr', p=[[.62, 0], [.3, 0], [.46, 1.65], [.62, 1.7]], d=.06), 'canvasR', (0, -2.58, .2), (0, 0, -.1))
        k.box((1.5, .7, .12), 'canvasR', (0, -2.8, 1.98), (.35, 0, 0)); k.box((1.2, .6, .14), 'plank', (0, -3.1, .1))
        k.box((.62, .55, .5), 'plank', (1.55, -2.75, .43), (0, 0, .3)); k.cyl(.26, .7, 'rusty', (-1.45, -2.75, .18)); k.torus(.27, .025, 'iron', (-1.45, -2.75, .65))
        k.cyl(.025, .45, 'iron', (.75, -2.75, 1.65), (pi / 2, 0, 0)); k.lump(.09, .09, .16, 'glow_lamp', (.75, -3.12, 1.45), n=7, nz=0.0); k.mark('light_0', (.75, -3.2, 1.4))
    for i in (1, 4, 6):   # заплаты
        a = TAU * (i + .5) / N
        k.box((.03, .62, .5), 'canvasR' if i == 4 else 'leather', (1.98 * math.cos(a), 1.98 * math.sin(a), 1.75), (0, -.62, a), bev=0)
    for i in range(3):
        a = 1.2 + i * 1.5
        k.lump(1.0, .6, .42, 'snow', (2.95 * math.cos(a), 2.95 * math.sin(a), 0), (0, 0, a + pi / 2))


# ============================================================ 5. БАРАК
@asset('bunkhouse', 'Паровой барак')
def bunkhouse(k):
    W, L = 6.6, 7.6
    k.box((W + .7, L + .7, .5), 'stone', (0, 0, .25), t=.97)
    for s in (-1, 1):
        k.planks(L, 2.1, (s * W / 2, 0, .5), pi / 2)
        k.box((.22, L + .2, .25), 'wood', (s * W / 2, 0, 2.6)); k.box((.24, L + .2, .22), 'wood', (s * W / 2, 0, .6))
        for y in (-2.2, 0, 2.2):
            with k.at((s * (W / 2 + .08), y, 1.0), s * pi / 2): k.archwin(.75, .7, (0, -.1, 0), bars=1)
            k.box((.3, .3, 2.4), 'iron', (s * (W / 2 + .1), y + 1.1, 1.6))
    k.add(dict(k='vault', R=W / 2 + .1, t=.12, L=L + .5, sq=.86), 'plate', (0, 0, 2.65), bev=0)
    for y in (-3.7, -1.85, 0, 1.85, 3.7):
        k.add(dict(k='vault', R=W / 2 + .2, t=.1, L=.26, sq=.86), 'rusty', (0, y, 2.65), bev=0)
        k.rivets([((W / 2 + .3) * math.cos(a), y, 2.65 + (W / 2 + .3) * .86 * math.sin(a), math.cos(a), 0, math.sin(a)) for a in [pi * (i + .5) / 14 for i in range(14)]], .055)
    # торцы
    for s in (-1, 1):
        n = 15
        for i in range(n):
            x = (i + .5) / n * W - W / 2
            h = 2.15 + .86 * math.sqrt(max(0, (W / 2) ** 2 - x * x))
            k.box((W / n * .95, .14 * k.rnd.uniform(.8, 1.3), h), 'plank', (x, s * L / 2, .5 + h / 2), bev=.018)
    y = -L / 2
    k.box((W, .24, .24), 'wood', (0, y - .06, 2.65)); k.box((1.7, .28, 2.4), 'iron', (0, y - .06, 1.7)); k.planks(1.3, 2.1, (0, y - .2, .5), pw=.32, mat='wood')
    for z in (1.0, 2.1): k.box((1.2, .06, .12), 'iron', (0, y - .3, z)); k.rline((-.5, y - .33, z), (.5, y - .33, z), 5, (0, -1, 0), .035)
    k.torus(.08, .02, 'brass', (.45, y - .34, 1.5), (pi / 2, 0, 0))
    k.box((2.4, 1.1, .12), 'plate', (0, y - .6, 3.05), (.25, 0, 0)); k.snow(2.4, 1.0, .2, (0, y - .6, 3.12), (.25, 0, 0))
    k.box((1.9, 1.2, .26), 'stone', (0, y - .8, .13)); k.cyl(.03, .5, 'iron', (1.05, y - .1, 2.5), (pi / 2, 0, 0)); k.lump(.12, .12, .2, 'glow_lamp', (1.05, y - .6, 2.25), n=8, nz=0.0); k.mark('light_0', (1.05, y - .7, 2.2))
    with k.at((0, y - .1, 4.0), rot=(pi / 2, 0, 0)):   # круглое окно
        k.lathe([(.85, 0), (.85, .22), (.66, .26), (.65, .1)], 'brass'); k.cyl(.66, .08, 'glow_window', bev=0); k.rring(.86, .12, 12, .04)
        for i in range(3): k.box((1.3, .06, .07), 'iron', (0, 0, .15), (0, 0, pi * i / 3), bev=.01)
    for sx in (-1, 1): k.archwin(.7, .6, (sx * 2.1, y - .16, 1.25))
    # трубы отопления
    k.pipe([(W / 2 + .5, y + .4, 0), (W / 2 + .5, y + .4, 2.9), (W / 2 + .5, L / 2 - .4, 2.9), (W / 2 + .5, L / 2 - .4, 1.0), (W / 2 - .1, L / 2 - .4, 1.0)], .14, 'copper', f=.4)
    for y2 in (-2, 1.5): k.torus(.17, .05, 'brass', (W / 2 + .5, y2, 2.9), (pi / 2, 0, 0))
    k.valve(.26, (W / 2 + .75, y + .4, 1.5), (0, pi / 2, 0))
    k.chimney(.3, 2.6, (-1.4, 1.9, 4.9), 'iron', 'smoke_0'); k.chimney(.22, 1.9, (1.5, -1.0, 4.9), 'rusty', 'smoke_1', bands=1)
    k.snowv(4.6, 2.9, .24, W / 2 + .26, .86, .15, (0, 1.9, 2.65)); k.snowv(3.4, 2.6, .2, W / 2 + .26, .86, -.45, (0, -2.0, 2.65)); k.snowv(1.8, 1.6, .16, W / 2 + .26, .86, .75, (0, -1.0, 2.65), q=5)
    for s in (-1, 1):
        k.icicles((s * (W / 2 + .2), -L / 2, 2.62), (s * (W / 2 + .2), L / 2, 2.62), 14, .5)
        k.lump(.8, 2.4, .6, 'snow', (s * (W / 2 + .5), s * 1.4, 0)); k.lump(1.3, .7, .45, 'snow', (s * 2.6, y - .4, 0))


# ============================================================ 6. ШАХТА
@asset('mine', 'Шахта «Глубокая»', 2048)
def mine(k):
    H = 13.5
    k.box((10.5, 9.5, .5), 'stone', (0, 0, .25), t=.97)
    # копёр
    top = [(-1.3, -1.2), (1.3, -1.2), (1.3, 1.2), (-1.3, 1.2)]
    bot = [(-2.6, -2.4), (2.6, -2.4), (2.6, 2.4), (-2.6, 2.4)]
    def P(i, t): return (bot[i][0] + (top[i][0] - bot[i][0]) * t, bot[i][1] + (top[i][1] - bot[i][1]) * t, .5 + (H - .5) * t)
    for i in range(4):
        k.beam(P(i, 0), P(i, 1), .42, .42, 'iron'); x, y, z = P(i, 0); k.box((.9, .9, .4), 'stone', (x, y, .65))
        j = (i + 1) % 4
        lv = (.24, .46, .66, .84, 1.0)
        for a in lv: k.beam(P(i, a), P(j, a), .26, .3, 'rusty')
        for a, b in zip(lv[:-1], lv[1:]):
            k.beam(P(i, a), P(j, b), .13, .16, 'iron'); k.beam(P(j, a), P(i, b), .13, .16, 'iron')
    for i in (2, 3):   # подкосы к машинному залу
        x = bot[i][0] * .9
        k.beam((x, 7.0, .5), (top[i][0], 1.2, H - .4), .42, .42, 'iron')
    for t in (.25, .5, .75): k.beam((-2.3 + t, 7.0 - 5.8 * t, .5 + 12.6 * t), (2.3 - t, 7.0 - 5.8 * t, .5 + 12.6 * t), .22, .26, 'rusty')
    k.box((4.2, 3.8, .3), 'plate', (0, 0, H + .1)); k.rline((-1.9, -1.91, H + .1), (1.9, -1.91, H + .1), 12, (0, -1, 0), .06)
    for i in range(10):
        a = i / 9
        for s in (-1, 1): k.cyl(.04, .9, 'brass', (-2 + 4 * a, s * 1.8, H + .2))
    for s in (-1, 1): k.between((-2, s * 1.8, H + 1.1), (2, s * 1.8, H + 1.1), .04, 'brass')
    for i, sx in enumerate((-.75, .75)):   # шкивы
        k.begin(f'spin_wheel{i}', (sx, .2, H + 1.75), (0, pi / 2, 0))
        k.torus(1.5, .16, 'brass'); k.torus(1.32, .07, 'iron'); k.cyl(.3, .5, 'iron', (0, 0, -.25))
        for q in range(8): k.beam((0, 0, 0), (1.45 * math.cos(TAU * q / 8), 1.45 * math.sin(TAU * q / 8), 0), .09, .1, 'iron')
        k.end()
        for s in (-1, 1): k.box((.2, .9, 2.0), 'iron', (sx + s * .42, .2, H + 1.0), ty=.4, t=1)
        k.between((sx, -1.3, H + 1.75), (sx * .55, -.2, 3.0), .035, 'steel'); k.between((sx, 1.6, H + 2.1), (sx, 6.4, 3.4), .035, 'steel')
    k.box((3.4, 3.2, .16), 'plate', (0, 0, H + 4.0), t=.55); k.snow(2.6, 2.4, .35, (0, 0, H + 4.06))
    for sx in (-1, 1):
        for sy in (-1, 1): k.cyl(.07, 2.95, 'iron', (sx * 1.55, sy * 1.45, H + 1.1))
    # ствол и клеть
    k.box((3.4, 3.2, .5), 'iron', (0, 0, .65)); k.box((2.4, 2.2, .1), 'coal', (0, 0, .91), bev=0)
    k.begin('cage', (0, 0, 1.0))
    k.box((1.9, 1.7, .14), 'iron', (0, 0, .07)); k.box((1.9, 1.7, .14), 'iron', (0, 0, 2.5)); k.lathe([(.6, 2.55), (.12, 3.0), (0, 3.0)], 'brass', n=8)
    for sx in (-1, 1):
        for sy in (-1, 1): k.box((.12, .12, 2.4), 'rusty', (sx * .87, sy * .77, 1.3))
        for z in (.6, 1.1, 1.6): k.box((.05, 1.5, .06), 'steel', (sx * .87, 0, z))
    k.lump(.14, .14, .22, 'glow_lamp', (0, 0, 2.2), n=8, nz=0.0); k.lump(.6, .55, .5, 'coal', (0, 0, .15), n=8, nz=.6)
    k.end()
    # машинный зал с котлом
    with k.at((0, 6.4, 0)):
        k.box((8.0, 3.8, .5), 'stone', (0, 0, .25)); k.box((6.4, 3.2, 3.0), 'brick', (0, 0, 2.0))
        for sx in (-1, 1):
            k.box((.5, 3.4, 3.3), 'stone', (sx * 3.2, 0, 2.1)); k.archwin(1.0, 1.0, (sx * 1.9, -1.72, 1.3), bars=2)
        for s in (-1, 1): k.box((7.2, 2.1, .14), 'plate', (0, s * .92, 4.0), (s * -.42, 0, 0)); k.snow(6.4, 1.8, .24, (.2, s * .95, 4.05), (s * -.42, 0, 0))
        k.box((7.3, .3, .2), 'brass', (0, 0, 4.42))
        k.chimney(.55, 5.2, (2.3, .6, 3.8), 'brick', 'smoke_0', cap=False); k.chimney(.3, 3.0, (-2.4, .6, 3.8), 'iron', 'smoke_1')
        k.pipe([(-3.4, 0, 2.6), (-4.3, 0, 2.6), (-4.3, -2.6, 2.6), (-4.3, -2.6, .4)], .22, 'copper', f=.5, flange='brass')
    # эстакада к рельсам
    for i in range(7): k.box((2.6, .3, .16), 'wood', (0, -2.7 - i * .52, .58))
    for sx in (-1, 1): k.box((.12, 4.4, .16), 'steel', (sx * .55, -3.1, .74))
    k.archwin(1.9, 1.9, (0, -2.75, .5), glow='coal', frame='rusty', t=.22, d=.5, bars=0)
    k.cyl(.03, .5, 'iron', (0, -3.2, 3.55), (pi / 2, 0, 0)); k.lump(.13, .13, .2, 'glow_lamp', (0, -3.65, 3.3), n=8, nz=0.0); k.mark('light_2', (0, -3.7, 3.2))
    k.gauge(.4, (0, -2.7, 4.0), (pi / 2, 0, 0))
    for x, y, s in ((-3.9, -2.6, 1.3), (-3.6, -1.3, 1.0), (3.9, -2.9, 1.1)): k.lump(s, s * .9, s * .85, 'coal', (x, y, .45), nz=.45, fq=2.6)
    k.box((.9, .7, .7), 'plank', (3.6, 0, .85), (0, 0, .2)); k.box((.8, .7, .6), 'plank', (3.7, .1, 1.5), (0, 0, -.1)); k.cyl(.35, .9, 'rusty', (4.3, 1.0, .5))
    for i, (x, y) in enumerate(((-4.6, -4.2), (4.6, -4.2))):
        k.cyl(.07, 3.6, 'iron', (x, y, .5)); k.lump(.17, .17, .26, 'glow_lamp', (x, y, 4.1), n=8, nz=0.0); k.lathe([(.4, 0), (.05, .2), (0, .2)], 'brass', (x, y, 4.4)); k.mark(f'light_{i}', (x, y, 4.1))
    k.lump(2.2, 1.0, .7, 'snow', (-4.2, 4.0, .1)); k.lump(1.2, 2.0, .6, 'snow', (5.0, 2.8, .1)); k.icicles((-3.5, 4.4, 3.6), (3.5, 4.4, 3.6), 14, .6)


# ============================================================ 7. МАСТЕРСКАЯ
@asset('workshop', 'Механическая мастерская', 2048)
def workshop(k):
    W, D, H = 9.0, 6.4, 4.0
    k.box((W + .8, D + .8, .4), 'stone', (0, 0, .2), t=.97)
    k.box((W, D, H), 'brick', (0, 0, .4 + H / 2))
    for x in (-W / 2, -1.5, 1.5, W / 2):
        for s in (-1, 1): k.box((.5, .5, H + .3), 'iron', (x, s * D / 2, .4 + H / 2)); k.rivets([(x, s * (D / 2 + .25), .8 + i * .55, 0, s, 0) for i in range(7)], .06)
    for s in (-1, 1): k.box((W + .4, .4, .35), 'iron', (0, s * D / 2, H + .4))
    # шедовая крыша
    for i in range(3):
        x0 = -W / 2 + 3 * i
        k.add(dict(k='extr', p=[[0, 0], [3, 0], [.25, 1.9], [0, 1.9]], d=D), 'plate', (x0, 0, H + .55))
        k.box((.08, D - .5, 1.2), 'glow_window', (x0 - .04, 0, H + 1.45), bev=0)
        for j in range(6): k.box((.12, .1, 1.5), 'iron', (x0 - .07, -D / 2 + .5 + j * (D - 1) / 5, H + 1.4), bev=.01)
        k.box((.4, D + .3, .2), 'brass', (x0 + .1, 0, H + 2.5)); k.snow(2.5, D - .4, .26, (x0 + 1.75, 0, H + 1.5), (0, .604, 0))
    # ворота с заревом горна
    k.archwin(2.4, 1.6, (0, -D / 2 - .22, .4), glow='glow_ember', frame='iron', t=.3, d=.5, bars=0)
    k.box((1.3, .16, 2.7), 'plate', (-2.0, -D / 2 - .45, 1.8)); k.rline((-2.5, -D / 2 - .54, 3.0), (-1.5, -D / 2 - .54, 3.0), 5, (0, -1, 0), .05); k.rline((-2.5, -D / 2 - .54, .7), (-1.5, -D / 2 - .54, .7), 5, (0, -1, 0), .05)
    k.box((5.2, .14, .18), 'steel', (-.2, -D / 2 - .5, 3.42)); k.mark('spark_0', (0, -D / 2 - .7, 1.0))
    # наковальня
    k.cyl(.32, .5, 'wood', (1.7, -D / 2 - 1.6, 0)); k.add(dict(k='extr', p=[[-.25, 0], [.25, 0], [.15, .15], [.2, .28], [.65, .42], [-.45, .42], [-.35, .28], [-.15, .15]], d=.26), 'steel', (1.7, -D / 2 - 1.6, .5)); k.mark('spark_1', (1.7, -D / 2 - 1.6, 1.0))
    # зубчатая передача на фасаде
    y = -D / 2 - .42
    for i, (x, z, R, T) in enumerate(((3.3, 3.05, 1.3, 18), (1.72, 4.2, .72, 10), (3.05, 5.15, .95, 13))):
        k.begin(f'spin_g{i}', (x, y, z), (pi / 2, 0, 0)); k.gear(R, T, .24, ('brass', 'steel', 'copper')[i], sp=6 if R > 1 else 5); k.end()
        k.cyl(.12, .8, 'steel', (x, y - .2, z), (-pi / 2, 0, 0))
    k.archwin(.9, .8, (-3.4, -D / 2 - .1, 1.6), bars=2)
    for s in (-1, 1):
        for y2 in (-1.6, 1.6):
            with k.at((s * (W / 2), y2, 1.5), s * pi / 2): k.archwin(1.1, 1.0, (0, -.12, 0), bars=2)
    k.chimney(.62, 5.6, (3.2, 1.9, H + .6), 'brick', 'smoke_0', cap=False, bands=3); k.chimney(.36, 3.6, (-3.6, 2.0, H + .6), 'iron', 'smoke_1')
    k.pipe([(W / 2 + .1, 0, 3.6), (W / 2 + .8, 0, 3.6), (W / 2 + .8, 0, .3)], .26, 'copper', f=.5, flange='brass'); k.valve(.32, (W / 2 + 1.12, 0, 1.6), (0, pi / 2, 0))
    # кран-балка
    k.box((.35, .35, 3.0), 'iron', (-4.3, -D / 2 - .3, 5.6)); k.beam((-4.3, -D / 2 - .2, 6.7), (-4.3, -D / 2 - 3.0, 6.9), .3, .35, 'rusty'); k.beam((-4.3, -D / 2 - .3, 5.0), (-4.3, -D / 2 - 2.0, 6.7), .16, .18, 'iron')
    k.begin('sway_hook', (-4.3, -D / 2 - 2.7, 6.7)); k.cyl(.03, 2.4, 'steel', (0, 0, -2.4)); k.box((.34, .3, .4), 'brass', (0, 0, -2.5)); k.torus(.17, .045, 'steel', (0, 0, -2.88), (pi / 2, 0, 0)); k.end()
    k.box((1.1, .8, .8), 'plank', (-4.0, -D / 2 - 1.6, .4), (0, 0, .15)); k.cyl(.35, .9, 'rusty', (-2.9, -D / 2 - 1.4, 0)); k.gear(.6, 12, .18, 'rusty', (3.6, -D / 2 - .75, .62), (pi / 2 - .25, 0, 0))
    k.icicles((-W / 2, -D / 2 - .22, H + .3), (W / 2, -D / 2 - .22, H + .3), 18, .45)
    k.lump(1.6, .8, .55, 'snow', (3.6, D / 2 + .5, 0)); k.lump(.8, 2, .5, 'snow', (-W / 2 - .5, .8, 0)); k.mark('light_0', (0, -D / 2 - 1.2, 2.2))


# ============================================================ 8. ТЕПЛИЦА
@asset('greenhouse', 'Паровая оранжерея')
def greenhouse(k):
    R, L = 3.4, 8.0
    k.box((2 * R + .9, L + .9, .4), 'stone', (0, 0, .2), t=.97)
    for s in (-1, 1): k.box((.3, L, 1.1), 'brick', (s * R, 0, .9)); k.box((.4, L + .2, .14), 'copper', (s * R, 0, 1.5))
    for s in (-1, 1): k.box((2 * R, .3, 1.1), 'brick', (0, s * L / 2, .9)); k.box((2 * R + .2, .4, .14), 'copper', (0, s * L / 2, 1.5))
    k.add(dict(k='vault', R=R - .04, t=.05, L=L - .1, sq=.95), 'glass_green', (0, 0, 1.55), bev=0)
    for i in range(7): k.add(dict(k='vault', R=R, t=.12, L=.13, sq=.95), 'iron', (0, -L / 2 + i * L / 6, 1.55), bev=0)
    for i in range(1, 8):
        a = pi * i / 8
        k.box((.09, L, .09), 'copper' if i == 4 else 'iron', ((R + .06) * math.cos(a), 0, 1.55 + (R + .06) * .95 * math.sin(a)), (0, -a, 0), bev=.01)
    for s in (-1, 1):
        n = 9
        k.add(dict(k='extr', p=[[-R + .05, 0]] + [[-(R - .05) * math.cos(pi * i / 14), (R - .05) * .95 * math.sin(pi * i / 14)] for i in range(1, 14)] + [[R - .05, 0]], d=.05), 'glass_green', (0, s * (L / 2 - .05), 1.55), bev=0)
        for i in range(1, n):
            x = -R + 2 * R * i / n; h = .95 * math.sqrt(R * R - x * x)
            k.box((.08, .1, h), 'iron', (x, s * L / 2, 1.55 + h / 2), bev=.01)
        k.box((2 * R - .5, .1, .08), 'iron', (0, s * L / 2, 2.9), bev=.01)
    k.box((1.7, .5, 2.6), 'iron', (0, -L / 2 - .1, 1.6)); k.archwin(1.1, 1.4, (0, -L / 2 - .4, .4), bars=1); k.box((1.8, 1, .25), 'stone', (0, -L / 2 - .9, .12)); k.gauge(.3, (0, -L / 2 - .36, 3.15), (pi / 2, 0, 0))
    # грядки
    for x in (-2.2, 0, 2.2):
        k.box((1.1, L - 1.6, .7), 'wood', (x, .3, .75)); k.box((.95, L - 1.8, .06), 'coal', (x, .3, 1.12), bev=0)
        for j in range(6): k.add(dict(k='leaf', seed=j * 7 + int(x * 10) + 40, c=9, l=.75 if x else 1.05), 'leafm', (x, -2.6 + j * 1.12, 1.1), bev=0)
        k.pipe([(x + .75, -3.4, .7), (x + .75, 3.6, .7)], .07, 'copper')
    # бак и паровая труба
    with k.at((R + 1.1, 1.8, 0)):
        k.lathe([(0, .3), (.85, .35), (.9, .6), (.9, 2.7), (.6, 3.2), (0, 3.3)], 'copper'); k.cyl(1.0, .35, 'stone'); [k.torus(.91, .06, 'brass', (0, 0, z)) for z in (.75, 1.6, 2.6)]; k.rring(.93, 1.6, 16, .04)
        k.pipe([(0, 0, 3.2), (0, 0, 3.7), (-1.9, 0, 3.7)], .14, 'brass'); k.chimney(.2, 1.9, (.45, .3, 2.9), 'iron', 'smoke_0', bands=1); k.gauge(.22, (0, -.9, 2.1), (pi / 2, 0, 0))
    for y in (-2.4, 0, 2.4): k.cyl(.16, .4, 'brass', (0, y, 4.75)); k.lathe([(.32, 0), (.05, .18), (0, .18)], 'copper', (0, y, 5.2))
    k.mark('steam_0', (0, 0, 5.2)); k.mark('light_0', (0, 0, 3))
    k.lump(.8, 2.4, .5, 'snow', (-R - .6, .5, 0)); k.lump(2.2, .8, .5, 'snow', (.8, L / 2 + .6, 0)); k.snowv(2.6, 3.0, .14, R + .12, .95, -.5, (0, 1.4, 1.55)); k.snowv(1.6, 1.7, .12, R + .12, .95, .3, (0, -2.4, 1.55), q=5)


# ============================================================ 9. ЛЕСОПИЛКА
@asset('sawmill', 'Паровая лесопилка')
def sawmill(k):
    W, D = 9.0, 6.0
    k.planks(D, W, (0, 0, .2), 0, pw=.5) if False else None
    for i in range(16): k.box((W / 16 * .95, D, .16), 'plank', (-W / 2 + (i + .5) * W / 16, 0, .32), bev=.02)
    for x in (-W / 2, -W / 6, W / 6, W / 2):
        for s in (-1, 1):
            k.box((.3, .3, 3.6), 'wood', (x, s * (D / 2 - .1), 2.0)); k.box((.4, .4, .3), 'iron', (x, s * (D / 2 - .1), .4))
            k.beam((x, s * (D / 2 - .1), 3.0), (x, s * (D / 2 - 1.0), 3.9), .15, .15, 'wood')
        for s in (-1, 1): k.beam((x, 0, 5.6), (x, s * (D / 2 + .5), 3.6), .2, .24, 'wood')
        k.beam((x, -D / 2, 3.8), (x, D / 2, 3.8), .2, .26, 'wood')
    for s in (-1, 1):
        a = math.atan2(2.0, D / 2 + .5)
        for i in range(12): k.box((W / 11 * .97, 4.15 + k.rnd.uniform(-.15, .15), .1), 'plank' if k.rnd.random() < .7 else 'rusty', (-W / 2 - .15 + (i + .5) * (W + .3) / 12, s * 1.78, 4.72), (-s * a, 0, k.rnd.uniform(-.01, .01)), bev=.015)
        k.snow(5.0, 3.5, .26, (-1.7 if s > 0 else 1.6, s * 1.75, 4.79), (-s * a, 0, 0), q=6); k.snow(2.4, 2.0, .18, (2.8 if s > 0 else -2.9, s * 2.2, 4.42), (-s * a, 0, 0), q=5); k.icicles((-W / 2, s * 3.6, 3.7), (W / 2, s * 3.6, 3.7), 12, .5)
    k.box((W + .5, .3, .14), 'rusty', (0, 0, 5.78))
    # станина и пила
    k.box((7.4, 1.5, .25), 'iron', (0, -.3, 1.2)); [k.box((.3, 1.3, .9), 'iron', (x, -.3, .75)) for x in (-3.3, 0, 3.3)]
    for y in (-.8, .2): k.box((7.4, .1, .12), 'steel', (0, y, 1.38))
    k.begin('spin_saw', (.4, -.32, 1.75), (pi / 2, 0, 0)); k.add(dict(k='gear', R=1.25, T=24, w=.05, d=.14, ri=.5, sp=0), 'steel', bev=0); k.cyl(.3, .16, 'brass', (0, 0, -.08)); k.end()
    k.box((.9, .5, 1.0), 'iron', (.4, .55, 1.6)); k.cyl(.09, 1.5, 'steel', (.4, 1.2, 1.75), (pi / 2, 0, 0))
    k.begin('slide_log', (-1.2, -.3, 1.45)); k.box((3.4, 1.0, .14), 'rusty', (0, 0, 0)); k.cyl(.36, 3.6, 'bark', (-1.8, -.05, .42), (0, pi / 2, 0)); [k.box((.12, 1.0, .5), 'iron', (x, 0, .25)) for x in (-1.2, 1.2)]; k.end()
    # паровая машина
    with k.at((2.6, 1.7, .4)):
        k.lathe([(0, -1.3), (.6, -1.25), (.68, -1.0), (.68, 1.0), (.6, 1.25), (0, 1.3)], 'copper', (0, 0, .95), (0, pi / 2, 0)); [k.torus(.7, .05, 'brass', (x, 0, .95), (0, pi / 2, 0)) for x in (-.8, 0, .8)]
        k.box((2.0, 1.0, .4), 'iron', (0, 0, .2)); k.chimney(.26, 5.2, (.9, 0, 1.5), 'iron', 'smoke_0', bands=3)
        with k.at((-1.32, 0, .85), -pi / 2): k.archwin(.45, .1, (0, 0, 0), glow='glow_ember', t=.08, d=.12, bars=2)
    k.begin('spin_fly', (.4, 1.95, 1.75), (pi / 2, 0, 0)); k.torus(.95, .1, 'iron'); [k.box((1.8, .1, .08), 'brass', rot=(0, 0, pi * i / 3), bev=.01) for i in range(3)]; k.cyl(.16, .3, 'brass', (0, 0, -.15)); k.end()
    # штабеля
    for z in range(3):
        for i in range(4 - z): k.cyl(.33, 3.6, 'bark', (-W / 2 - 1.9, -1.4 + (i + z * .5) * .7, .33 + z * .58), (0, 0, 0) if False else (0, pi / 2 , 0)) if z < 3 else None
    for z in range(5): k.box((2.6, .9, .13), 'plank', (2.4, -D / 2 - .9, .1 + z * .17), (0, 0, k.rnd.uniform(-.04, .04)))
    k.lump(1.1, .9, .5, 'canvas', (.6, -D / 2 - .7, 0), nz=.3); k.cyl(.03, .5, 'iron', (0, -D / 2 + .1, 3.0), (pi / 2, 0, 0)); k.lump(.12, .12, .2, 'glow_lamp', (0, -D / 2 - .4, 2.75), n=8, nz=0.0); k.mark('light_0', (0, -D / 2 - .5, 2.7)); k.mark('spark_0', (.4, -.32, 1.7))
    k.lump(1.7, .8, .5, 'snow', (-2.4, D / 2 + .5, 0))


# ============================================================ 10. МАЯК
@asset('beacon', 'Маяк-прожектор')
def beacon(k):
    H = 11.0
    k.lathe([(2.6, 0), (2.5, .6), (0, .6)], 'stone', n=8)
    def P(i, t, r0=1.9, r1=.85): a = pi / 4 + pi / 2 * i; r = r0 + (r1 - r0) * t; return (r * math.cos(a), r * math.sin(a), .6 + (H - .6) * t)
    lv = (.02, .2, .38, .55, .71, .86, 1)
    for i in range(4):
        k.beam(P(i, 0), P(i, 1), .24, .24, 'iron')
        for a in lv: k.beam(P(i, a), P((i + 1) % 4, a), .14, .16, 'rusty')
        for a, b in zip(lv[:-1], lv[1:]): k.beam(P(i, a), P((i + 1) % 4, b), .08, .1, 'iron')
    k.cyl(.3, H - .6, 'copper', (0, 0, .6)); [k.torus(.32, .07, 'brass', (0, 0, z)) for z in (2.5, 5, 7.5, 10)]
    for z in range(18): k.box((.55, .05, .05), 'steel', (0, -1.55 + .056 * z, 1.0 + z * .56), bev=0)
    for sx in (-1, 1): k.beam((sx * .28, -1.6, .6), (sx * .28, -.6, H), .06, .06, 'iron')
    k.lathe([(.8, H - .6), (1.9, H), (1.95, H + .2), (0, H + .2)], 'plate', n=12); k.rring(1.96, H + .1, 24, .045)
    for i in range(12): a = TAU * i / 12; k.cyl(.035, .9, 'brass', (1.8 * math.cos(a), 1.8 * math.sin(a), H + .2))
    k.torus(1.8, .04, 'brass', (0, 0, H + 1.1), n=12)
    k.begin('yaw_head', (0, 0, H + .2))
    k.cyl(.6, .35, 'iron', (0, 0, 0)); [k.box((.14, .5, 1.5), 'iron', (sx * .88, 0, 1.0), ty=.6, t=1) for sx in (-1, 1)]; k.box((1.9, .5, .16), 'iron', (0, 0, .35))
    k.lathe([(0, -.75), (.45, -.7), (.72, -.4), (.8, .3), (.88, .4), (.88, .62), (.76, .64), (.74, .5)], 'brass', (0, 0, 1.4), (pi / 2 + .22, 0, 0)); k.lathe([(.75, .52), (.4, .64), (0, .68)], 'glow_lamp', (0, 0, 1.4), (pi / 2 + .22, 0, 0))
    for i in range(2): k.box((1.55, .05, .06), 'iron', (0, -.64, 1.27), (.22, pi / 2 * i, 0), bev=0)
    k.cyl(.14, .5, 'rusty', (0, .3, 2.0)); k.cyl(.12, 1.95, 'steel', (-.98, 0, 1.4), (0, pi / 2, 0)); k.mark('beam', (0, -.5, 1.5)) if False else None
    k.end()
    k.mark('light_0', (0, -.7, H + 1.5)); k.chimney(.16, 1.8, (1.2, 1.2, H - .4), 'rusty', 'smoke_0', bands=1) if False else None
    k.box((1.2, .9, 1.0), 'plate', (1.6, 1.4, 1.1), (0, 0, pi / 4)); k.gauge(.22, (1.95, .75, 1.3), (pi / 2, 0, pi / 4)); k.lump(1.4, .7, .5, 'snow', (-1.8, 1.7, 0), (0, 0, pi / 4)); k.icicles((-1.7, -.9, H), (1.7, -.9, H), 8, .5)


# ============================================================ 11. СТОЛОВАЯ-КАЗАН
@asset('canteen', 'Столовая «Казан»')
def canteen(k):
    k.lathe([(4.5, 0), (4.4, .45), (0, .45)], 'stone', n=16)
    k.lathe([(3.7, .45), (3.7, 2.6), (3.5, 2.7)], 'plank', n=20, sa=10)
    for i in range(10):
        a = TAU * i / 10
        with k.at(rz=a):
            k.box((.3, .34, 2.4), 'wood', (0, -3.72, 1.6)); k.box((.4, .3, .3), 'iron', (0, -3.78, 2.6))
            if i not in (0, 9):
                pass
        with k.at(rz=a + TAU / 20):
            if i: k.archwin(.85, .6, (0, -3.78, 1.15), bars=1)
    k.torus(3.78, .1, 'iron', (0, 0, .62)); k.torus(3.85, .14, 'brass', (0, 0, 2.7))
    # крыша - перевёрнутый казан
    k.lathe([(4.3, 2.65), (4.45, 2.8), (4.3, 2.95), (4.15, 3.6), (3.6, 4.6), (2.6, 5.35), (1.2, 5.75), (0, 5.8)], 'copper', sm=1, sa=60)
    k.torus(4.36, .13, 'brass', (0, 0, 2.86)); k.rring(4.18, 3.5, 32, .07); k.rring(3.0, 5.1, 24, .06); k.torus(3.68, .06, 'iron', (0, 0, 4.5))
    for s in (-1, 1): k.pipe([(s * 3.9, -.7, 4.0), (s * 4.7, -.7, 4.4), (s * 4.7, .7, 4.4), (s * 3.9, .7, 4.0)], .16, 'iron', f=.4)
    k.lathe([(1.2, 5.65), (1.2, 6.2), (.9, 6.3), (.9, 6.9), (1.25, 7.0), (.2, 7.6), (0, 7.6)], 'iron'); k.rring(1.22, 5.95, 14, .05); k.lathe([(.18, 7.5), (.26, 7.7), (.18, 7.9), (0, 7.95)], 'brass'); k.mark('steam_0', (0, 0, 7.2))
    k.chimney(.36, 3.4, (2.1, 1.7, 4.4), 'brick', 'smoke_0', cap=False); k.chimney(.24, 2.5, (-2.2, 1.6, 4.4), 'iron', 'smoke_1')
    with k.at(rz=TAU / 20):   # вход
        k.box((2.0, .9, 2.7), 'iron', (0, -3.75, 1.7)); k.box((1.2, .1, 2.0), 'glow_window', (0, -4.2, 1.5), bev=0); k.box((.62, .08, 2.0), 'wood', (-.35, -4.27, 1.5)); k.box((2.4, 1.6, .14), 'copper', (0, -4.4, 3.15), (.2, 0, 0)); k.snow(2.2, 1.2, .18, (0, -4.6, 3.17), (.2, 0, 0))
        k.box((2.2, 1.2, .24), 'stone', (0, -4.9, .12))
        # вывеска - половник и миска
        k.beam((1.1, -4.1, 2.9), (1.1, -5.3, 2.95), .08, .1, 'iron'); k.begin('sway_sign', (1.1, -4.95, 2.86)); [k.cyl(.02, .3, 'steel', (0, y, -.3)) for y in (-.25, .25)]; k.lathe([(0, 0), (.3, .06), (.45, .28), (.38, .28)], 'brass', (0, 0, -.62)); k.lathe([(.38, .25), (0, .3)], 'glow_window', (0, 0, -.62)); k.end(); k.mark('light_0', (0, -4.9, 2.6))
    # полевая кухня рядом
    with k.at((-3.6, -4.1, 0), -.7):
        k.lathe([(.55, .1), (.75, .3), (.8, .8), (.7, .85), (0, .8)], 'iron'); k.lathe([(.68, .82), (0, .86)], 'canvasR'); [k.beam((math.cos(a) * 1.0, math.sin(a) * 1.0, 0), (0, 0, 2.1), .07, .07, 'iron') for a in (0, 2.1, 4.2)]; k.lump(.5, .5, .2, 'glow_ember', (0, 0, 0), n=7); k.mark('steam_1', (0, 0, 1.0))
    k.box((2.0, .5, .1), 'plank', (3.4, -4.6, .5), (0, 0, .6)); [k.cyl(.12, .45, 'wood', (3.4 + dx, -4.6 + dx * .68, 0)) for dx in (-.6, .6)]
    k.lump(2.0, .8, .55, 'snow', (.6, 4.4, 0)); k.lump(.8, 1.6, .5, 'snow', (-4.4, 1.0, 0))
    k.icicles((-3.2, -2.9, 2.62), (-.9, -4.2, 2.62), 5, .5)


# ============================================================ 12. ТЕПЛОВОЙ УЗЕЛ
@asset('heathub', 'Тепловой узел')
def heathub(k):
    k.lathe([(1.7, 0), (1.6, .4), (0, .4)], 'stone', n=8)
    k.lathe([(.9, .4), (.75, .7), (.6, .9), (1.0, 1.3), (1.25, 1.9), (1.0, 2.5), (.5, 2.85), (.42, 3.1)], 'copper', sm=1, sa=60)
    k.torus(1.26, .08, 'brass', (0, 0, 1.9)); k.rring(1.31, 1.9, 20, .045); k.torus(.8, .07, 'iron', (0, 0, .62)); k.torus(.56, .08, 'brass', (0, 0, 2.85))
    for i in range(4):
        with k.at(rz=pi / 2 * i + pi / 4):
            k.archwin(.4, .14, (0, -1.24, 1.55), glow='glow_ember', t=.07, d=.16, bars=2)
        with k.at(rz=pi / 2 * i):
            k.pipe([(0, -.9, 2.3), (0, -1.75, 2.3), (0, -1.75, .3)], .15, 'iron', f=.35, flange='brass'); k.valve(.27, (0, -2.02, 1.35), (pi / 2, 0, 0), 'canvasR' if i % 2 else 'brass')
    k.lathe([(.4, 3.0), (.36, 3.8), (.6, 4.0), (.62, 4.15), (.4, 4.15), (.3, 3.9)], 'iron'); k.lathe([(.4, 4.0), (0, 4.0)], 'glow_ember'); k.lathe([(.75, 4.5), (.08, 4.85), (0, 4.85)], 'brass'); [k.cyl(.035, .5, 'iron', (.52 * math.cos(a), .52 * math.sin(a), 4.1)) for a in (0, 2.1, 4.2)]
    k.gauge(.26, (0, -.78, 2.72), (pi / 2 - .7, 0, 0)); k.mark('steam_0', (0, 0, 4.5)); k.mark('light_0', (0, -1.0, 4.2))


# ============================================================ 13. ВАГОНЕТКА
@asset('cart', 'Вагонетка с углём', 1024)
def cart(k):
    k.add(dict(k='box', s=[1.5, 2.3, 1.0], t=1.22, ty=1.12), 'rusty', (0, 0, 1.15)); k.box((1.9, 2.66, .12), 'iron', (0, 0, 1.68))
    for y in (-.75, 0, .75):
        for s in (-1, 1): k.beam((s * .79, y, .62), (s * .97, y * 1.1, 1.68), .12, .07, 'iron')
    for s in (-1, 1): k.rline((s * .97, -1.2, 1.68), (s * .97, 1.2, 1.68), 9, (s, 0, 0), .04)
    k.box((1.0, 2.5, .2), 'iron', (0, 0, .55)); [k.cyl(.16, .3, 'steel', (sx * .35, s * 1.25, .55), (s * -pi / 2, 0, 0)) for sx in (-1, 1) for s in (-1, 1)]
    k.lump(.82, 1.2, .62, 'coal', (0, 0, 1.6), nz=.5, n=11, fq=3.0)
    for i, y in enumerate((-.7, .7)):
        k.begin(f'spin_axle{i}', (0, y, .34), (0, pi / 2, 0)); k.cyl(.06, 1.3, 'steel', (0, 0, -.65))
        for s in (-1, 1): k.cyl(.33, .1, 'iron', (0, 0, s * .55 - .05)); k.cyl(.38, .04, 'steel', (0, 0, s * .49 - .02)); [k.box((.5, .07, .12), 'brass', (0, 0, s * .55), (0, 0, pi * q / 3), bev=0) for q in range(3)]
        k.end()
    k.cyl(.03, .4, 'iron', (0, -1.3, 1.6)); k.lump(.1, .1, .17, 'glow_lamp', (0, -1.3, 2.0), n=7, nz=0.0); k.mark('light_0', (0, -1.4, 2.0))


# ============================================================ 14. ДИРИЖАБЛЬ
@asset('airship', 'Дирижабль «Стриж»', 2048)
def airship(k):
    prof = [(0, -8.6), (1.1, -8.2), (2.2, -6.6), (2.95, -3.8), (3.2, -.6), (3.05, 2.6), (2.4, 5.6), (1.3, 7.8), (.45, 8.8), (0, 9.0)]
    k.lathe(prof, 'canvas', (0, 0, 5.2), (-pi / 2, 0, 0), sm=1, sa=60)   # нос в -Y
    for (r, z) in prof[1:-1]: k.torus(r * 1.01, .07, 'brass' if abs(z) < 4 else 'iron', (0, z, 5.2), (pi / 2, 0, 0))
    for i in range(10):
        a = TAU * i / 10 + .3
        k.add(dict(k='pipe', p=[[r * 1.005 * math.cos(a), z, 5.2 + r * 1.005 * math.sin(a)] for r, z in prof[1:-1]], r=.045, sm=1), 'iron')
    k.lathe([(0, -.1), (.7, .1), (.95, .6), (.9, .8)], 'copper', (0, -8.7, 5.2), (-pi / 2, 0, 0)); k.add(dict(k='cones', p=[[0, 0, 0, .12, 1.4]]), 'steel', (0, -8.7, 5.2), (-pi / 2, 0, 0), bev=0)
    for i in range(4):   # стабилизаторы
        with k.at((0, 0, 5.2), rot=(0, pi / 2 * i + pi / 4, 0)): k.add(dict(k='mesh', v=[[.9, 5.2, .05], [.4, 8.4, .05], [3.0, 9.2, .02], [3.0, 7.4, .02], [.9, 5.2, -.05], [.4, 8.4, -.05], [3.0, 9.2, -.02], [3.0, 7.4, -.02]], f=[[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]]), 'canvasR'); k.beam((.9, 5.2, 0), (3.0, 7.4, 0), .1, .1, 'brass')
    # гондола
    k.add(dict(k='extr', p=[[-3.4, .9], [-2.9, .2], [-1.8, -.1], [2.4, -.1], [3.2, .5], [3.2, 1.5], [-3.0, 1.5]], d=1.9), 'wood', (0, 0, 0), (0, 0, pi / 2)); k.box((2.1, 6.6, .16), 'copper', (0, -.1, 1.55))
    for s in (-1, 1):
        k.box((.06, 5.4, .1), 'brass', (s * .97, .1, .15)); k.rline((s * 1.05, -3, 1.55), (s * 1.05, 3, 1.55), 14, (s, 0, 0), .04)
        for y in (-1.8, -.6, .6, 1.8):
            with k.at((s * .95, y, .85), rot=(0, s * pi / 2, 0)): k.lathe([(.32, 0), (.32, .09), (.22, .1), (.22, .04)], 'brass'); k.cyl(.23, .05, 'glow_window', bev=0)
        for y in (-2.6, 0, 2.6): k.between((s * .85, y, 1.6), (s * 1.7, y, 2.75), .04, 'iron')
        k.beam((s * .9, 1.4, .9), (s * 2.4, 1.6, 1.2), .14, .2, 'iron')
        k.lathe([(0, -.8), (.28, -.6), (.36, 0), (.3, .55), (.12, .7), (0, .7)], 'copper', (s * 2.4, 1.6, 1.2), (-pi / 2, 0, 0)); k.torus(.36, .04, 'brass', (s * 2.4, 1.6, 1.2), (pi / 2, 0, 0))
        k.begin(f'spin_prop{0 if s < 0 else 1}', (s * 2.4, 2.4, 1.2), (pi / 2, 0, 0))
        for q in range(4): k.add(dict(k='box', s=[.9, .24, .04], t=1.0), 'wood', (.52 * math.cos(pi / 2 * q), .52 * math.sin(pi / 2 * q), 0), (.35, 0, pi / 2 * q), bev=.01)
        k.lathe([(.13, -.1), (.13, .05), (0, .1)], 'brass'); k.end()
    k.archwin(1.1, .2, (0, -3.32, .75), (-.4, 0, 0), bars=2, t=.08, d=.1); k.chimney(.14, 1.0, (.6, 3.2, 1.2), 'rusty', 'smoke_0', bands=1, cap=False)
    k.begin('lamp', (0, -3.1, .1)); k.lathe([(.12, -.1), (.3, .25), (.26, .25)], 'brass', (0, 0, 0), (pi / 2 + .9, 0, 0)); k.lathe([(.26, .22), (0, .26)], 'glow_lamp', (0, 0, 0), (pi / 2 + .9, 0, 0)); k.end()


# ============================================================ 15. СУХОЕ ДЕРЕВО + мелочь
@asset('tree_a', 'Сухая лиственница', 512)
def tree_a(k):
    k.add(dict(k='tree', seed=11, r=.26, h=7.5, lean=.06), 'bark', bev=0); k.lump(.95, .85, .28, 'snow', (.1, 0, -.02))


@asset('tree_b', 'Мёртвый кедр', 512)
def tree_b(k):
    k.add(dict(k='tree', seed=29, r=.32, h=6.0, lean=-.12), 'bark', bev=0); k.lump(1.0, .9, .3, 'snow', (0, .1, -.02))


@asset('lamp', 'Газовый фонарь', 512)
def lamp(k):
    k.lathe([(.34, 0), (.3, .3), (.14, .45), (.09, .7), (.07, 3.3)], 'iron'); k.torus(.11, .035, 'brass', (0, 0, 1.5)); k.torus(.1, .035, 'brass', (0, 0, 3.0))
    k.pipe([(0, 0, 3.2), (0, 0, 3.75), (0, -.75, 3.75), (0, -.75, 3.55)], .045, 'iron', f=.3)
    with k.at((0, -.75, 2.85)):
        k.cyl(.2, .06, 'brass'); k.cyl(.16, .4, 'glow_lamp', (0, 0, .06), r2=.2, n=8, bev=0); k.lathe([(.3, .46), (.12, .66), (.05, .74), (0, .74)], 'copper'); [k.box((.025, .025, .42), 'iron', (.2 * math.cos(a), .2 * math.sin(a), .26), bev=0) for a in (0, pi / 2, pi, 3 * pi / 2)]
    k.pipe([(.13, 0, 0), (.13, 0, 2.6)], .03, 'copper'); k.mark('light_0', (0, -.75, 3.1))


@asset('crates', 'Склад припасов', 512)
def crates(k):
    for x, y, z, s, r in ((0, 0, .5, 1.0, .1), (1.15, .1, .45, .9, -.15), (.5, .1, 1.35, .75, .3), (-.2, 1.1, .4, .8, .5)):
        with k.at((x, y, z), r):
            k.box((s, s, s), 'plank'); [k.box((s * 1.04, s * .12, s * 1.04), 'wood', (0, d * s * .42, 0)) for d in (-1, 1)]; k.box((s * .12, s * 1.05, s * 1.05), 'iron')
    for x, y in ((-1.05, .1), (-.95, -.75)): k.lathe([(.3, 0), (.36, .3), (.37, .5), (.3, .95), (.28, .92), (0, .9)], 'wood', (x, y, 0)); [k.torus(.35, .025, 'iron', (x, y, z)) for z in (.2, .75)]
    k.snow(1.0, 1.0, .14, (0, -.03, 1.0), (0, 0, .1), q=4); k.lump(1.3, .5, .3, 'snow', (.6, .95, 0))


@asset('sled', 'Сани с дровами', 512)
def sled(k):
    for s in (-1, 1):
        k.pipe([(s * .5, 1.2, .08), (s * .5, -1.1, .08), (s * .5, -1.45, .5)], .05, 'iron', f=.3); [k.box((.07, .07, .35), 'wood', (s * .5, y, .28), bev=.01) for y in (-.8, 0, .8)]
    for i in range(4): k.box((.27, 2.3, .06), 'plank', (-.42 + i * .28, 0, .47), bev=.01)
    for z in range(3):
        for i in range(4 - z): k.cyl(.13, 1.7, 'bark', (-.42 + (i + z * .5) * .28, .85, .63 + z * .23), (pi / 2, 0, 0))
    k.beam((-.6, 0, .55), (-.1, 0, 1.25), .04, .06, 'leather'); k.beam((.6, 0, .55), (.1, 0, 1.25), .04, .06, 'leather')


@asset('ice', 'Ледяной торос', 512)
def ice(k):
    r = k.rnd
    for i in range(7):
        a = TAU * i / 7; d = r.uniform(.3, 1.6); h = r.uniform(1.6, 4.6) * (1.3 if i == 0 else 1); w = r.uniform(.6, 1.2)
        k.add(dict(k='cyl', r=w, h=h, r2=w * r.uniform(.15, .5), cap=1, n=5), 'ice', (d * math.cos(a), d * math.sin(a), -.3), (r.uniform(-.35, .35), r.uniform(-.35, .35), r.uniform(0, 6)), bev=.05)
    k.lump(2.4, 2.2, .6, 'snow')


import assets2  # noqa: E402  вторая партия регистрируется сама


def ghost_legs(k):
    """три недостающие ноги шагохода: связанные копии только для исходника, в веб не идут"""
    bpy.context.view_layer.update()
    legs = [(o, o.parent.matrix_local @ o.matrix_local) for o in k.col.objects if o.type == 'MESH' and o.parent.get('node', '').startswith('leg_')]
    for sx, sy in ((-1, 1), (1, -1), (-1, -1)):
        F = Matrix.Diagonal((sx, sy, 1, 1))
        for o, M in legs:
            q = o.copy(); q['ghost'] = 1; k.col.objects.link(q); q.parent = k.root
            q.matrix_local = F @ M


def build(mats, only=None):
    x = y = 0
    keys = list(ASSETS)
    for i, key in enumerate(keys):
        if only and key not in only:
            continue
        title, tex, fn = ASSETS[key]
        col, row = i % 7, i // 7
        k = Kit(key, title, tex, (col * 32, row * 36, 0), mats)
        fn(k)
        if getattr(k, 'ghost_legs', None): ghost_legs(k)
        print('built', key, k.n)
