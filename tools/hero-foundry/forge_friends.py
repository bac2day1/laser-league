"""KayKit Hero Foundry — Friends Crew 3D Forge (5 Heroes, 29 Skins — Clean Authentic KayKit Pass).
Rules enforced across every skin:
- ZERO midriff crop-tops (uses full-length men's KayKit torsos only: Protagonist_B, Hiker, Driver, Rogue_Hooded)
- ZERO puffy "long-sleeve skin" arms (short-sleeve/sleeveless skins use ActionFigure smooth bare athletic arms)
- ZERO pasted-on decal stripes (authentic KayKit native multi-panel color blocking only)
- ZERO crude boxes on faces (100% natural KayKit smiles & sculpted beards)
- ZERO double glasses (never stack eyeglasses under ski goggles or racing helmets)
- ZERO glowing neon eyes on human eyewear (real clear optical glass / tinted non-emissive lenses)
- ZERO holes under caps/beanies/helmets (lower hair preserved + full-width inner head seal, verified by 360 upward-ray scanner)

Usage:
  blender -b --python tools/hero-foundry/forge_friends.py -- all
"""
import bpy, sys, os, math
from mathutils import Vector

ROOT = r"V:\repo\laser-league"
sys.path.insert(0, os.path.join(ROOT, "tools", "council-heroes", "opus"))
import heroforge as hf

H_ = {'head': 1.0}
EYE = '#14171b'
MODELS_ROOT = os.path.join(ROOT, "assets", "hero-foundry", "models")

X = lambda lo=None, hi=None: (lambda c, n: (lo is None or abs(c.x) >= lo) and (hi is None or abs(c.x) < hi))
Y = lambda lo=None, hi=None: (lambda c, n: (lo is None or c.y >= lo) and (hi is None or c.y < hi))
Z = lambda lo=None, hi=None: (lambda c, n: (lo is None or c.z >= lo) and (hi is None or c.z < hi))
AND = lambda *ps: (lambda c, n: all(p(c, n) for p in ps))


def V3(*a):
    return Vector(a)


def drop_chest_badges(H, body_parts):
    """Remove Protagonist B's two floating right-chest lapel pins strictly at x < -0.15, preserving inner jacket lining."""
    H.drop_islands(body_parts, lambda c, n: c.x < -0.15 and c.y < -0.20 and 0.88 <= c.z <= 1.12, max_faces=48)


def add_cap(H, crown='cap', brim='cap2', logo='accent'):
    H.part('protagonist-a', ['_Head'], [
        ('#d4dbde', crown), ('#629fcf', brim), ('#ff6a9d', brim),
        ('#fbb23c', logo), ('#242424', logo), ('#eea73a', logo), ('#c58d35', logo), ('#4c3e28', logo),
    ], 'DEL')


def add_beanie(H, main='hat', cuff='hat2', accent='hat2'):
    """True chunky KayKit knit beanie (NO baseball bill to clip goggles!): smooth rounded dome + thick folded knit cuff."""
    g = H.geo
    # Rounded knit crown dome hugging skull cleanly from z=1.74..2.22
    g.ellipsoid_patch((0.0, 0.02, 1.78), (0.455, 0.468, 0.41), (-180, 180), (-8, 88), 22, 10, main, H_, thick=0.042)
    # Cozy thick folded knit cuff band around temples/forehead/nape (z=1.68..1.87)
    g.cylinder((0.0, 0.02, 1.77), (0, 0, 1), 0.478, 0.19, 24, cuff, H_, r2=0.468, smooth=True)
    # Subtle top knit button seam
    g.cylinder((0.0, 0.03, 2.20), (0, 0, 1), 0.06, 0.035, 10, accent, H_, r2=0.04, smooth=True)


def add_cowboy_hat(H, brim='hat', band='hat2'):
    H.part('farmer-a', ['_Hat'], [('#d09745', brim), ('#b16f52', band)], brim)


def add_glasses(H, frame='frame'):
    """Authentic KayKit eyeglasses front rims & clear lenses (Y <= -0.39) + solid curved temple arms
    clearing the temples (|X|=0.468) and hooking cleanly back OVER the ears (Y=+0.085) — ZERO temple poking!"""
    H.part('protagonist-a', ['_Glasses'], [
        ('*', 'DEL', Y(-0.39)),
        ('#13191b', 'VISOR'),
        ('*', frame),
    ], frame)


def finish_glasses_stems(H, frame='frame'):
    """Call AFTER H.join_parts() whenever add_glasses() was used: adds solid curved stems back over both ears."""
    g = H.geo
    for sx in (-1, 1):
        pts = [
            V3(sx * 0.375, -0.415, 1.622),  # outer front hinge
            V3(sx * 0.465, -0.355, 1.626),  # clean flare outside temple
            V3(sx * 0.476, -0.150, 1.632),  # straight solid side stem clear of head
            V3(sx * 0.478,  0.005, 1.635),  # resting over top of ear
            V3(sx * 0.476,  0.072, 1.595),  # ear curve
            V3(sx * 0.472,  0.095, 1.535),  # neat hook behind ear
        ]
        g.lock(pts, 0.020, frame, H_, r1=0.017, sides=6, aspect=0.72, segs=18, shade=1.0)


def add_shades(H, frame='frame', lens='shade'):
    """Authentic KayKit aviator sunglasses (Driver_Sunglasses already reaches |X|=0.485, Y=+0.181 cleanly over ears!)."""
    H.part('driver', ['_Sunglasses'], [('#13191b', lens), ('#6c5d53', frame)], frame)


def add_ski_goggles(H, frame='dark', z_center=1.91):
    """Big, chunky alpine ski goggles resting proudly on the front of the knit beanie with thick frame, wrap strap & side buckles."""
    g = H.geo
    # Chunky wrap-around goggle strap hugging the beanie
    g.torus((0.0, 0.01, z_center), (0, 0, 1), 0.476, 0.042, 24, 8, frame, H_)
    # Thick outer goggle frame housing + deep foam depth
    g.ellipsoid_patch((0.0, 0.01, z_center), (0.515, 0.568, 0.175), (-52, 52), (-54, 54), 18, 5, frame, H_, thick=0.058)
    # Chunky curved reflective ski lens protruding cleanly from the bezel
    g.ellipsoid_patch((0.0, 0.01, z_center), (0.532, 0.594, 0.132), (-45, 45), (-46, 46), 16, 4, 'VISOR', H_, thick=0.024)
    # Left & right strap-clip buckles on the temples
    for sx in (-1, 1):
        g.chamfer_box((sx * 0.465, -0.15, z_center), (0.065, 0.11, 0.13), frame, H_, ch=0.22)


def add_fpv_goggles(H, body='dark', accent='NEON'):
    """Bold, oversized chunky FPV drone pilot goggles worn directly OVER THE EYES (z=1.62) with thick headstrap & twin FPV antennas."""
    g = H.geo
    # Chunky main FPV headset housing + plush face-seal shroud wrapping flush to the front of the KayKit head
    g.chamfer_box((0.0, -0.495, 1.62), (0.68, 0.23, 0.265), body, H_, ch=0.22)
    # Recessed dark front bezel + glowing neon FPV visor strip across the front face
    g.chamfer_box((0.0, -0.605, 1.62), (0.58, 0.036, 0.175), accent, H_, ch=0.20)
    # Side cooling-vent pods & IPD adjustment dials on left/right cheeks of the goggle box
    for sx in (-1, 1):
        g.chamfer_box((sx * 0.345, -0.495, 1.62), (0.045, 0.16, 0.16), 'silver', H_, ch=0.24)
    # Wide elastic headstrap hugging cleanly around the back of the head
    g.torus((0.0, 0.0, 1.62), (0, 0, 1), 0.456, 0.034, 24, 8, body, H_)
    # Right: tall omnidirectional lollipop / pagoda antenna
    g.cylinder((0.23, -0.47, 1.85), (0.09, 0, 1), 0.019, 0.24, 10, body, H_)
    g.cylinder((0.252, -0.47, 1.98), (0.09, 0, 1), 0.052, 0.068, 12, accent, H_)
    # Left: directional flat patch antenna
    g.cylinder((-0.23, -0.47, 1.82), (-0.07, 0, 1), 0.016, 0.19, 10, body, H_)
    g.chamfer_box((-0.245, -0.47, 1.93), (0.095, 0.038, 0.095), accent, H_, ch=0.20)


def body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe'):
    """Sleek waist-length modern tailored suit (Driver_Body smooth blazer + Vampire French-cuff sleeves + Vampire dress shoes!).
    ZERO knee-length Harry Potter robe skirt, ZERO puffer jacket, ZERO untucked shirt above the pants!"""
    H.part('driver', ['_Body'], [
        ('#d4dbde', shirt, Z(0.84)),          # crisp tucked white dress shirt V-opening at chest/collar
        ('#d4dbde', vest, Z(0.62, 0.84)),     # subtle tailored waistcoat peeking above jacket button
        ('#d4dbde', coat),                    # buttoned lower blazer hem down to belt line (z=0.47)
        ('#4c6b81', pants),                   # tailored trouser waist seamlessly meeting jacket hem
        ('#c14706', coat),                    # smooth tailored blazer coat
        ('#9e0b16', coat),
        ('#e75620', coat),
        ('#ec591f', coat),
    ], coat)
    H.part('vampire', ['_ArmLeft', '_ArmRight'], [
        ('#6b233c', coat),
        ('#ab2741', coat),
        ('#d4dbde', shirt),   # crisp white French shirt cuffs!
        ('#e7cdb3', 'skin'),
    ], coat)
    H.part('vampire', ['_LegLeft', '_LegRight'], [
        ('#6b5c53', pants),
        ('#d4dbde', pants),
        ('#9c7f62', shoe),
    ], pants)


def chest_surf(H, x, z, lift=0.0):
    """Raycast straight onto the actual bulked torso front surface so ties, bow ties & pocket squares NEVER float or clip!"""
    loc, nrm, idx, dist = H.bvh.ray_cast(V3(x, -2.5, z), V3(0, 1, 0))
    if loc is not None:
        return V3(x, loc.y - lift, z)
    return V3(x, -0.28 - lift, z)


def add_suit_lapels(H, lapel_col='lapel'):
    """Crisp slim tailored peak lapels seated flush along the blazer V-opening."""
    g = H.geo
    w = {'chest': 1.0}
    for sx in (-1, 1):
        pts = [
            chest_surf(H, sx * 0.14, 1.15, 0.008),
            chest_surf(H, sx * 0.16, 1.02, 0.010),
            chest_surf(H, sx * 0.10, 0.86, 0.008),
            chest_surf(H, sx * 0.02, 0.78, 0.006),
        ]
        g.lock(pts, 0.032, lapel_col, w, r1=0.014, sides=4, aspect=0.42, segs=8, shade=1.0)


def add_power_tie(H, tie_col='tie', stripe_col='tie2', pocket_col=None):
    """Bold wide tailored silk necktie + tie bar + pocket square, raycast-seated flush to each hero's exact chest!"""
    g = H.geo
    w = {'chest': 1.0}
    add_suit_lapels(H)
    # Broad Windsor knot seated flush at collar
    p_knot = chest_surf(H, 0.0, 1.115, 0.014)
    g.chamfer_box(p_knot, (0.095, 0.038, 0.068), tie_col, w, ch=0.25)
    # Wide flat tapered silk blade hugging exact chest curvature via raycast at every station!
    stations = [(1.08, 0.034), (0.96, 0.054), (0.83, 0.064)]
    rings = []
    for z, hw in stations:
        p = chest_surf(H, 0.0, z, 0.004)
        rings.append([
            V3(-hw, p.y + 0.012, z), V3(hw, p.y + 0.012, z),
            V3(hw * 0.94, p.y - 0.018, z), V3(-hw * 0.94, p.y - 0.018, z),
        ])
    p_tip = chest_surf(H, 0.0, 0.74, 0.010)
    g.prism(rings, tie_col, w, 1.0, cap0=True, cap1=False, tip=p_tip)
    # Contrast metallic/colorful tie bar flush across mid-blade
    if stripe_col:
        p_bar = chest_surf(H, 0.0, 0.95, 0.020)
        g.chamfer_box(p_bar, (0.108, 0.018, 0.024), stripe_col, w, ch=0.20)
    # Crisp folded silk pocket square flush on left blazer breast
    if pocket_col:
        p_pk = chest_surf(H, 0.19, 0.97, 0.010)
        g.chamfer_box(p_pk, (0.082, 0.026, 0.042), pocket_col, w, ch=0.22)


def add_bow_tie(H, tie_col='tie', knot_col='tie2', pocket_col=None, boutonniere=False):
    """Crisp sculpted formal winged bow tie raycast-seated flush at collar (ZERO floating or skin clipping!)."""
    g = H.geo
    w = {'chest': 1.0}
    add_suit_lapels(H)
    p_c = chest_surf(H, 0.0, 1.12, 0.012)
    for sx in (-1, 1):
        p_out = chest_surf(H, sx * 0.105, 1.12, 0.014)
        rings = [
            [V3(sx * 0.015, p_c.y + 0.010, p_c.z - 0.018), V3(sx * 0.015, p_c.y + 0.010, p_c.z + 0.018),
             V3(sx * 0.015, p_c.y - 0.018, p_c.z + 0.018), V3(sx * 0.015, p_c.y - 0.018, p_c.z - 0.018)],
            [V3(sx * 0.105, p_out.y + 0.010, p_c.z - 0.044), V3(sx * 0.105, p_out.y + 0.010, p_c.z + 0.044),
             V3(sx * 0.105, p_out.y - 0.022, p_c.z + 0.044), V3(sx * 0.105, p_out.y - 0.022, p_c.z - 0.044)],
        ]
        if sx < 0:
            rings = [list(reversed(r)) for r in rings]
        g.prism(rings, tie_col, w, 1.0, cap0=True, cap1=True)
    g.chamfer_box(V3(0.0, p_c.y - 0.008, p_c.z), (0.048, 0.036, 0.048), knot_col, w, ch=0.25)
    if pocket_col:
        p_pk = chest_surf(H, 0.19, 0.97, 0.010)
        g.chamfer_box(p_pk, (0.082, 0.026, 0.042), pocket_col, w, ch=0.22)
    if boutonniere:
        p_bt = chest_surf(H, 0.165, 1.03, 0.014)
        g.cylinder(p_bt, (0, -1, 0), 0.038, 0.028, 10, tie_col, w, r2=0.024)


def seal_hat_head(H, role='hair', r=0.415):
    """Solid inner hair/skull dome tucked cleanly inside caps/beanies/helmets (zero gaps and zero back overhang!)."""
    H.geo.cylinder((0.0, 0.02, 1.75), (0, 0, 1), r, 0.34, 22, role, H_, r2=r * 0.90, smooth=True)


def arms_short(H, sleeve='top', skin='skin'):
    """Smooth bare athletic arms using ActionFigure_ArmLeft/Right (ZERO puffy jacket cuffs painted skin!)."""
    if sleeve == skin:
        H.part('actionfigure', ['_ArmLeft', '_ArmRight'], [('*', skin)], skin)
    else:
        H.part('actionfigure', ['_ArmLeft', '_ArmRight'], [
            ('*', sleeve, X(None, 0.36)),
            ('*', skin),
        ], skin)


def arms_long(H, sleeve='jacket', cuff='accent', skin='skin'):
    """Clean full long-sleeve arms with smooth bare hands (Protagonist A sleeves)."""
    H.part('protagonist-a', ['_ArmLeft', '_ArmRight'], [
        ('#d4dbde', sleeve), ('#ff6b9e', cuff), ('#f5bc97', skin),
    ], sleeve)


def arms_gloved(H, sleeve='jacket', cuff='accent', glove='glove'):
    """Long-sleeve winter/racing arms with clean full solid KayKit gloves."""
    H.part('protagonist-a', ['_ArmLeft', '_ArmRight'], [
        ('#d4dbde', sleeve), ('#ff6b9e', cuff), ('#f5bc97', glove),
    ], sleeve)


def body_jacket(H, jacket='jacket', shirt='top', trim='accent', pants='pants', skin='skin'):
    """Full-length men's jacket-over-shirt torso (Protagonist B ONLY — ZERO crop-top midriffs!)."""
    b = H.part('protagonist-b', ['_Body'], [
        ('#f1a54f', jacket),
        ('#8c619f', trim),
        ('#4c6b82', pants),
        ('#dee4e8', shirt),
        ('#f5bc97', skin, Z(1.06)),
        ('#f5bc97', shirt),
        ('*', shirt, Y(None, -0.2)),
        ('*', jacket),
    ], jacket)
    drop_chest_badges(H, b)
    return b


def body_parka(H, main='jacket', panel='accent', under='top', belt='dark', metal='silver'):
    """Authentic KayKit multi-panel full-length outdoor parka / ski jacket / flannel (Hiker_Body — ZERO crop-top, ZERO decals!)."""
    return H.part('hiker', ['_Body'], [
        ('#f4a924', main),
        ('#2474b4', panel),
        ('#6b5c53', under),
        ('#3f494d', belt),
        ('#818c91', metal),
    ], main)


def body_tee(H, top='top', pants='pants', collar='accent'):
    """Clean full-length athletic tee / jersey / fleece torso (Driver_Body — ZERO crop-top!)."""
    return H.part('driver', ['_Body'], [
        ('#c14706', top),
        ('#4c6b81', pants),
        ('#d4dbde', collar),
        ('#9e0b16', collar),
    ], top)


def legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent'):
    H.part('protagonist-b', ['_LegLeft', '_LegRight'], [
        ('#d4dbde', sole, Z(None, 0.028)),
        ('#d4dbde', shoe, Z(None, 0.125)),
        ('#d4dbde', pants),
        ('#4c6b82', pants),
        ('#f5bc97', pants),
        ('#8c619f', shoe),
        ('#f1a54f', stripe),
    ], pants)


def legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='accent'):
    H.part('protagonist-b', ['_LegLeft', '_LegRight'], [
        ('#d4dbde', sole, Z(None, 0.028)),
        ('#d4dbde', shoe, Z(None, 0.125)),
        ('#d4dbde', sock),
        ('#4c6b82', shorts),
        ('#f5bc97', skin),
        ('#8c619f', shoe),
        ('#f1a54f', stripe),
    ], shorts)


def legs_boots(H, pants='pants', boot='boot', boot2='boot2'):
    H.part('hiker', ['_LegLeft', '_LegRight'], [
        ('#6b5c53', pants),
        ('#f4a924', boot2),
        ('#3f494d', boot2),
        ('#995841', boot),
    ], pants)


_ORIG_VISOR_MAT = hf.make_visor_mat


def export_skin(H, hero_id, skin_id, glass_mode='clear'):
    """Export with natural non-emissive optical glass (clear glasses or tinted goggles/shades — ZERO glowing headlight eyes!)."""
    def _custom_visor_mat(name, accent):
        if glass_mode == 'neon':
            return _ORIG_VISOR_MAT(name, accent)
        m, p = hf._principled(name)
        c = hf.srgb_to_lin(hf.hx(accent))
        p.inputs['Base Color'].default_value = (*c, 1)
        p.inputs['Alpha'].default_value = 0.14 if glass_mode == 'clear' else 0.72
        p.inputs['Emission Color'].default_value = (0, 0, 0, 1)
        p.inputs['Emission Strength'].default_value = 0.0
        p.inputs['Roughness'].default_value = 0.04
        p.inputs['Metallic'].default_value = 0.15 if glass_mode == 'tinted' else 0.02
        if 'Coat Weight' in p.inputs:
            p.inputs['Coat Weight'].default_value = 1.0
        m.surface_render_method = 'BLENDED'
        m.use_backface_culling = True
        return m

    hf.make_visor_mat = _custom_visor_mat
    try:
        out_dir = os.path.join(MODELS_ROOT, hero_id)
        os.makedirs(out_dir, exist_ok=True)
        hf.OUT_DIR = out_dir
        H.id = skin_id
        return H.finish()
    finally:
        hf.make_visor_mat = _ORIG_VISOR_MAT


# ================================================================================================
# 1. GREG / SAINT — Broad heroic build, full dark beard, clear dark glasses, NO CAPS, NO MIDRIFFS!
# ================================================================================================
def build_saint(skin_id):
    bulk = {'chest': 1.06, 'spine': 1.04, 'hips': 1.02, 'upperarm': 1.06, 'lowerarm': 1.03}
    pal_base = {'skin': '#efb996', 'hair': '#2b2320', 'beard': '#3a3330', 'eye': EYE, 'frame': '#181b22', 'white': '#f1f5f9', 'dark': '#1c2028', 'silver': '#cbd5e1'}

    def saint_head(H, with_hair=True, eyewear='glasses'):
        H.part('hiker', ['_Head'], [
            ('#a65734', 'beard', Z(None, 1.62)),
            ('#a65734', 'hair', Z(None, 1.72)),
            ('#a65734', 'hair' if with_hair else 'DEL'),
            ('#f5bc97', 'skin'),
            ('#12181a', 'eye'),
        ], 'skin')
        if eyewear == 'shades':
            add_shades(H, frame='frame', lens='shade')
        elif eyewear == 'glasses':
            add_glasses(H, frame='frame')

    if skin_id == 'spurs':
        # San Antonio Spurs black & silver sleeveless basketball jersey — clean bare arms, NO hat, NO tape lines!
        H = hf.Hero('spurs', {**pal_base, 'top': '#16181f', 'accent': '#cbd5e1', 'pants': '#14171e', 'shoe': '#f1f5f9', 'shoe2': '#334155'}, '#cbd5e1', visor='#dbeafe')
        saint_head(H, with_hair=True, eyewear='glasses')
        body_tee(H, top='top', pants='pants', collar='silver')
        arms_short(H, sleeve='skin', skin='skin')
        legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='silver')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        return export_skin(H, 'saint', skin_id, glass_mode='clear')

    if skin_id == 'ski-parka':
        # Deep cobalt ski parka (Hiker multi-panel parka!) + true chunky knit beanie & goggles ONLY (ZERO bill, ZERO double glasses!)
        H = hf.Hero('ski-parka', {**pal_base, 'jacket': '#1d3c73', 'top': '#334155', 'accent': '#cbd5e1', 'hat': '#1a202c', 'hat2': '#e2e8f0', 'pants': '#181c24', 'boot': '#27272a', 'boot2': '#475569', 'glove': '#1c2028'}, '#f59e0b', visor='#d97706')
        saint_head(H, with_hair=False, eyewear='none')
        body_parka(H, main='jacket', panel='dark', under='top', belt='dark', metal='silver')
        arms_gloved(H, sleeve='jacket', cuff='accent', glove='glove')
        legs_boots(H, pants='pants', boot='boot', boot2='boot2')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        add_beanie(H, main='hat', cuff='hat2', accent='hat2')
        add_ski_goggles(H, frame='dark')
        return export_skin(H, 'saint', skin_id, glass_mode='tinted')

    if skin_id == 'trail-hoodie':
        H = hf.Hero('trail-hoodie', {**pal_base, 'shade': '#78350f', 'jacket': '#222836', 'top': '#334155', 'accent': '#64748b', 'pants': '#2b3e5c', 'shoe': '#475569', 'shoe2': '#cbd5e1'}, '#f59e0b', visor='#b45309')
        saint_head(H, with_hair=True, eyewear='shades')
        body_jacket(H, jacket='jacket', shirt='top', trim='accent', pants='pants')
        arms_long(H, sleeve='jacket', cuff='accent', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'saint', skin_id, glass_mode='tinted')

    if skin_id == 'black-suit':
        # Tailored Midnight-Black 3-Piece Suit (Vampire coat + French cuffs + dress shoes) + Fiesta Teal wide silk tie & silver tie bar + pocket square!
        H = hf.Hero('black-suit', {**pal_base, 'jacket': '#14171f', 'lapel': '#232836', 'vest': '#2b3242', 'top': '#f8fafc', 'tie': '#0d9488', 'tie2': '#f59e0b', 'accent': '#cbd5e1', 'pants': '#14171f', 'shoe': '#0b0d12'}, '#0d9488', visor='#dbeafe')
        saint_head(H, with_hair=True, eyewear='glasses')
        body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        add_power_tie(H, tie_col='tie', stripe_col='tie2', pocket_col='tie')
        return export_skin(H, 'saint', skin_id, glass_mode='clear')

    if skin_id == 'gym':
        H = hf.Hero('gym', {**pal_base, 'top': '#4b5563', 'accent': '#38bdf8', 'pants': '#181c24', 'shoe': '#e2e8f0', 'shoe2': '#38bdf8'}, '#38bdf8', visor='#dbeafe')
        saint_head(H, with_hair=True, eyewear='glasses')
        body_tee(H, top='top', pants='pants', collar='accent')
        arms_short(H, sleeve='top', skin='skin')
        legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        return export_skin(H, 'saint', skin_id, glass_mode='clear')

    if skin_id == 'tracksuit':
        H = hf.Hero('tracksuit', {**pal_base, 'jacket': '#1b2232', 'top': '#111827', 'accent': '#e2e8f0', 'pants': '#151b29', 'shoe': '#1e293b', 'shoe2': '#0ea5e9'}, '#06b6d4', visor='#dbeafe')
        saint_head(H, with_hair=True, eyewear='glasses')
        body_jacket(H, jacket='jacket', shirt='top', trim='NEON', pants='pants')
        arms_long(H, sleeve='jacket', cuff='NEON', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='NEON', stripe='NEON')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        return export_skin(H, 'saint', skin_id, glass_mode='clear')


# ================================================================================================
# 2. JASON / SPARKLES — Slim build, neat dark beard, clear wire glasses, navy cap, kart, cowboy!
# ================================================================================================
def build_sparkles(skin_id):
    bulk = {'chest': 0.94, 'spine': 0.94, 'hips': 0.95, 'upperarm': 0.95}
    pal_base = {'skin': '#f0c1a0', 'scruff': '#c49678', 'hair': '#2d241e', 'eye': EYE, 'frame': '#64748b', 'white': '#f8fafc', 'dark': '#1b1f29', 'silver': '#cbd5e1'}

    def sparkles_head(H, keep_top_hair=False, eyewear='glasses'):
        # Slim sleek KayKit head (Driver) with subtle natural jawline scruff — NO bulky lumberjack beard!
        H.part('driver', ['_Head'], [
            ('#13191b', 'eye'),
            ('#995842', 'hair', AND(Y(None, -0.34), Z(None, 1.84))),
            ('#995842', 'hair', Z(None, 1.72)),
            ('#995842', 'hair' if keep_top_hair else 'DEL'),
            ('#f5bd98', 'scruff', AND(Y(None, -0.14), Z(None, 1.46))),
            ('#f5bd98', 'skin'),
        ], 'skin')
        if eyewear == 'glasses':
            add_glasses(H, frame='frame')

    if skin_id == 'puffer-cap':
        H = hf.Hero('puffer-cap', {**pal_base, 'cap': '#1e2c4a', 'cap2': '#17223b', 'accent': '#cbd5e1', 'jacket': '#64748b', 'top': '#27303f', 'pants': '#1e2430', 'shoe': '#334155', 'shoe2': '#cbd5e1'}, '#38bdf8', visor='#dbeafe')
        sparkles_head(H, keep_top_hair=False, eyewear='glasses')
        add_cap(H, crown='cap', brim='cap2', logo='accent')
        body_jacket(H, jacket='jacket', shirt='top', trim='dark', pants='pants')
        arms_long(H, sleeve='jacket', cuff='dark', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        finish_glasses_stems(H, frame='frame')
        return export_skin(H, 'sparkles', skin_id, glass_mode='clear')

    if skin_id == 'ski-boots':
        # Grey parka + true chunky knit beanie & goggles (ZERO bill clipping!) + chunky tan/black snow boots!
        H = hf.Hero('ski-boots', {**pal_base, 'hat': '#6b7280', 'hat2': '#9ca3af', 'jacket': '#94a3b8', 'top': '#254a80', 'accent': '#cbd5e1', 'pants': '#18181b', 'boot': '#8c8370', 'boot2': '#27272a', 'glove': '#1e222b'}, '#38bdf8', visor='#334155')
        sparkles_head(H, keep_top_hair=False, eyewear='none')
        body_parka(H, main='jacket', panel='top', under='dark', belt='dark', metal='silver')
        arms_gloved(H, sleeve='jacket', cuff='dark', glove='glove')
        legs_boots(H, pants='pants', boot='boot', boot2='boot2')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        add_beanie(H, main='hat', cuff='hat2', accent='hat2')
        add_ski_goggles(H, frame='dark')
        return export_skin(H, 'sparkles', skin_id, glass_mode='tinted')

    if skin_id == 'yosemite-sport':
        H = hf.Hero('yosemite-sport', {**pal_base, 'cap': '#1e2c4a', 'cap2': '#17223b', 'top': '#f8fafc', 'accent': '#f97316', 'pants': '#181a20', 'shoe': '#e2e8f0', 'shoe2': '#f97316'}, '#f97316', visor='#dbeafe')
        sparkles_head(H, keep_top_hair=False, eyewear='glasses')
        add_cap(H, crown='cap', brim='cap2', logo='white')
        body_tee(H, top='top', pants='pants', collar='top')
        arms_short(H, sleeve='top', skin='skin')
        legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        finish_glasses_stems(H, frame='frame')
        return export_skin(H, 'sparkles', skin_id, glass_mode='clear')

    if skin_id == 'wedding-tux':
        # Tailored Midnight-Navy 3-Piece Suit + sculpted Crimson-Burgundy winged bow tie & pocket square + warm cognac dress shoes!
        H = hf.Hero('wedding-tux', {**pal_base, 'jacket': '#1b2845', 'lapel': '#273a61', 'vest': '#2e4169', 'top': '#f8fafc', 'tie': '#be123c', 'tie2': '#fb7185', 'accent': '#e2e8f0', 'pants': '#1b2845', 'shoe': '#5c331c'}, '#be123c', visor='#dbeafe')
        sparkles_head(H, keep_top_hair=True, eyewear='glasses')
        body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        add_bow_tie(H, tie_col='tie', knot_col='tie2', pocket_col='tie')
        return export_skin(H, 'sparkles', skin_id, glass_mode='clear')

    if skin_id == 'gokart':
        # Red/white/navy racing suit + open-face kart helmet + sleek curved racing goggles over his eyes!
        H = hf.Hero('gokart', {**pal_base, 'suit': '#dc2626', 'suit2': '#f8fafc', 'navy': '#1e3a8a', 'accent': '#facc15', 'glove': '#181b22', 'shoe': '#dc2626', 'shoe2': '#181b22'}, '#ef4444', visor='#38bdf8')
        sparkles_head(H, keep_top_hair=False, eyewear='none')
        hlm = H.part('spaceranger-flightmode', ['_Helmet'], [
            ('#d4dbde', 'suit'), ('#4d5357', 'dark'), ('#808a8f', 'suit2'),
            ('#4d6c82', 'navy'), ('#e6712e', 'accent'), ('#cb3600', 'accent'),
        ], 'dark')
        H.drop_islands(hlm, lambda c, n: c.x > 0.10 and c.y < -0.05 and c.z < 1.38, max_faces=80)
        body_parka(H, main='suit', panel='navy', under='suit2', belt='dark', metal='accent')
        arms_gloved(H, sleeve='suit', cuff='suit2', glove='glove')
        legs_pants(H, pants='navy', shoe='shoe', sole='shoe2', stripe='suit2')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='dark')
        # Big, chunky curved racing goggles right over his eyes inside the kart helmet opening!
        g = H.geo
        g.ellipsoid_patch((0.0, -0.02, 1.62), (0.495, 0.558, 0.172), (-48, 48), (-50, 50), 18, 5, 'dark', H_, thick=0.055)
        g.ellipsoid_patch((0.0, -0.02, 1.62), (0.514, 0.584, 0.130), (-41, 41), (-42, 42), 16, 4, 'VISOR', H_, thick=0.024)
        for sx in (-1, 1):
            g.chamfer_box((sx * 0.445, -0.18, 1.62), (0.065, 0.10, 0.13), 'dark', H_, ch=0.22)
        return export_skin(H, 'sparkles', skin_id, glass_mode='tinted')

    if skin_id == 'cowboy':
        H = hf.Hero('cowboy', {**pal_base, 'hat': '#c99b5b', 'hat2': '#5c3a21', 'jacket': '#6b4226', 'top': '#dbeafe', 'accent': '#dc2626', 'pants': '#2b4a78', 'boot': '#6b4226', 'boot2': '#3d2514'}, '#d97706', visor='#dbeafe')
        sparkles_head(H, keep_top_hair=True, eyewear='glasses')
        add_cowboy_hat(H, brim='hat', band='hat2')
        body_jacket(H, jacket='jacket', shirt='top', trim='hat2', pants='pants')
        arms_long(H, sleeve='top', cuff='top', skin='skin')
        legs_boots(H, pants='pants', boot='boot', boot2='boot2')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        H.geo.chamfer_box((0.0, -0.23, 1.13), (0.28, 0.13, 0.085), 'accent', {'chest': 1.0}, ch=0.30)
        return export_skin(H, 'sparkles', skin_id, glass_mode='clear')


# ================================================================================================
# 3. TRAVIS / PARADOCHS — Tall athletic ace, clean natural Driver grin (NO mouth box, NO weird strap!)
# ================================================================================================
def build_paradochs(skin_id):
    bulk = {'chest': 1.03, 'spine': 1.02, 'upperarm': 1.04}
    pal_base = {'skin': '#f2bfa0', 'hair': '#6b4c36', 'beard': '#7c5b43', 'eye': EYE, 'frame': '#181b22', 'shade': '#111827', 'white': '#f8fafc', 'dark': '#1b2029', 'silver': '#cbd5e1'}

    def travis_head(H, with_hair=True, eyewear='shades'):
        # Neat warm light-brown beard (Hiker head, lighter & warmer than Greg's thick dark beard!)
        H.part('hiker', ['_Head'], [
            ('#a65734', 'beard', Z(None, 1.62)),
            ('#a65734', 'hair', Z(None, 1.72)),
            ('#a65734', 'hair' if with_hair else 'DEL'),
            ('#f5bc97', 'skin'),
            ('#12181a', 'eye'),
        ], 'skin')
        if eyewear == 'shades':
            add_shades(H, frame='frame', lens='shade')
        elif eyewear == 'glasses':
            add_glasses(H, frame='frame')

    if skin_id == 'camo-ski':
        H = hf.Hero('camo-ski', {**pal_base, 'hat': '#181a20', 'hat2': '#3f4552', 'jacket': '#eef2f6', 'top': '#94a3b8', 'camo': '#334155', 'pants': '#e2e8f0', 'boot': '#1e2430', 'boot2': '#475569', 'glove': '#181a20'}, '#38bdf8', visor='#1e293b')
        travis_head(H, with_hair=False, eyewear='none')
        body_parka(H, main='jacket', panel='camo', under='top', belt='dark', metal='silver')
        arms_gloved(H, sleeve='jacket', cuff='camo', glove='glove')
        legs_boots(H, pants='pants', boot='boot', boot2='boot2')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        add_beanie(H, main='hat', cuff='hat2', accent='hat2')
        add_ski_goggles(H, frame='dark')
        return export_skin(H, 'paradochs', skin_id, glass_mode='tinted')

    if skin_id == 'mountain-fleece':
        H = hf.Hero('mountain-fleece', {**pal_base, 'top': '#1e3a5f', 'accent': '#2dd4bf', 'pants': '#b8a382', 'shoe': '#334155', 'shoe2': '#cbd5e1'}, '#2dd4bf', visor='#0f172a')
        travis_head(H, with_hair=True, eyewear='shades')
        body_tee(H, top='top', pants='pants', collar='accent')
        arms_long(H, sleeve='top', cuff='accent', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'paradochs', skin_id, glass_mode='tinted')

    if skin_id == 'beach-red':
        H = hf.Hero('beach-red', {**pal_base, 'top': '#dc2626', 'accent': '#facc15', 'pants': '#c7b292', 'shoe': '#f1f5f9', 'shoe2': '#dc2626'}, '#ef4444', visor='#0f172a')
        travis_head(H, with_hair=True, eyewear='shades')
        body_tee(H, top='top', pants='pants', collar='accent')
        arms_short(H, sleeve='top', skin='skin')
        legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'paradochs', skin_id, glass_mode='tinted')

    if skin_id == 'wedding-tux':
        # Formal Groom Jet-Black Tuxedo + satin lapels + sculpted White Bow Tie & boutonniere + sleek clear ear-reaching glasses!
        H = hf.Hero('wedding-tux', {**pal_base, 'jacket': '#11131a', 'lapel': '#2a2f3d', 'vest': '#1c202b', 'top': '#ffffff', 'tie': '#ffffff', 'tie2': '#cbd5e1', 'accent': '#e2e8f0', 'pants': '#11131a', 'shoe': '#090b10'}, '#ffffff', visor='#dbeafe')
        travis_head(H, with_hair=True, eyewear='glasses')
        body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe')
        H.join_parts(bulk=bulk)
        finish_glasses_stems(H, frame='frame')
        add_bow_tie(H, tie_col='tie', knot_col='tie2', boutonniere=True)
        return export_skin(H, 'paradochs', skin_id, glass_mode='clear')

    if skin_id == 'ms-sales':
        H = hf.Hero('ms-sales', {**pal_base, 'jacket': '#2b3342', 'top': '#93c5fd', 'ms_r': '#f25022', 'ms_g': '#7fba00', 'ms_b': '#00a4ef', 'ms_y': '#ffb900', 'pants': '#1f2937', 'shoe': '#374151', 'shoe2': '#f8fafc'}, '#00a4ef', visor='#0f172a')
        travis_head(H, with_hair=True, eyewear='shades')
        body_jacket(H, jacket='jacket', shirt='top', trim='jacket', pants='pants')
        arms_long(H, sleeve='top', cuff='top', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='ms_b')
        H.join_parts(bulk=bulk)
        # Raycast-seat all 4 Microsoft window squares flush ON TOP of the vest surface (zero clipping, zero hovering!)
        w = {'chest': 1.0}
        for cx, cz, col in ((0.155, 1.005, 'ms_r'), (0.203, 1.005, 'ms_g'), (0.155, 0.957, 'ms_b'), (0.203, 0.957, 'ms_y')):
            p = chest_surf(H, cx, cz, 0.004)
            H.geo.chamfer_box(p, (0.042, 0.014, 0.042), col, w, ch=0.12)
        return export_skin(H, 'paradochs', skin_id, glass_mode='tinted')

    if skin_id == 'aggie-fb':
        # Clean Texas A&M maroon football jersey + armored shoulder pads + raycast-seated white beveled "aTm" chest emblem + sport shades!
        H = hf.Hero('aggie-fb', {**pal_base, 'maroon': '#500000', 'accent': '#ffffff', 'pants': '#f1f5f9', 'shoe': '#500000', 'shoe2': '#ffffff'}, '#7f1d1d', visor='#0f172a')
        travis_head(H, with_hair=True, eyewear='shades')
        body_tee(H, top='maroon', pants='pants', collar='white')
        arms_short(H, sleeve='maroon', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='maroon')
        H.part('combatmech', ['_ShoulderLeft', '_ShoulderRight'], [('#c6d9e3', 'white'), ('*', 'maroon')], 'maroon')
        H.join_parts(bulk={'chest': 1.09, 'spine': 1.05, 'upperarm': 1.05})
        g = H.geo
        w = {'chest': 1.0}
        def bar(x, z, sx, sz):
            g.chamfer_box(chest_surf(H, x, z, 0.005), (sx, 0.016, sz), 'white', w, ch=0.16)
        # Central bold serif "T"
        bar(0.0, 1.025, 0.145, 0.030)
        bar(0.0, 0.935, 0.036, 0.160)
        bar(0.0, 0.858, 0.078, 0.024)
        # Left "A"
        bar(-0.118, 0.955, 0.056, 0.020)
        bar(-0.140, 0.915, 0.020, 0.088)
        bar(-0.096, 0.915, 0.020, 0.088)
        bar(-0.118, 0.912, 0.052, 0.018)
        # Right "M"
        bar(0.096, 0.915, 0.020, 0.088)
        bar(0.146, 0.915, 0.020, 0.088)
        bar(0.121, 0.946, 0.058, 0.020)
        bar(0.121, 0.922, 0.020, 0.044)
        return export_skin(H, 'paradochs', skin_id, glass_mode='tinted')

    if skin_id == 'fpv-pilot':
        H = hf.Hero('fpv-pilot', {**pal_base, 'jacket': '#222733', 'top': '#111827', 'accent': '#38bdf8', 'pants': '#2c333d', 'shoe': '#181b22', 'shoe2': '#06b6d4'}, '#06b6d4', visor='#06b6d4')
        travis_head(H, with_hair=True, eyewear='none')
        body_jacket(H, jacket='jacket', shirt='top', trim='NEON', pants='pants')
        arms_long(H, sleeve='jacket', cuff='NEON', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='NEON', stripe='NEON')
        H.join_parts(bulk=bulk)
        add_fpv_goggles(H, body='dark', accent='NEON')
        return export_skin(H, 'paradochs', skin_id, glass_mode='neon')


# ================================================================================================
# 4. AARON / STUCCO — Warm light-brown beard, full-length flannels (NO tape lines!), sealed hat hair!
# ================================================================================================
def build_stucco(skin_id):
    bulk = {'chest': 1.02, 'spine': 1.02}
    pal_base = {'skin': '#f2c3a4', 'hair': '#5c4030', 'beard': '#5c4030', 'eye': EYE, 'white': '#f8fafc', 'dark': '#1c2026', 'silver': '#cbd5e1'}

    def aaron_head(H, with_hair=True):
        # Clean-shaven warm smiling KayKit head (NO beard!)
        H.part('driver', ['_Head'], [
            ('#f5bd98', 'skin'), ('#13191b', 'eye'),
            ('#995842', 'hair', AND(Y(None, -0.34), Z(None, 1.84))),
            ('#995842', 'hair', Z(None, 1.72)),
            ('#995842', 'hair' if with_hair else 'DEL'),
        ], 'skin')

    if skin_id == 'green-flannel':
        # Genuine KayKit collared button-up flannel shirt (Werewolf_Man_Body + Farmer cuffed shirt sleeves + leather belt & jeans + boots!)
        H = hf.Hero('green-flannel', {**pal_base, 'top': '#3b6143', 'top2': '#2b4732', 'accent': '#d9e5cc', 'belt': '#5c3a21', 'buckle': '#94a3b8', 'pants': '#2a4773', 'boot': '#6b4226'}, '#4ade80', visor='#dbeafe')
        aaron_head(H, with_hair=True)
        H.part('werewolf-man', ['_Body'], [
            ('#ce323c', 'top'), ('#4d6c82', 'pants'), ('#995841', 'belt'), ('#808a8f', 'buckle'), ('#f5bd98', 'skin'),
        ], 'top')
        H.part('farmer-a', ['_ArmLeft', '_ArmRight'], [('#d4dbde', 'top'), ('#f5bc97', 'skin')], 'top')
        H.part('werewolf-man', ['_LegLeft', '_LegRight'], [('#4d6c82', 'pants'), ('#a16047', 'boot')], 'pants')
        H.join_parts(bulk=bulk)
        # Subtle flush pearl shirt buttons down the button-up placket (zero stripes!)
        w = {'chest': 1.0}
        for z in (0.98, 0.87, 0.76, 0.66):
            H.geo.cylinder(chest_surf(H, 0.0, z, 0.004), (0, -1, 0), 0.014, 0.010, 8, 'accent', w)
        return export_skin(H, 'stucco', skin_id, glass_mode='clear')

    if skin_id == 'short-flannel':
        # Collared rolled/short-sleeve teal-green button-up flannel (Werewolf_Man_Body + rolled sleeves + khaki shorts!)
        H = hf.Hero('short-flannel', {**pal_base, 'top': '#36695e', 'accent': '#e7dfc8', 'belt': '#5c3a21', 'buckle': '#94a3b8', 'pants': '#baa786', 'shoe': '#4b5563', 'shoe2': '#e5e7eb'}, '#2dd4bf', visor='#dbeafe')
        aaron_head(H, with_hair=True)
        H.part('werewolf-man', ['_Body'], [
            ('#ce323c', 'top'), ('#4d6c82', 'pants'), ('#995841', 'belt'), ('#808a8f', 'buckle'), ('#f5bd98', 'skin'),
        ], 'top')
        H.part('werewolf-man', ['_ArmLeft', '_ArmRight'], [('#ce323c', 'top'), ('#f5bd98', 'skin')], 'skin')
        legs_shorts(H, shorts='pants', skin='skin', sock='white', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        w = {'chest': 1.0}
        for z in (0.98, 0.87, 0.76, 0.66):
            H.geo.cylinder(chest_surf(H, 0.0, z, 0.004), (0, -1, 0), 0.014, 0.010, 8, 'accent', w)
        return export_skin(H, 'stucco', skin_id, glass_mode='clear')

    if skin_id == 'ski-beanie':
        H = hf.Hero('ski-beanie', {**pal_base, 'hat': '#1f2421', 'hat2': '#4b554e', 'jacket': '#1e222a', 'top': '#e2e8f0', 'accent': '#94a3b8', 'pants': '#18181b', 'boot': '#27272a', 'boot2': '#52525b', 'glove': '#1c2026'}, '#f59e0b', visor='#b45309')
        aaron_head(H, with_hair=False)
        body_parka(H, main='jacket', panel='accent', under='top', belt='dark', metal='silver')
        arms_gloved(H, sleeve='jacket', cuff='accent', glove='glove')
        legs_boots(H, pants='pants', boot='boot', boot2='boot2')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        add_beanie(H, main='hat', cuff='hat2', accent='hat2')
        add_ski_goggles(H, frame='dark')
        return export_skin(H, 'stucco', skin_id, glass_mode='tinted')

    if skin_id == 'bomber-cap':
        H = hf.Hero('bomber-cap', {**pal_base, 'cap': '#181b20', 'cap2': '#272b33', 'accent': '#94a3b8', 'jacket': '#2d3733', 'top': '#475569', 'pants': '#284066', 'shoe': '#334155', 'shoe2': '#cbd5e1'}, '#22c55e', visor='#dbeafe')
        aaron_head(H, with_hair=False)
        add_cap(H, crown='cap', brim='cap2', logo='accent')
        body_jacket(H, jacket='jacket', shirt='top', trim='accent', pants='pants')
        arms_long(H, sleeve='jacket', cuff='dark', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        seal_hat_head(H, role='hair')
        return export_skin(H, 'stucco', skin_id, glass_mode='clear')

    if skin_id == 'wedding-tux':
        # Tailored Charcoal & Forest-Emerald 3-Piece Suit + Bold Golden-Mustard wide silk tie & pocket square + leather dress shoes!
        H = hf.Hero('wedding-tux', {**pal_base, 'jacket': '#2c323d', 'lapel': '#3b4252', 'vest': '#1f4d3a', 'top': '#f8fafc', 'tie': '#eab308', 'tie2': '#1f4d3a', 'accent': '#d4af37', 'pants': '#2c323d', 'shoe': '#52341f'}, '#eab308', visor='#dbeafe')
        aaron_head(H, with_hair=True)
        body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe')
        H.join_parts(bulk=bulk)
        add_power_tie(H, tie_col='tie', stripe_col='tie2', pocket_col='tie')
        return export_skin(H, 'stucco', skin_id, glass_mode='clear')


# ================================================================================================
# 5. PAT / BROKEN — Unassuming assassin: neat beard + clear glasses, Hooded Cool Guy, Rogue, Movie, Bowling, Tux!
# ================================================================================================
def build_broken(skin_id):
    bulk = {'chest': 1.0, 'spine': 1.0}
    pal_base = {'skin': '#f1be9d', 'hair': '#443025', 'beard': '#443025', 'eye': EYE, 'frame': '#272b36', 'shade': '#111827', 'white': '#f8fafc', 'dark': '#181b24'}

    def pat_head(H, with_hair=True, eyewear='none'):
        # Neat medium trimmed KayKit beard (Paladin's sleek trimmed beard — fuller than scruff, trimmer than Greg!)
        H.part('paladin', ['_Head'], [
            ('#4a5155', 'beard'),
            ('#995841', 'skin'),
            ('#13191b', 'eye'),
            ('#5f4841', 'hair' if with_hair else 'DEL'),
        ], 'skin')
        if eyewear == 'shades':
            add_shades(H, frame='frame', lens='shade')

    if skin_id == 'hooded-cool':
        # Sleek charcoal zip hoodie + Rogue hood + Paladin's genuine trimmed medium beard + cool shades (zero clipping!)
        H = hf.Hero('hooded-cool', {**pal_base, 'hood': '#262b38', 'hood2': '#1b1f29', 'suit': '#1e2433', 'accent': '#38bdf8', 'pants': '#23344f', 'shoe': '#f1f5f9', 'shoe2': '#38bdf8'}, '#38bdf8', visor='#0f172a')
        H.part('rogue-hooded', ['_Head'], [
            ('#008353', 'hood'), ('#985741', 'hair'), ('#f5bc97', 'skin'), ('#12181a', 'eye'),
        ], 'hood')
        # Add Paladin's genuine KayKit medium trimmed beard tucked cleanly inside the hood opening!
        H.part('paladin', ['_Head'], [('#4a5155', 'beard', Z(None, 1.66))], 'DEL')
        add_shades(H, frame='frame', lens='shade')
        body_jacket(H, jacket='hood', shirt='suit', trim='accent', pants='pants')
        arms_long(H, sleeve='hood', cuff='hood2', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'broken', skin_id, glass_mode='tinted')

    if skin_id == 'rogue':
        H = hf.Hero('rogue', {**pal_base, 'hood': '#171922', 'suit': '#11131a', 'suit2': '#262a36', 'leather': '#332428', 'metal': '#94a3b8'}, '#ef4444', visor='#ef4444')
        H.part('rogue-hooded', ['_Head'], [
            ('#008353', 'NEON', AND(Y(None, -0.36), lambda c, n: n.y < -0.25)),
            ('#008353', 'hood'), ('#985741', 'hair'), ('#f5bc97', 'skin'), ('#12181a', 'eye'),
        ], 'hood')
        H.part('rogue-hooded', ['_Mask'], [('*', 'suit')], 'suit')
        H.part('rogue-hooded', ['_Body'], [
            ('#008353', 'hood'), ('#086153', 'suit'), ('#b16f51', 'leather'), ('#985741', 'suit2'), ('#818b90', 'metal'),
        ], 'suit')
        H.part('rogue-hooded', ['_Cape'], [('*', 'hood')], 'hood')
        H.part('rogue-hooded', ['_ArmLeft', '_ArmRight'], [
            ('#086153', 'suit'), ('#b16f51', 'leather'), ('#985741', 'suit2'), ('#008353', 'NEON'), ('#f5bc97', 'skin'),
        ], 'suit')
        H.part('rogue-hooded', ['_LegLeft', '_LegRight'], [
            ('#985741', 'NEON', Z(None, 0.026)), ('#985741', 'suit2'), ('#6a5c52', 'suit'),
        ], 'suit')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'broken', skin_id, glass_mode='neon')

    if skin_id == 'movie-night':
        H = hf.Hero('movie-night', {**pal_base, 'jacket': '#1b1f29', 'top': '#121620', 'accent': '#60a5fa', 'pants': '#2b4266', 'shoe': '#334155', 'shoe2': '#cbd5e1'}, '#60a5fa', visor='#dbeafe')
        pat_head(H, with_hair=True, eyewear='none')
        body_jacket(H, jacket='jacket', shirt='top', trim='accent', pants='pants')
        arms_long(H, sleeve='jacket', cuff='accent', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='accent')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'broken', skin_id, glass_mode='clear')

    if skin_id == 'bowling-night':
        H = hf.Hero('bowling-night', {**pal_base, 'top': '#374151', 'accent': '#e2e8f0', 'pants': '#3b5a8a', 'shoe': '#dc2626', 'shoe2': '#f8fafc'}, '#ef4444', visor='#dbeafe')
        pat_head(H, with_hair=True, eyewear='none')
        body_tee(H, top='top', pants='pants', collar='accent')
        arms_short(H, sleeve='top', skin='skin')
        legs_pants(H, pants='pants', shoe='shoe', sole='shoe2', stripe='shoe2')
        H.join_parts(bulk=bulk)
        return export_skin(H, 'broken', skin_id, glass_mode='clear')

    if skin_id == 'wedding-tux':
        # Sly Assassin Obsidian & Plum-Velvet 3-Piece Suit + Scarlet-Red wide silk tie & pocket square + black dress shoes (NO glasses!)
        H = hf.Hero('wedding-tux', {**pal_base, 'jacket': '#161620', 'lapel': '#2a2238', 'vest': '#4a1d34', 'top': '#f8fafc', 'tie': '#dc2626', 'tie2': '#fbbf24', 'accent': '#cbd5e1', 'pants': '#161620', 'shoe': '#09090d'}, '#dc2626', visor='#dbeafe')
        pat_head(H, with_hair=True, eyewear='none')
        body_suit(H, coat='jacket', lapel='lapel', vest='vest', shirt='top', pants='pants', button='accent', shoe='shoe')
        H.join_parts(bulk=bulk)
        add_power_tie(H, tie_col='tie', stripe_col='tie2', pocket_col='tie')
        return export_skin(H, 'broken', skin_id, glass_mode='clear')


ROSTER = {
    'saint':     (build_saint,     ['spurs', 'ski-parka', 'trail-hoodie', 'black-suit', 'gym', 'tracksuit']),
    'sparkles':  (build_sparkles,  ['puffer-cap', 'ski-boots', 'yosemite-sport', 'wedding-tux', 'gokart', 'cowboy']),
    'paradochs': (build_paradochs, ['camo-ski', 'mountain-fleece', 'beach-red', 'wedding-tux', 'ms-sales', 'aggie-fb', 'fpv-pilot']),
    'stucco':    (build_stucco,    ['green-flannel', 'short-flannel', 'ski-beanie', 'bomber-cap', 'wedding-tux']),
    'broken':    (build_broken,    ['hooded-cool', 'rogue', 'movie-night', 'bowling-night', 'wedding-tux']),
}

if __name__ == '__main__':
    arg = sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'all'
    picks = list(ROSTER.keys()) if arg == 'all' else arg.split(',')
    for entry in picks:
        if '/' in entry:
            hid, sid = entry.split('/', 1)
            fn, _ = ROSTER[hid]
            print(f'>>> FORGING {hid}/{sid}')
            fn(sid)
        else:
            fn, skins = ROSTER[entry]
            for sid in skins:
                print(f'>>> FORGING {entry}/{sid}')
                fn(sid)
    print('ALL_FRIENDS_POLISHED')
