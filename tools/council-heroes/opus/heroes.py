"""Per-hero recipes for the Opus seat. Each recipe kitbashes real KayKit Rig_Medium parts (recoloured through
region rules) and adds bespoke sculpted low-poly geometry + raycast-projected neon trims."""
import math, json, os
from mathutils import Vector, Matrix
import heroforge as hf

H_ = {'head': 1.0}
EYE = '#14171b'


def X(lo=None, hi=None):
    return lambda c, n: (lo is None or abs(c.x) >= lo) and (hi is None or abs(c.x) < hi)


def Y(lo=None, hi=None):
    return lambda c, n: (lo is None or c.y >= lo) and (hi is None or c.y < hi)


def Z(lo=None, hi=None):
    return lambda c, n: (lo is None or c.z >= lo) and (hi is None or c.z < hi)


def AND(*ps):
    return lambda c, n: all(p(c, n) for p in ps)


def OR(*ps):
    return lambda c, n: any(p(c, n) for p in ps)


def bare_arms(H, glove='glove', cuff='NEON', band='skin', studs='glove'):
    """Barbarian arms = clean bare stylised arms with smooth KayKit wrist wraps & full solid gloves (zero jagged slicing)."""
    H.part('barbarian', ['_ArmLeft', '_ArmRight'], [
        ('#f5bc97', 'skin'),
        ('#985741', glove, X(0.58)),
        ('#985741', band),
        ('#8e8883', glove),
        ('#adafae', cuff),
        ('#818b90', studs)], glove)


def drop_chest_badges(H, body_parts):
    """Remove Protagonist A/B's floating lapel pin badges (strictly x < -0.15) while preserving the symmetric inner jacket lining at x = ±0.136."""
    H.drop_islands(body_parts, lambda c, n: c.x < -0.15 and c.y < -0.20 and 0.88 <= c.z <= 1.12, max_faces=48)


def sneaker_legs(H, src, pants, sock, upper, white='white', stripe='NEON', sole='NEON', shorts=None, knee=None):
    """Protagonist A/B legs: shorts, knee, sock, chunky sneaker (white shell + coloured upper), glowing sole."""
    shorts = shorts or pants
    knee = knee or pants
    if src == 'protagonist-b':
        rules = [('#d4dbde', sole, Z(None, 0.028)), ('#d4dbde', white, Z(None, 0.125)), ('#d4dbde', sock),
                 ('#4c6b82', shorts), ('#f5bc97', knee), ('#8c619f', upper), ('#f1a54f', stripe)]
    else:
        rules = [('#d4dbde', sole, Z(None, 0.028)), ('#d4dbde', white, Z(None, 0.125)), ('#d4dbde', sock),
                 ('#629fcf', shorts), ('#f5bc97', knee), ('#ff6a9d', upper), ('#f1a54f', stripe)]
    H.part(src, ['_LegLeft', '_LegRight'], rules, pants)


def spikes(H, specs, role='hair', sides=5, w=H_, aspect=1.0, power=0.9):
    for s in specs:
        pts, r = s[0], s[1]
        H.geo.lock(pts, r, s[2] if len(s) > 2 else role, w, sides=sides, aspect=aspect, segs=10, power=power)


def V3(*a):
    return Vector(a)


def both(fn):
    """Run a decal/geometry callback for sx = +1 and -1 (left / right)."""
    for sx in (1, -1): fn(sx)


# ================================================================================================ TITAN
def titan():
    H = hf.Hero('titan', {
        'skin': '#6f4330', 'hair': '#1f1916', 'eye': EYE, 'dark': '#30333b', 'dark2': '#1f2228', 'white': '#e9ecef',
        'grey': '#8e959e', 'gold': '#f2b233', 'disc': '#1c1f26', 'glove': '#24262c'}, '#ffb000')
    H.part('hiker', ['_Head'], [('#a65734', 'hair'), ('#f5bc97', 'skin'), ('#12181a', 'eye')], 'skin')
    tb = H.part('protagonist-b', ['_Body'], [('#f1a54f', 'dark'), ('#8c619f', 'gold'), ('#4c6b82', 'dark2'), ('#dee4e8', 'white'),
                                             ('#f5bc97', 'skin'), ('*', 'white', Y(None, -0.2)), ('*', 'dark')], 'dark')
    drop_chest_badges(H, tb)
    bare_arms(H, glove='glove', cuff='gold', band='white', studs='gold')
    sneaker_legs(H, 'protagonist-b', pants='dark2', sock='dark2', upper='grey', stripe='gold', sole='NEON')
    H.join_parts(bulk={'chest': 1.08, 'spine': 1.06, 'hips': 1.03, 'upperarm': 1.14, 'lowerarm': 1.1, 'upperleg': 1.06})
    H.visor(z0=1.53, z1=1.70)
    g = H.geo
    # gold stripes on the jersey + shoulder chevrons
    both(lambda sx: g.decal([(sx * 0.255, 1.16), (sx * 0.255, 0.72)], 'front', 0.03))
    both(lambda sx: g.decal([(sx * 0.205, 1.16), (sx * 0.205, 0.72)], 'front', 0.018))
    # top-knot: gold band + chunky dread puffs bursting upward
    top = V3(0, 0.1, 2.1)
    g.cylinder(top + V3(0, 0, 0.08), (0, 0.15, 1), 0.15, 0.12, 10, 'gold', H_, r2=0.135)
    g.torus(top + V3(0, 0.005, 0.08), (0, 0.15, 1), 0.155, 0.016, 16, 5, 'NEON', H_)
    locks = []
    for k in range(10):
        a = 2 * math.pi * k / 10 + 0.3
        d = V3(math.cos(a), math.sin(a) * 0.85 + 0.2, 0)
        ln = 0.36 + 0.07 * ((k * 5) % 3)
        base = top + V3(0, 0.02, 0.15)
        locks.append(([base, base + d * ln * 0.35 + V3(0, 0, ln * 0.7), base + d * ln * 0.95 + V3(0, 0, ln * 0.55)], 0.1))
    for k in range(5):
        a = 2 * math.pi * k / 5 + 0.6
        d = V3(math.cos(a) * 0.3, math.sin(a) * 0.3 + 0.1, 1)
        base = top + V3(0, 0, 0.15)
        locks.append(([base, base + d * 0.24, base + d * 0.44 + V3(0, 0.06, 0)], 0.095))
    spikes(H, locks, 'hair', sides=6)
    return H


# ================================================================================================ PULSE
def pulse():
    H = hf.Hero('pulse', {
        'skin': '#d99a6c', 'hair': '#ff4aa8', 'hair2': '#d8307f', 'eye': EYE, 'dark': '#2b2d36', 'dark2': '#1d1f26',
        'white': '#f1f2f5', 'grey': '#9aa0aa', 'glove': '#23252c', 'pink': '#ec4fa0', 'disc': '#1c1f26'}, '#ff2aa8')
    # Unique feminine KayKit face from MagicalGirl (cute upturned smile + eyelashes + slim eyebrows only)
    # with Protagonist B's sleek hair cap (stripping Protagonist B's bulky duplicate front brows/bangs above the visor!)
    H.part('magicalgirl', ['_Head'], [
        ('#f5bc97', 'skin'), ('#13191b', 'eye'),
        ('#f1a650', 'hair2', AND(Y(None, -0.38), Z(1.69, 1.79), X(0.08, 0.28))),
    ], 'DEL')
    H.part('protagonist-b', ['_Head'], [
        ('#2373b3', 'DEL', AND(Y(None, -0.32), Z(None, 1.86))),
        ('#2373b3', 'hair'),
    ], 'DEL')
    pb = H.part('protagonist-a', ['_Body'], [('#ff6a9d', 'dark'), ('#d4dbde', 'pink', Z(0.62)), ('#d4dbde', 'dark2'), ('#f9d175', 'dark2'),
                                             ('#629fcf', 'dark'), ('#f5bc97', 'skin'), ('*', 'dark2')], 'dark2')
    drop_chest_badges(H, pb)
    bare_arms(H, glove='glove', cuff='NEON', band='skin', studs='grey')
    sneaker_legs(H, 'protagonist-a', pants='dark', sock='dark', upper='dark2', stripe='NEON', sole='NEON', white='white')
    H.join_parts()
    H.visor(z0=1.52, z1=1.69)
    g = H.geo
    # Crisp V-chevron tucked strictly inside the inner crop top (never leaking onto the outer jacket lapels!)
    g.decal([(-0.075, 1.01), (0, 0.90), (0.075, 1.01)], 'front', 0.025)
    both(lambda sx: g.decal([(-0.02, 0.5), (-0.02, 0.06)], 'left' if sx > 0 else 'right', 0.026))
    # headphones: chunky white cups with glowing rings + band over the crown
    for sx in (1, -1):
        c = V3(sx * 0.535, 0.0, 1.62)
        g.cylinder(c, (sx, 0, 0), 0.15, 0.12, 12, 'white', H_, r2=0.13)
        g.torus(c + V3(sx * 0.065, 0, 0), (sx, 0, 0), 0.105, 0.022, 16, 6, 'NEON', H_)
        g.cylinder(c + V3(sx * 0.07, 0, 0), (sx, 0, 0), 0.07, 0.02, 12, 'grey', H_)
    g.lock([V3(0.52, -0.02, 1.7), V3(0.5, -0.04, 2.0), V3(0.28, -0.06, 2.2), V3(0, -0.07, 2.26), V3(-0.28, -0.06, 2.2),
            V3(-0.5, -0.04, 2.0), V3(-0.52, -0.02, 1.7)], 0.045, 'white', H_, r1=0.045, sides=6, aspect=0.6, segs=24)
    # spiky high tuft
    base = V3(0, 0.14, 2.12)
    g.cylinder(base + V3(0, 0, 0.07), (0, 0.2, 1), 0.12, 0.09, 10, 'pink', H_)
    sp = []
    for k in range(11):
        a = 2 * math.pi * k / 11
        d = V3(math.cos(a), math.sin(a) * 0.8 + 0.25, 0)
        ln = 0.36 + 0.07 * (k % 3)
        b = base + V3(0, 0, 0.12)
        sp.append(([b, b + d * ln * 0.35 + V3(0, 0, ln * 0.55), b + d * ln * 1.1 + V3(0, 0, ln * 0.32)], 0.1, 'hair' if k % 2 else 'hair2'))
    for k in range(4):
        b = base + V3(0, 0, 0.12)
        sp.append(([b, b + V3((k - 1.5) * 0.07, 0.04, 0.2), b + V3((k - 1.5) * 0.15, 0.12, 0.36)], 0.095))
    spikes(H, sp, 'hair', sides=5)
    return H


# ================================================================================================ SHADE
def shade():
    H = hf.Hero('shade', {
        'skin': '#f5d2bd', 'hair': '#1f3d72', 'hair_hi': '#2fc8e8', 'eye': EYE, 'hood': '#e9edf1', 'hood2': '#c3cbd5',
        'suit': '#1c2540', 'suit2': '#2b3550', 'glove': '#181b23', 'white': '#eef1f4', 'disc': '#1a1f2a', 'dark': '#262a33'}, '#1fd6ff')
    H.part('rogue-hooded', ['_Head'], [('#008353', 'NEON', AND(Y(None, -0.36), lambda c, n: n.y < -0.25)), ('#008353', 'hood'),
                                       ('#985741', 'hair_hi', OR(X(0.06, 0.1), X(0.21, 0.25))), ('#985741', 'hair'),
                                       ('#f5bc97', 'skin'), ('#12181a', 'eye')], 'hood')
    H.part('rogue-hooded', ['_Body'], [('#008353', 'hood'), ('#086153', 'suit'), ('#b16f51', 'suit2'), ('#985741', 'glove'),
                                       ('#818b90', 'white'), ('#6a5c52', 'suit')], 'suit')
    H.part('rogue-hooded', ['_ArmLeft', '_ArmRight'], [('#086153', 'suit'), ('#b16f51', 'hood2'), ('#985741', 'glove'), ('#008353', 'NEON'),
                                                       ('#f5bc97', 'skin'), ('#818b90', 'white')], 'suit')
    H.part('rogue-hooded', ['_LegLeft', '_LegRight'], [('#985741', 'NEON', Z(None, 0.026)), ('#985741', 'suit2'), ('#6a5c52', 'suit')], 'suit')
    H.join_parts()
    g = H.geo
    # circuit lines on the bodysuit
    both(lambda sx: g.decal([(sx * 0.07, 0.9), (sx * 0.07, 0.78), (sx * 0.16, 0.7), (sx * 0.16, 0.52)], 'front', 0.022))
    both(lambda sx: g.decal([(0.0, 0.34), (0.0, 0.2), (-0.05, 0.14), (-0.05, 0.05)], 'left' if sx > 0 else 'right', 0.024))
    # bob locks framing the face inside the hood
    for sx in (1, -1):
        g.lock([V3(sx * 0.33, -0.3, 1.95), V3(sx * 0.39, -0.36, 1.7), V3(sx * 0.37, -0.38, 1.42), V3(sx * 0.3, -0.36, 1.32)], 0.075,
               'hair', H_, sides=5, aspect=0.55, segs=10, up=(sx, 0, 0))
        g.lock([V3(sx * 0.27, -0.36, 1.92), V3(sx * 0.33, -0.41, 1.66), V3(sx * 0.3, -0.42, 1.44)], 0.04,
               'hair_hi', H_, sides=4, aspect=0.6, segs=8, up=(sx, 0, 0))
    return H


# ================================================================================================ STRIKER
def striker():
    H = hf.Hero('striker', {
        'skin': '#eab38c', 'hair': '#7c4424', 'hair2': '#9c5932', 'eye': EYE, 'white': '#eef1f4', 'silver': '#b8c2cc',
        'dark': '#2b2f37', 'dark2': '#1c1f25', 'glove': '#22252b'}, '#14e6ff')
    # Unique confident athletic KayKit face from Driver (wide grin + bold brows + closed 360-degree skull!)
    H.part('driver', ['_Head'], [
        ('#f5bd98', 'skin'), ('#13191b', 'eye'),
        ('#995842', 'hair', AND(Y(None, -0.34), Z(None, 1.84))),
        ('#995842', 'hair', Z(None, 1.72)),
    ], 'DEL')
    # Genuine sculpted KayKit chunky spiky hair from Paladin_Head, dynamically swept like the reference hero!
    hp = H.part('paladin', ['_Head'], [('#5f4841', 'hair')], 'DEL')
    for o in hp:
        for v in o.data.vertices:
            c = v.co
            lift = max(0.0, (c.z - 1.82) / 0.50)
            nape_drop = 0.06 * max(0.0, (c.y - 0.12) / 0.35) * max(0.0, (1.78 - c.z) / 0.25)
            v.co = Vector((
                c.x * 1.05 - 0.14 * (lift ** 1.35),
                c.y * 1.03 + 0.06 * (lift ** 1.4),
                1.74 + (c.z - 1.74) * 1.12 - nape_drop,
            ))
        o.data.update()
    sb = H.part('protagonist-b', ['_Body'], [('#f1a54f', 'white'), ('#8c619f', 'NEON'), ('#4c6b82', 'dark'), ('#dee4e8', 'dark'),
                                             ('#f5bc97', 'skin'), ('*', 'dark', Y(None, -0.2)), ('*', 'white')], 'white')
    drop_chest_badges(H, sb)
    bare_arms(H, glove='glove', cuff='NEON', band='dark', studs='silver')
    sneaker_legs(H, 'protagonist-b', pants='dark2', sock='dark2', upper='dark', stripe='NEON', sole='NEON', shorts='dark')
    H.part('combatmech', ['_ShoulderLeft', '_ShoulderRight'], [('#c6d9e3', 'NEON'), ('*', 'silver')], 'silver')
    H.join_parts()
    H.visor(z0=1.52, z1=1.70, offset=0.034)
    g = H.geo
    # Solid chestnut inner skull core sealing Paladin's outer hair shell from every angle (zero backface holes!)
    g.cylinder((0.0, 0.02, 1.80), (0, 0, 1), 0.39, 0.36, 18, 'hair', H_, r2=0.35, smooth=True)
    both(lambda sx: g.decal([(-0.03, 0.58), (-0.03, 0.44), (0.04, 0.37), (0.04, 0.27)], 'left' if sx > 0 else 'right', 0.03))
    return H


# ================================================================================================ BLAZE
def blaze():
    H = hf.Hero('blaze', {
        'skin': '#efb48a', 'hair': '#ff6a1c', 'hair2': '#ff9a2e', 'eye': EYE, 'teeth': '#ffffff', 'dark': '#2b2d35',
        'dark2': '#1d1f25', 'white': '#f0f2f5', 'grey': '#b9bfc7', 'glove': '#23252b'}, '#ff6a00')
    # Unique beaming open-tooth cheering smile + eyelashes + clean slim eyebrows from Helper A (ear tips rounded cleanly!)
    bh = H.part('helper-a', ['_Head'], [
        ('#f5bc97', 'skin'), ('#13191b', 'eye'), ('#e7cdb3', 'teeth'),
        ('#f1a650', 'hair2', AND(Y(None, -0.38), Z(1.69, 1.79), X(0.08, 0.28))),
    ], 'DEL')
    for o in bh:
        for v in o.data.vertices:
            if abs(v.co.x) > 0.46:
                v.co.x = math.copysign(0.46 + (abs(v.co.x) - 0.46) * 0.25, v.co.x)
        o.data.update()
    H.part('protagonist-b', ['_Head'], [
        ('#2373b3', 'DEL', AND(Y(None, -0.32), Z(None, 1.86))),
        ('#2373b3', 'hair'),
    ], 'DEL')
    bb = H.part('protagonist-a', ['_Body'], [('#ff6a9d', 'dark'), ('#d4dbde', 'grey', Z(0.62)), ('#d4dbde', 'dark'), ('#f9d175', 'dark2'),
                                             ('#629fcf', 'dark'), ('#f5bc97', 'skin'), ('*', 'dark2')], 'dark2')
    drop_chest_badges(H, bb)
    bare_arms(H, glove='glove', cuff='NEON', band='white', studs='grey')
    sneaker_legs(H, 'protagonist-a', pants='skin', sock='white', upper='dark', stripe='NEON', sole='NEON', shorts='dark')
    H.join_parts()
    H.visor(z0=1.53, z1=1.70)
    g = H.geo
    # Solid inner head & hair core sealing Helper A's open back/top skull cleanly (safely behind the face/smile!)
    g.cylinder((0.0, 0.02, 1.52), (0, 0, 1), 0.35, 0.44, 20, 'skin', H_, r2=0.38, smooth=True)
    g.cylinder((0.0, 0.02, 1.80), (0, 0, 1), 0.40, 0.34, 20, 'hair', H_, r2=0.35, smooth=True)
    # Crisp orange X tucked cleanly inside the inner crop top (never crossing onto the outer jacket)
    g.decal([(-0.08, 1.02), (0.08, 0.87)], 'front', 0.028)
    g.decal([(0.08, 1.02), (-0.08, 0.87)], 'front', 0.028)
    # huge spiky high side-ponytail flaring up and out to her right (-X)
    base = V3(-0.2, 0.16, 2.08)
    g.cylinder(base + V3(-0.02, 0, 0.06), (-0.45, 0.25, 1), 0.13, 0.1, 10, 'dark', H_)
    g.torus(base + V3(-0.02, 0, 0.06), (-0.45, 0.25, 1), 0.135, 0.016, 16, 5, 'NEON', H_)
    pony = []
    dirs = ((-0.45, 0.15, 1.0, 0.72), (-0.85, 0.15, 0.75, 0.8), (-0.65, 0.55, 0.8, 0.7), (-1.0, 0.35, 0.3, 0.74),
            (-0.4, 0.75, 0.6, 0.62), (-0.85, -0.2, 0.55, 0.66), (-0.15, 0.4, 1.0, 0.58), (-1.0, 0.5, -0.15, 0.62),
            (-0.7, 0.3, 1.0, 0.82), (-0.55, -0.1, 0.95, 0.6), (-0.95, 0.0, 0.05, 0.55))
    for k, (dx, dy, dz, ln) in enumerate(dirs):
        d = V3(dx, dy, dz).normalized()
        b = base + V3(-0.04, 0, 0.12)
        mid = b + V3(-0.05, 0.02, 0.2) + d * ln * 0.3
        tip = b + d * ln + V3(0, 0, 0.18 - 0.1 * (k % 3))
        pony.append(([b, mid, tip], 0.12, 'hair' if k % 2 else 'hair2'))
    spikes(H, pony, 'hair', sides=5)
    # spiky bangs
    bang = []
    for x in (-0.26, -0.08, 0.1, 0.27):
        b = V3(x, -0.3, 2.06)
        bang.append(([b, b + V3(0.04, -0.12, -0.02), b + V3(0.09, -0.24, -0.15)], 0.08))
    spikes(H, bang, 'hair', sides=4)
    return H


# ================================================================================================ VOLT
def volt():
    H = hf.Hero('volt', {
        'skin': '#f4cfb2', 'hair': '#e8edf2', 'hair2': '#c3cbd6', 'eye': EYE, 'cap': '#2b2e36', 'capw': '#eef1f4',
        'dark': '#2a2d35', 'dark2': '#1c1e24', 'white': '#eef1f4', 'glove': '#22252b', 'lime': '#7fd31c', 'disc': '#1b1e24'}, '#6dff1a')
    # Trim protagonist-b's upper hair cleanly below protagonist-a's cap rim (back rim drops to z=1.635, sides to 1.652)
    H.part('protagonist-b', ['_Head'], [('#2373b3', 'DEL', Z(1.66)), ('#2373b3', 'hair'), ('#f5bc97', 'skin'), ('#12181a', 'eye')], 'DEL')
    H.part('protagonist-a', ['_Head'], [('#d4dbde', 'capw'), ('#629fcf', 'cap'), ('#ff6a9d', 'cap'), ('#fbb23c', 'lime'),
                                        ('#242424', 'lime'), ('#eea73a', 'lime'), ('#c58d35', 'lime'), ('#4c3e28', 'lime')], 'DEL')
    vb = H.part('protagonist-b', ['_Body'], [('#f1a54f', 'dark'), ('#8c619f', 'NEON'), ('#4c6b82', 'dark2'), ('#dee4e8', 'white'),
                                             ('#f5bc97', 'skin'), ('*', 'white', Y(None, -0.2)), ('*', 'dark')], 'dark')
    drop_chest_badges(H, vb)
    # Clean full dark gloves on Helper A arms (zero jagged X-coordinate slicing!)
    H.part('helper-a', ['_ArmLeft', '_ArmRight'], [('#008353', 'white'), ('#e7cdb3', 'dark'), ('#f5bc97', 'glove')], 'glove')
    H.part('actionfigure', ['_LegLeft', '_LegRight'], [('#676c0c', 'dark'), ('#12181a', 'NEON', Z(None, 0.026)), ('#12181a', 'white', Z(None, 0.11)),
                                                       ('#12181a', 'dark2'), ('#808a8f', 'NEON')], 'dark')
    H.join_parts()
    H.visor(z0=1.52, z1=1.69)
    g = H.geo
    # Solid silver-hair inner skull seal tucked inside the cap rim so ZERO gap is ever visible under the back of the hat!
    g.cylinder((0.0, 0.02, 1.73), (0, 0, 1), 0.415, 0.34, 22, 'hair', H_, r2=0.38, smooth=True)
    g.decal([(-0.13, 2.14), (0, 2.02), (0.13, 2.14)], 'front', 0.04)
    both(lambda sx: g.decal([(sx * 0.1, 0.34), (sx * 0.24, 0.34)], 'front', 0.026))
    both(lambda sx: g.decal([(sx * 0.1, 0.29), (sx * 0.24, 0.29)], 'front', 0.018))
    # Crisp silver spiky tufts starting strictly BELOW the cap rim (side min=1.652, back min=1.635) and sweeping out/down
    tuft = []
    for sx in (1, -1):
        for y, z, ln in ((-0.06, 1.60, 0.21), (0.12, 1.59, 0.21), (0.28, 1.58, 0.19)):
            b = V3(sx * 0.37, y, z)
            tuft.append(([b, b + V3(sx * 0.11, 0.02, -0.04), b + V3(sx * (0.08 + ln * 0.65), 0.06, -0.07 - ln * 0.35)], 0.062, 'hair' if y < 0.2 else 'hair2'))
    for x in (-0.18, 0.0, 0.18):
        b = V3(x, 0.36, 1.57)
        tuft.append(([b, b + V3(x * 0.18, 0.10, -0.05), b + V3(x * 0.36, 0.22, -0.14)], 0.060, 'hair2'))
    spikes(H, tuft, 'hair', sides=4)
    return H


# ================================================================================================ PHANTOM
def phantom():
    H = hf.Hero('phantom', {
        'armor': '#eceaf4', 'armor2': '#bdb5d3', 'suit': '#2a2342', 'suit2': '#1b1728', 'violet': '#6f42c1',
        'glove': '#1d1a26', 'black': '#161124', 'dark': '#27223a', 'white': '#eceaf4'}, '#8a4dff')
    # Native SpaceRanger sci-fi helmet + sleek rounded visor (zero hacked holes or odd mech face textures!)
    hlm = H.part('spaceranger-flightmode', ['_Helmet'], [
        ('#d4dbde', 'armor'), ('#4d5357', 'suit'), ('#808a8f', 'armor2'),
        ('#4d6c82', 'violet'), ('#e6712e', 'violet'), ('#cb3600', 'NEON')], 'suit')
    # Delete EVERY piece of the asymmetrical +X microphone boom, cheek ring, and upper visor speck cleanly!
    H.drop_islands(hlm, lambda c, n: c.x > 0.10 and c.y < -0.05 and c.z < 1.38, max_faces=80)
    H.part('spaceranger-flightmode', ['_Helmet_Visor'], [('*', 'black')], 'black')
    H.part('combatmech', ['_Body', '_ArmLeft', '_ArmRight', '_LegLeft', '_LegRight', '_ShoulderLeft', '_ShoulderRight'], [
        ('#818b90', 'suit', Z(1.25)), ('#ccdde7', 'armor'), ('#c6d9e3', 'armor2'), ('#818b90', 'suit'),
        ('#4a5054', 'suit2'), ('#d72a29', 'violet'), ('#faad3d', 'violet'), ('#008353', 'black'), ('#141b1c', 'black'),
        ('#cde77d', 'NEON'), ('#cce77d', 'NEON')], 'suit')
    H.join_parts()
    g = H.geo
    # Solid dark obsidian-violet inner head core & neck plug sealing the underside of the visor/helmet completely!
    g.cylinder((0.0, -0.04, 1.54), (0, 0, 1), 0.37, 0.56, 20, 'black', H_, r2=0.34, smooth=True)
    neck_w = lambda p: {'head': hf.smoothstep((p.z - 1.16) / 0.16), 'chest': 1.0 - hf.smoothstep((p.z - 1.16) / 0.16)}
    g.cylinder((0.0, -0.02, 1.24), (0, 0, 1), 0.26, 0.28, 18, 'suit2', neck_w, r2=0.28, smooth=True)
    # Crisp glowing neon-purple V-visor slit raycast directly onto the smooth SpaceRanger visor surface
    g.decal([(-0.24, 1.66), (0.0, 1.50), (0.24, 1.66)], 'front', 0.036, bvh=H.bvh_head, height=0.010)
    both(lambda sx: g.decal([(sx * 0.2, 0.36), (sx * 0.2, 0.2), (sx * 0.15, 0.13)], 'front', 0.03))
    both(lambda sx: g.decal([(sx * 0.12, 1.05), (sx * 0.2, 0.95), (sx * 0.2, 0.75)], 'front', 0.022))
    return H


ALL = {'titan': titan, 'pulse': pulse, 'shade': shade, 'striker': striker, 'blaze': blaze, 'volt': volt, 'phantom': phantom}


def run(ids):
    if ids == ['all']: ids = list(ALL)
    p = os.path.join(hf.HERE, '_cache', 'stats.json')
    old = json.load(open(p)) if os.path.exists(p) else {}
    for i in ids:
        H = ALL[i]()
        old[i] = H.finish()
        json.dump(old, open(p, 'w'), indent=1)
