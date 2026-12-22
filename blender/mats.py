"""Процедурные материалы: потёртые кромки, ржавчина в щелях, копоть. Пекутся в атлас при оптимизации."""
import bpy


def hexc(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple((x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4) for x in c) + (1,)


class N:
    def __init__(s, mat):
        s.nt = mat.node_tree; s.nt.nodes.clear()

    def new(s, t, **kw):
        n = s.nt.nodes.new(t)
        ins = kw.pop('ins', {})
        for k, v in kw.items():
            setattr(n, k, v)
        for k, v in ins.items():
            if hasattr(v, 'is_output'):
                s.nt.links.new(v, n.inputs[k])
            else:
                n.inputs[k].default_value = v
        return n

    def math(s, op, a, b=0.0, clamp=False):
        n = s.new('ShaderNodeMath', operation=op, use_clamp=clamp)
        for i, v in enumerate((a, b)):
            if hasattr(v, 'is_output'):
                s.nt.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[0]

    def ramp(s, f, a, b):
        n = s.new('ShaderNodeMapRange', ins={'Value': f, 'From Min': a, 'From Max': b})
        n.clamp = True
        return n.outputs[0]

    def mix(s, f, a, b, mode='MIX'):
        n = s.new('ShaderNodeMix', data_type='RGBA', blend_type=mode)
        for i, v in ((0, f), (6, a), (7, b)):
            if hasattr(v, 'is_output'):
                s.nt.links.new(v, n.inputs[i])
            else:
                n.inputs[i].default_value = v
        return n.outputs[2]

    def noise(s, vec, scale, detail=4, rough=.6, sc=None):
        if sc:
            vec = s.new('ShaderNodeVectorMath', operation='MULTIPLY', ins={0: vec, 1: sc}).outputs[0]
        return s.new('ShaderNodeTexNoise', ins={'Vector': vec, 'Scale': scale, 'Detail': detail, 'Roughness': rough}).outputs[0]


def surface(name, a, b, metal, rough, wear=None, rust=0.0, grain=None, scale=2.2, bump=.25, dirt=.55, rustc='6b3216', bevel=.035, streak=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    n = N(m)
    gp = n.new('ShaderNodeAttribute', attribute_name='gp').outputs['Vector']
    rnd = n.new('ShaderNodeAttribute', attribute_name='rnd').outputs['Fac']
    n1 = n.noise(gp, scale, 5, .65, grain)
    n2 = n.noise(gp, scale * 3.1, 6, .7, grain)
    col = n.mix(n.ramp(n1, .3, .7), hexc(a), hexc(b))
    col = n.mix(1.0, col, n.mix(rnd, (.72, .72, .74, 1), (1.22, 1.2, 1.16, 1)), 'MULTIPLY')
    col = n.mix(n.ramp(n2, .35, .8), col, n.mix(1.0, col, (.62, .6, .6, 1), 'MULTIPLY'))
    met, rou = metal, n.ramp(n2, .1, 1.1)
    rou = n.math('ADD', n.math('MULTIPLY', n.math('SUBTRACT', rou, .5), .35), rough, True)
    ao = n.new('ShaderNodeAmbientOcclusion', samples=8, ins={'Distance': .9}).outputs['AO']
    cav = n.math('SUBTRACT', 1.0, ao, True)
    if rust:
        rm = n.ramp(n.math('ADD', n.noise(gp, scale * .9, 8, .72), n.math('MULTIPLY', cav, .35)), .72 - rust * .3, .8 - rust * .22)
        col = n.mix(rm, col, n.mix(n.ramp(n2, .3, .7), hexc(rustc), hexc('a3572a')))
        met = n.math('MULTIPLY', n.math('SUBTRACT', 1.0, n.math('MULTIPLY', rm, .8)), metal)
        rou = n.math('ADD', rou, n.math('MULTIPLY', rm, .3), True)
    geo = n.new('ShaderNodeNewGeometry')
    bev = n.new('ShaderNodeBevel', samples=6, ins={'Radius': bevel}).outputs[0]
    if wear:
        dt = n.new('ShaderNodeVectorMath', operation='DOT_PRODUCT', ins={0: bev, 1: geo.outputs['Normal']}).outputs['Value']
        w = n.ramp(n.math('ADD', n.math('SUBTRACT', 1.0, dt), n.math('MULTIPLY', n.math('SUBTRACT', n2, .5), .22)), .04, .16)
        col = n.mix(n.math('MULTIPLY', w, .8), col, hexc(wear))
        rou = n.math('SUBTRACT', rou, n.math('MULTIPLY', w, .15), True)
    col = n.mix(n.math('MULTIPLY', n.ramp(cav, .1, .85), dirt), col, hexc('120e0c'))
    if streak:   # потёки сажи сверху вниз (в объектных координатах)
        pos = geo.outputs['Position']
        st = n.ramp(n.noise(pos, 2.4, 4, .6, (1.6, 1.6, .16)), .5, .74)
        col = n.mix(n.math('MULTIPLY', st, streak), col, hexc('1a1512'))
    bmp = n.new('ShaderNodeBump', ins={'Height': n2, 'Strength': bump, 'Distance': .03, 'Normal': bev}).outputs[0]
    bs = n.new('ShaderNodeBsdfPrincipled', ins={'Base Color': col, 'Roughness': rou, 'Metallic': met, 'Normal': bmp})
    n.new('ShaderNodeOutputMaterial', ins={'Surface': bs.outputs[0]})
    m.diffuse_color = hexc(a)
    return m


def glow(name, col, power, base='201008', alpha=1.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name)
    m.use_nodes = True
    n = N(m)
    bs = n.new('ShaderNodeBsdfPrincipled', ins={'Base Color': hexc(base), 'Roughness': .5, 'Emission Color': hexc(col), 'Emission Strength': power, 'Alpha': alpha})
    n.new('ShaderNodeOutputMaterial', ins={'Surface': bs.outputs[0]})
    m['glow'] = 1
    m.diffuse_color = hexc(col)
    return m


def make_all():
    S = surface
    return dict(
        iron=S('iron', '2b2e33', '3d4147', .75, .52, wear='8d9299', rust=.30, streak=.4),
        plate=S('plate', '3a3f45', '54585c', .7, .5, wear='a3a7aa', rust=.42, streak=.5),
        rusty=S('rusty', '5a3320', '7a4526', .45, .78, wear='8a7f78', rust=.62),
        brass=S('brass', '9c7430', 'c2974a', .9, .34, wear='f0d08a', rust=.12, rustc='3e4a35', dirt=.7),
        copper=S('copper', '8a4427', 'b0623a', .85, .38, wear='eeaa7c', rust=.24, rustc='3b6a5b', dirt=.7, streak=.35),
        steel=S('steel', '7b8087', '9aa0a6', .9, .34, wear='d5d8da', rust=.12),
        wood=S('wood', '4a3524', '6b4d33', 0, .82, wear='a08562', grain=(.35, 5, 5), scale=1.6, bump=.5),
        plank=S('plank', '5c4836', '86694a', 0, .85, wear='b59a77', grain=(.3, 4, 4), scale=1.8, bump=.5, streak=.25),
        canvas=S('canvas', '8b7c62', 'a8977a', 0, .95, wear='c6b698', scale=1.1, bump=.35, dirt=.8, streak=.35),
        canvasR=S('canvasR', '7c3328', '95473a', 0, .95, wear='b87a68', scale=1.1, bump=.35, dirt=.8, streak=.3),
        brick=S('brick', '5b3a30', '78493a', 0, .9, wear='9c7060', scale=3.5, bump=.5, streak=.5),
        stone=S('stone', '4b4e52', '6a6c6e', 0, .9, wear='8f9294', scale=1.4, bump=.6, bevel=.06),
        rock=S('rock', '22252a', '3d4149', 0, .92, wear='6a7079', scale=.55, bump=1.0, dirt=.75, bevel=.1),
        coal=S('coal', '0f1013', '1f2024', .1, .55, scale=4, bump=.9),
        snow=S('snow', 'dfe8f2', 'f4f8fc', 0, .8, scale=1.0, bump=.25, dirt=.12, bevel=.12),
        ice=S('ice', '9fc4dc', 'd3e8f3', 0, .16, scale=1.4, bump=.3, dirt=.2),
        coat=S('coat', 'b9b2a6', 'd8d1c4', 0, .95, scale=5, bump=.4, dirt=.75, bevel=.02),
        leather=S('leather', '33241a', '4c3525', 0, .7, wear='7a5c43', scale=5, bump=.4, bevel=.015),
        fur=S('fur', '6b5a48', '9a856c', 0, 1, scale=9, bump=1.0, bevel=.03),
        skin=S('skin', 'b98468', 'cf9a7c', 0, .7, scale=4, bump=.1, dirt=.4, bevel=.02),
        bark=S('bark', '2c2623', '4b423b', 0, .95, grain=(.4, 4, 4), scale=2.5, bump=.9),
        leafm=S('leafm', '2f5a22', '5c8a36', 0, .7, scale=3, bump=.2),
        rope=S('rope', '6e5c41', '8d7853', 0, 1, scale=9, bump=.4),
        glow_window=glow('glow_window', 'ffb45a', 5),
        glow_ember=glow('glow_ember', 'ff5a14', 9),
        glow_lamp=glow('glow_lamp', 'ffd9a0', 12),
        glow_eye=glow('glow_eye', 'ffb020', 12),
        glass_green=glow('glass_green', 'b7d86a', .7, base='6a8f86', alpha=.2),
    )
