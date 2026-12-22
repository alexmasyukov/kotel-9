"""Параметрические примитивы. Один и тот же prim умеет строиться в двух уровнях:
'hi'  - исходник (много сегментов, скруглённые заклёпки)
'web' - лёгкая версия для браузера
"""
import bpy, bmesh, math, json, random
from mathutils import Vector, Matrix, Euler, noise

TAU = math.tau


def seg_for(r, level):
    if level == 'hi':
        return int(max(20, min(96, 24 + r * 16)))
    for lim, n in ((.05, 4), (.09, 5), (.2, 6), (.4, 8), (.8, 10), (1.6, 14), (3, 18), (5, 24)):
        if r < lim:
            return n
    return 32


def ring(bm, r, z, n, phase=0.0):
    return [bm.verts.new((r * math.cos(TAU * i / n + phase), r * math.sin(TAU * i / n + phase), z)) for i in range(n)]


def bridge(bm, a, b, closed=True):
    n = len(a)
    for i in range(n if closed else n - 1):
        j = (i + 1) % n
        vs = []
        for v in (a[i], a[j], b[j], b[i]):
            if v not in vs:
                vs.append(v)
        if len(vs) > 2:
            try:
                bm.faces.new(vs)
            except ValueError:
                pass


def catmull(pts, sub):
    if sub <= 1 or len(pts) < 3:
        return pts
    out = []
    P = [Vector(p) for p in pts]
    for i in range(len(P) - 1):
        p0, p1, p2, p3 = P[max(i - 1, 0)], P[i], P[i + 1], P[min(i + 2, len(P) - 1)]
        for k in range(sub):
            t = k / sub
            out.append(.5 * ((2 * p1) + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1])
    return out


# ---------- построители ----------
def b_box(bm, p, lv):
    x, y, z = [s / 2 for s in p['s']]
    t = p.get('t', 1.0)
    ty = p.get('ty', t)
    lo = [bm.verts.new(c) for c in ((-x, -y, -z), (x, -y, -z), (x, y, -z), (-x, y, -z))]
    hi = [bm.verts.new(c) for c in ((-x * t, -y * ty, z), (x * t, -y * ty, z), (x * t, y * ty, z), (-x * t, y * ty, z))]
    bm.faces.new(lo[::-1]); bm.faces.new(hi)
    bridge(bm, lo, hi)


def b_cyl(bm, p, lv):
    n = p.get('n') or seg_for(max(p['r'], p.get('r2', p['r'])), lv)
    a = ring(bm, p['r'], 0, n)
    r2 = p.get('r2', p['r'])
    if r2 < 1e-4:
        t = bm.verts.new((0, 0, p['h']))
        for i in range(n):
            bm.faces.new((a[i], a[(i + 1) % n], t))
    else:
        b = ring(bm, r2, p['h'], n)
        bridge(bm, a, b)
        if p.get('cap', 1):
            bm.faces.new(b)
    if p.get('cap', 1):
        bm.faces.new(a[::-1])


def b_lathe(bm, p, lv):
    prof = [Vector((r, z, 0)) for r, z in p['p']]
    if p.get('sm'):
        prof = catmull(prof, 4 if lv == 'hi' else 1)
    n = p.get('n') or seg_for(max(v.x for v in prof), lv)
    prev = None
    for v in prof:
        cur = [bm.verts.new((0, 0, v.y))] * n if v.x < 1e-4 else ring(bm, v.x, v.y, n)
        if prev:
            bridge(bm, prev, cur)
        prev = cur


def b_torus(bm, p, lv):
    R, r = p['R'], p['r']
    n = p.get('n') or seg_for(R, lv)
    m = 12 if lv == 'hi' else (4 if r < .12 else 6)
    rings = []
    for i in range(n):
        a = TAU * i / n
        rings.append([bm.verts.new(((R + r * math.cos(TAU * j / m)) * math.cos(a), (R + r * math.cos(TAU * j / m)) * math.sin(a), r * math.sin(TAU * j / m))) for j in range(m)])
    for i in range(n):
        bridge(bm, rings[i], rings[(i + 1) % n])


def fillet_path(pts, fr, k):
    P = [Vector(q) for q in pts]
    out = [P[0]]
    for i in range(1, len(P) - 1):
        a, b, c = P[i - 1], P[i], P[i + 1]
        d1, d2 = (a - b), (c - b)
        f = min(fr, d1.length * .49, d2.length * .49)
        s, e = b + d1.normalized() * f, b + d2.normalized() * f
        for j in range(k + 1):
            t = j / k
            out.append(s * (1 - t) ** 2 + b * 2 * t * (1 - t) + e * t * t)
    out.append(P[-1])
    return out


def sweep(bm, path, radii, n, cap=True):
    path = [Vector(q) for q in path]
    prev = None
    first = None
    T0 = (path[1] - path[0]).normalized()
    N = T0.orthogonal().normalized()
    for i, q in enumerate(path):
        T = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)])
        if T.length < 1e-6:
            continue
        T.normalize()
        N = (N - T * N.dot(T)).normalized()
        B = T.cross(N)
        r = radii[i] if isinstance(radii, list) else radii
        cur = [bm.verts.new(q + (N * math.cos(TAU * j / n) + B * math.sin(TAU * j / n)) * r) for j in range(n)]
        if prev:
            bridge(bm, prev, cur)
        else:
            first = cur
        prev = cur
    if cap and first and prev:
        bm.faces.new(first[::-1]); bm.faces.new(prev)


def b_pipe(bm, p, lv):
    n = p.get('n') or seg_for(p['r'], lv)
    if p.get('sm'):
        return sweep(bm, catmull(p['p'], 6 if lv == 'hi' else 1), p['r'], n)
    sweep(bm, fillet_path(p['p'], p.get('f', p['r'] * 2.5), 8 if lv == 'hi' else 2), p['r'], n)


def b_gear(bm, p, lv):
    R, T, w = p['R'], p['T'], p['w'] / 2
    d = p.get('d', R * .14)
    ri = p.get('ri', R * .68)
    pts = []
    for i in range(T):
        for f, r in ((.0, R - d), (.28, R - d), (.38, R), (.68, R), (.78, R - d))[1:]:
            a = TAU * (i + f) / T
            pts.append((r * math.cos(a), r * math.sin(a), a))
    n = len(pts)
    of = [bm.verts.new((x, y, w)) for x, y, a in pts]
    ob = [bm.verts.new((x, y, -w)) for x, y, a in pts]
    inf = [bm.verts.new((ri * math.cos(a), ri * math.sin(a), w)) for x, y, a in pts]
    inb = [bm.verts.new((ri * math.cos(a), ri * math.sin(a), -w)) for x, y, a in pts]
    bridge(bm, ob, of); bridge(bm, of, inf); bridge(bm, inf, inb); bridge(bm, inb, ob)
    hn = 24 if lv == 'hi' else 8
    hr = R * .2
    a, b = ring(bm, hr, -w * 1.5, hn), ring(bm, hr, w * 1.5, hn)
    bridge(bm, a, b); bm.faces.new(b); bm.faces.new(a[::-1])
    for i in range(p.get('sp', 6)):
        a = TAU * i / p.get('sp', 6)
        ca, sa = math.cos(a), math.sin(a)
        hw = R * .07
        vs = []
        for z in (-w * .7, w * .7):
            for r, s in ((hr * .8, -1.3), (ri * 1.03, -1), (ri * 1.03, 1), (hr * .8, 1.3)):
                vs.append(bm.verts.new((ca * r - sa * s * hw, sa * r + ca * s * hw, z)))
        bm.faces.new(vs[:4][::-1]); bm.faces.new(vs[4:]); bridge(bm, vs[:4], vs[4:])


def arch_pts(w, h, k):
    r = w / 2
    pts = [(-r, 0), (-r, h)]
    pts += [(-r * math.cos(math.pi * i / k), h + r * math.sin(math.pi * i / k)) for i in range(1, k)]
    return pts + [(r, h), (r, 0)]


def b_arch(bm, p, lv):
    """рамка-арка в плоскости XZ, фронт -Y"""
    k = 16 if lv == 'hi' else 6
    o, i = arch_pts(p['w'] + 2 * p['t'], p['h'], k), arch_pts(p['w'], p['h'], k)
    y = p['d']
    of, inn = [bm.verts.new((x, 0, z)) for x, z in o], [bm.verts.new((x, 0, z)) for x, z in i]
    ob, ib = [bm.verts.new((x, y, z)) for x, z in o], [bm.verts.new((x, y, z)) for x, z in i]
    for a, b in ((of, inn), (ob, of), (inn, ib)):
        bridge(bm, a, b, False)
    bm.faces.new((of[0], inn[0], ib[0], ob[0])); bm.faces.new((of[-1], ob[-1], ib[-1], inn[-1]))


def b_archfill(bm, p, lv):
    k = 16 if lv == 'hi' else 6
    vs = [bm.verts.new((x, 0, z)) for x, z in arch_pts(p['w'], p['h'], k)]
    bm.faces.new(vs[::-1])


def b_extr(bm, p, lv):
    """многоугольник (x,z), вытянутый по Y на d (центр в 0)"""
    y = p['d'] / 2
    f = [bm.verts.new((x, -y, z)) for x, z in p['p']]
    b = [bm.verts.new((x, y, z)) for x, z in p['p']]
    bm.faces.new(f); bm.faces.new(b[::-1]); bridge(bm, b, f)


def b_vault(bm, p, lv):
    """свод вдоль Y"""
    R, t, L = p['R'], p['t'], p['L'] / 2
    a0, a1 = p.get('a', (0, math.pi))
    k = 40 if lv == 'hi' else p.get('ks', 9)
    m = (24 if lv == 'hi' else 5) if p.get('nz') else 1
    sq = p.get('sq', 1.0)
    outer, inner = [], []
    for j in range(m + 1):
        y = -L + 2 * L * j / m
        ro, ri = [], []
        for i in range(k + 1):
            a = a0 + (a1 - a0) * i / k
            r = R + t
            if p.get('nz'):
                e = min(1, 5 * min(i / k, 1 - i / k)) * min(1, .35 + 5 * min(j / m, 1 - j / m))
                r = R + t * e * (1 + p['nz'] * noise.noise(Vector((a * 2.3, y * .7, R))))
            ro.append(bm.verts.new((r * math.cos(a), y, r * math.sin(a) * sq)))
            ri.append(bm.verts.new((R * math.cos(a), y, R * math.sin(a) * sq)))
        outer.append(ro); inner.append(ri)
    for j in range(m):
        bridge(bm, outer[j + 1], outer[j], False)
        if not p.get('nz'):
            bridge(bm, inner[j], inner[j + 1], False)
        bm.faces.new((outer[j][0], outer[j + 1][0], inner[j + 1][0], inner[j][0]))
        bm.faces.new((outer[j][-1], inner[j][-1], inner[j + 1][-1], outer[j + 1][-1]))
    bridge(bm, inner[0], outer[0], False); bridge(bm, outer[-1], inner[-1], False)


def b_rivets(bm, p, lv):
    s = p['s']
    n, lay = (10, 3) if lv == 'hi' else (4, 1)
    for x, y, z, nx, ny, nz in p['p']:
        N = Vector((nx, ny, nz)).normalized()
        A = N.orthogonal().normalized(); B = N.cross(A)
        o = Vector((x, y, z))
        prev = None
        for l in range(lay):
            f = (math.pi / 2) * l / lay
            cur = [bm.verts.new(o + (A * math.cos(TAU * i / n) + B * math.sin(TAU * i / n)) * s * math.cos(f) + N * s * .75 * math.sin(f)) for i in range(n)]
            if prev:
                bridge(bm, prev, cur)
            prev = cur
        t = bm.verts.new(o + N * s * .75)
        for i in range(n):
            bm.faces.new((prev[i], prev[(i + 1) % n], t))


def b_snow(bm, p, lv):
    """снежная шапка с рваным краем; R - если лежит на своде радиуса R (ось Y)"""
    w, d, h = p['s']
    n, rings = (56, 12) if lv == 'hi' else (p.get('q', 5) * 3, 3)
    sd = p.get('seed', 1) * 3.7
    prev = None
    for l in range(rings + 1):
        t = l / rings                       # 0 край .. 1 центр
        cur = []
        for i in range(n):
            a = TAU * i / n
            c, s_ = math.cos(a), math.sin(a)
            k = (abs(c) ** 4 + abs(s_) ** 4) ** -.25     # суперэллипс
            k *= .84 + .42 * (noise.noise(Vector((c * 1.6 + sd, s_ * 1.6, sd))) + .35 * noise.noise(Vector((c * 5 + sd, s_ * 5, 2))))
            rr = 1 - t ** 1.15
            x, y = c * k * rr * w / 2, s_ * k * rr * d / 2
            z = -.03 if l == 0 else h * min(1, .55 + .5 * t) * (.85 + .6 * noise.noise(Vector((x * .8 + sd, y * .8, sd))))
            if l == rings:
                cur = [bm.verts.new(place_snow(p, 0, 0, h))] * n
                break
            cur.append(bm.verts.new(place_snow(p, x, y, z)))
        if prev:
            bridge(bm, prev, cur)
        prev = cur


def place_snow(p, x, y, z):
    if 'R' not in p:
        return (x, y, z)
    a = math.pi / 2 - x / p['R'] - p.get('a0', 0)
    r = p['R'] + z
    return (r * math.cos(a), y, r * math.sin(a) * p.get('sq', 1))


def b_lump(bm, p, lv):
    """куча/валун: полусфера с шумом"""
    n, m = (40, 14) if lv == 'hi' else (p.get('n', 9), p.get('m', 3))
    sx, sy, sz = p['s']
    sd = p.get('seed', 1) * 5.1
    am = p.get('nz', .35)
    prev = None
    for l in range(m + 1):
        f = (math.pi / 2) * l / m
        if l == m:
            t = bm.verts.new((0, 0, sz))
            for i in range(n):
                bm.faces.new((prev[i], prev[(i + 1) % n], t))
            break
        cur = []
        for i in range(n):
            a = TAU * i / n
            v = Vector((math.cos(a) * math.cos(f), math.sin(a) * math.cos(f), math.sin(f)))
            k = 1 + am * noise.noise(v * p.get('fq', 1.6) + Vector((sd, 0, 0)))
            cur.append(bm.verts.new((v.x * sx * k, v.y * sy * k, v.z * sz * k)))
        if prev:
            bridge(bm, prev, cur)
        prev = cur


def b_cones(bm, p, lv):
    n = 10 if lv == 'hi' else 4
    for x, y, z, r, h in p['p']:
        a = ring(bm, r, 0, n)
        for v in a:
            v.co += Vector((x, y, z))
        t = bm.verts.new((x, y, z - h))
        for i in range(n):
            bm.faces.new((a[(i + 1) % n], a[i], t))


def b_tent(bm, p, lv):
    """шатёр: N рёбер, провисающая ткань, край w -> верх"""
    N = p['N']; R, h0, H, rt = p['R'], p['h0'], p['H'], p['rt']
    k, m = (10, 14) if lv == 'hi' else (2, 4)
    rows = []
    for l in range(m + 1):
        t = l / m
        row = []
        for i in range(N * k):
            f = (i % k) / k
            a = TAU * i / (N * k)
            rib = math.cos(math.pi / N) / math.cos(((a * N / TAU) % 1 - .5) * TAU / N)
            sag = math.sin(math.pi * f) * .16 * math.sin(math.pi * min(1, t * 1.05))
            r = (R + (rt - R) * t) * rib / math.cos(math.pi / N) - sag * R * .55
            z = h0 + (H - h0) * (t ** 1.25) - sag * .5
            row.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
        rows.append(row)
    skirt = []
    for i in range(N * k):
        v = rows[0][i].co
        wob = 1 + .03 * noise.noise(Vector((i * .7, 0, 0)))
        skirt.append(bm.verts.new((v.x * 1.02 * wob, v.y * 1.02 * wob, 0)))
    bridge(bm, skirt, rows[0])
    for l in range(m):
        bridge(bm, rows[l], rows[l + 1])
    bm.faces.new(rows[-1])


def b_tree(bm, p, lv):
    rnd = random.Random(p['seed'])
    maxd = 4 if lv == 'hi' else 2

    def grow(pos, d, r, L, depth):
        k = 5 if depth == 0 else 3
        path, rad = [pos.copy()], [r]
        q = pos.copy(); dr = d.copy()
        kids = []
        for i in range(k):
            dr = (dr + Vector((rnd.uniform(-1, 1), rnd.uniform(-1, 1), rnd.uniform(-.3, .5))) * (.13 if depth == 0 else .3)).normalized()
            q = q + dr * L / k
            path.append(q.copy()); rad.append(max(.012, r * (1 - .8 * (i + 1) / k)))
            nb = (0 if i < 1 else 2 + (rnd.random() < .5)) if depth == 0 else (1 if i < k - 1 or depth < 2 else 0)
            for _ in range(nb):
                a = rnd.uniform(0, TAU)
                s = dr.orthogonal().normalized(); s.rotate(Matrix.Rotation(a, 3, dr))
                kids.append((q.copy(), (s * rnd.uniform(.7, 1.1) + dr * .55 + Vector((0, 0, .1))).normalized(), rad[-1] * .62, L * rnd.uniform(.32, .5) * (1.15 - .4 * i / k)))
        n = (10 if lv == 'hi' else (5 if depth == 0 else 3))
        sweep(bm, path, rad, n, cap=False)
        for kid in kids:
            if depth + 1 <= maxd:
                grow(*kid, depth + 1)
    grow(Vector((0, 0, -.2)), Vector((p.get('lean', .05), 0, 1)).normalized(), p['r'], p['h'], 0)


def b_mesh(bm, p, lv):
    vs = [bm.verts.new(v) for v in p['v']]
    for f in p['f']:
        bm.faces.new([vs[i] for i in f])


def b_rock(bm, p, lv):
    """скальная глыба: икосфера с гранёным шумом; форма одинакова на обоих уровнях"""
    bmesh.ops.create_icosphere(bm, subdivisions=5 if lv == 'hi' else p.get('sub', 2), radius=1)
    sx, sy, sz = p['s']; o = Vector((p['seed'] * 7.3, p['seed'] * 1.9, 0))
    for v in bm.verts:
        d = v.co.normalized()
        k = 1 + .55 * noise.noise(d * 1.5 + o) + .28 * abs(noise.noise(d * 3.1 + o)) - .1
        if lv == 'hi': k += .06 * noise.noise(d * 9 + o)
        c = Vector((d.x * sx * k, d.y * sy * k, d.z * sz * k))
        q = max(sx, sy) * .34   # уступы
        c.z = c.z * .55 + round(c.z / q) * q * .45
        v.co = c


def b_leaf(bm, p, lv):
    """пучок листьев (растения теплицы)"""
    rnd = random.Random(p['seed'])
    for i in range(p['c'] if lv == 'web' else p['c'] * 2):
        a = rnd.uniform(0, TAU); L = p['l'] * rnd.uniform(.6, 1.1); up = rnd.uniform(.5, 1.3)
        d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-d.y, d.x, 0)) * L * .2
        m = d * L * .5 + Vector((0, 0, L * up * .75)); e = d * L + Vector((0, 0, L * up * .55))
        o = bm.verts.new((0, 0, 0)); l, r, t = bm.verts.new(m + s), bm.verts.new(m - s), bm.verts.new(e)
        bm.faces.new((o, r, l)); bm.faces.new((l, r, t))


RECALC = {'rock', 'box', 'cyl', 'gear', 'extr', 'pipe', 'torus'}
SMOOTH_ANGLE = {'rock': 32, 'lathe': 42, 'torus': 80, 'pipe': 70, 'cyl': 50, 'snow': 80, 'lump': 70, 'tent': 28, 'vault': 40, 'rivets': 80, 'tree': 80, 'cones': 80}


def build_mesh(prim, level, name='m', seed=0):
    bm = bmesh.new()
    globals()['b_' + prim['k']](bm, prim, level)
    if prim['k'] in RECALC:
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me); bm.free()
    # gp - локальные координаты с самой длинной осью в X (волокна дерева, ржавчина), rnd - случайность детали
    n = len(me.vertices)
    co = [0.0] * (n * 3)
    me.vertices.foreach_get('co', co)
    ext = [max(co[i::3], default=0) - min(co[i::3], default=0) for i in range(3)]
    order = sorted(range(3), key=lambda i: -ext[i])
    r = random.Random(seed)
    off = [r.uniform(-50, 50) for _ in range(3)]
    gp = [0.0] * (n * 3)
    for a, o in enumerate(order):
        gp[a::3] = [c + off[a] for c in co[o::3]]
    at = me.attributes.new('gp', 'FLOAT_VECTOR', 'POINT'); at.data.foreach_set('vector', gp)
    at = me.attributes.new('rnd', 'FLOAT', 'POINT'); at.data.foreach_set('value', [r.random()] * n)
    for poly in me.polygons:
        poly.use_smooth = True
    me.set_sharp_from_angle(angle=math.radians(prim.get('sa') or SMOOTH_ANGLE.get(prim['k'], 30)))
    return me
