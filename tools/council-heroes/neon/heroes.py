"""Handcrafted procedural sculptors for all 7 Laser League NEON council heroes."""
import math
from geom import HeroBuilder


def _common_mats(hb, accent_hex, visor_hex, skin_hex=None):
    m = {}
    m['charcoal'] = hb.mats.get('charcoal', '#262B3A', roughness=0.58, metallic=0.06)
    m['dark'] = hb.mats.get('dark', '#181C26', roughness=0.50, metallic=0.12)
    m['white'] = hb.mats.get('white', '#EAF0F8', roughness=0.36, metallic=0.10)
    m['silver'] = hb.mats.get('silver', '#BCC6D8', roughness=0.34, metallic=0.28)
    m['metal'] = hb.mats.get('metal', '#383F52', roughness=0.32, metallic=0.58)
    m['eye_w'] = hb.mats.get('eye_white', '#FFFFFF', roughness=0.20, metallic=0.0)
    # Vivid electric neon tuned to stay saturated under AgX & Three.js ACES
    m['neon'] = hb.mats.get('neon', accent_hex, roughness=0.18, metallic=0.0,
                            emission=accent_hex, emission_strength=2.85)
    m['neon_soft'] = hb.mats.get('neon_soft', accent_hex, roughness=0.26, metallic=0.0,
                                 emission=accent_hex, emission_strength=1.55)
    m['visor'] = hb.mats.get('visor', visor_hex, roughness=0.08, metallic=0.06,
                             emission=visor_hex, emission_strength=0.95, alpha=0.36, coat=0.7)
    if skin_hex is not None:
        m['skin'] = hb.mats.get('skin', skin_hex, roughness=0.58, metallic=0.0)
    return m


# =============================================================================
# 1. TITAN — Tall muscular amber/gold powerhouse (far-left)
# =============================================================================
def build_titan():
    hb = HeroBuilder('titan')
    m = _common_mats(hb, '#FFB000', '#FFA400', skin_hex='#8C5538')
    m['hair'] = hb.mats.get('hair', '#241D22', roughness=0.55)
    m['iris'] = hb.mats.get('iris', '#3C2418', roughness=0.25)
    m['pants'] = hb.mats.get('pants', '#323642', roughness=0.66)
    m['shoe_g'] = hb.mats.get('shoe_grey', '#585E6E', roughness=0.50)

    # Head with strong muscular jaw, warm smile, goatee & chinstrap beard
    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=1.14, cheek_width=1.06, head_scale=1.02,
        smile='grin', has_beard=True, beard_mat=m['hair'], eyes_style='determined'
    )

    # Slicked-back hairline cap
    rig_h = ('rigid', 'head')
    cap_rings = [
        hb.make_profile_ring(0, 0.04, 1.72, 0.348, 0.325, segs=12, squircle=0.22),
        hb.make_profile_ring(0, 0.045, 1.84, 0.335, 0.325, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.055, 1.94, 0.255, 0.265, segs=12, squircle=0.15),
        hb.make_profile_ring(0, 0.070, 1.985, 0.145, 0.155, segs=12, squircle=0.10),
    ]
    hb.add_loft(cap_rings, m['hair'], rig_h, cap_start=True, cap_end=True)
    hb.build_back_hair_shell(m['hair'], z_bot=1.52, z_top=1.76, width=0.335, depth_back=0.325)
    for side in (-1, 1):
        hb.add_box((side * 0.31, 0.06, 1.66), (0.065, 0.24, 0.18), m['hair'], rig_h, bevel=0.015)

    # Gold hair-band ring at upper-back crown holding spiky dread-ponytail puffs
    hb.add_cyl((0.0, 0.19, 1.88), (0.0, 0.30, 1.97), 0.125, 0.115, 10, m['neon'], rig_h)
    # 8 dynamic chiseled dread-puff spikes fanning back & upward
    dread_specs = [
        ((0.00, 0.26, 1.93), (0.00, 0.44, 2.15), (0.00, 0.56, 2.30), 0.082),
        ((-0.07, 0.25, 1.92), (-0.21, 0.42, 2.10), (-0.32, 0.52, 2.22), 0.078),
        ((0.07, 0.25, 1.92), (0.21, 0.42, 2.10), (0.32, 0.52, 2.22), 0.078),
        ((-0.08, 0.26, 1.88), (-0.26, 0.46, 1.96), (-0.40, 0.56, 2.00), 0.075),
        ((0.08, 0.26, 1.88), (0.26, 0.46, 1.96), (0.40, 0.56, 2.00), 0.075),
        ((0.00, 0.28, 1.86), (0.00, 0.50, 1.94), (0.00, 0.65, 1.92), 0.080),
        ((-0.06, 0.27, 1.84), (-0.22, 0.45, 1.80), (-0.33, 0.56, 1.72), 0.070),
        ((0.06, 0.27, 1.84), (0.22, 0.45, 1.80), (0.33, 0.56, 1.72), 0.070),
    ]
    for p0, p1, p2, w in dread_specs:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.92, 0.015], [w * 0.72, w * 0.65, 0.015],
                          m['hair'], rig_h)

    # Glowing rectangular amber visor
    hb.build_visor(m['visor'], m['neon'], m['dark'], z=1.59, width=0.355, height=0.145, depth_y=-0.342)

    # Broad muscular athletic torso + tailored curved white vest panels + gold chest stripes
    hb.build_torso(
        m['charcoal'], m['pants'], m['dark'], m['silver'], m['neon'],
        waist_scale=1.08, chest_scale=1.18, shoulder_width=1.22,
        crop_midriff=False, neck_collar_mat=m['dark']
    )
    hb.build_vest_panels(
        m['white'], m['neon'], chest_scale=1.18, waist_scale=1.08,
        shoulder_width=1.22, open_gap=0.135, trim_neon=True
    )
    # Gold horizontal collar bar
    hb.add_box((0.0, -0.258, 1.075), (0.215, 0.028, 0.036), m['neon'], ('torso',), bevel=0.005)

    # Broad muscular bare arms with dark shoulder caps + glowing gold shoulder bar
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['charcoal'], m['dark'], m['neon'],
            muscle=1.24, sleeve_len=0.31, wrist_cuff_mat=m['dark'],
            arm_armor_mat=m['charcoal'], has_bicep_band=False
        )

    # Baggy dark athletic jogger pants & grey/white/amber chunky sneakers
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['pants'], m['pants'], m['dark'],
            m['shoe_g'], m['white'], m['neon'],
            leg_style='baggy', knee_pad_mat=m['charcoal'], bulk=1.12
        )
        # Subtle gold side stripe down jogger legs
        hb.add_strip_quads(
            [(side * 0.315, 0.0, 0.48), (side * 0.312, 0.0, 0.31), (side * 0.295, 0.0, 0.18)],
            0.026, 0.018, m['neon'], ('leg', side), outward_hint=(side, 0, 0)
        )

    # Twin glowing amber/gold discs on RIGHT hip (side = -1)
    hb.build_hip_discs(-1, m['dark'], m['metal'], m['neon'], hip_x=0.345)
    return hb


# =============================================================================
# 2. PULSE — Energetic hot-pink headphones & high-ponytail girl (front-left)
# =============================================================================
def build_pulse():
    hb = HeroBuilder('pulse')
    m = _common_mats(hb, '#FF2088', '#FF2E94', skin_hex='#E8A884')
    m['hair'] = hb.mats.get('hair', '#E83D8B', roughness=0.45)
    m['hair_hi'] = hb.mats.get('hair_hi', '#FF78B8', roughness=0.42,
                               emission='#FF4CA0', emission_strength=0.25)
    m['iris'] = hb.mats.get('iris', '#D82078', roughness=0.22)
    m['pants'] = hb.mats.get('pants', '#2B2536', roughness=0.58)

    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=0.88, cheek_width=0.96, head_scale=0.98,
        smile='smirk', eyes_style='determined'
    )

    rig_h = ('rigid', 'head')
    # Hot-pink base hair volume wrapping crown & back
    hair_cap = [
        hb.make_profile_ring(0, 0.04, 1.66, 0.340, 0.320, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.045, 1.82, 0.335, 0.325, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.055, 1.94, 0.255, 0.255, segs=12, squircle=0.15),
        hb.make_profile_ring(0, 0.06, 1.985, 0.130, 0.135, segs=12, squircle=0.10),
    ]
    hb.add_loft(hair_cap, m['hair'], rig_h, cap_start=True, cap_end=True)
    hb.build_back_hair_shell(m['hair'], z_bot=1.39, z_top=1.72, width=0.332, depth_back=0.325)

    # Swept spiky hot-pink bangs across forehead & cheek-framing locks
    bangs = [
        # (p0, p1, p2, w, th)
        ((0.04, -0.20, 1.90), (-0.12, -0.35, 1.79), (-0.28, -0.36, 1.64), 0.095, 0.052),
        ((0.12, -0.18, 1.88), (-0.02, -0.36, 1.76), (-0.14, -0.38, 1.66), 0.088, 0.048),
        ((-0.08, -0.20, 1.89), (-0.26, -0.32, 1.76), (-0.39, -0.28, 1.56), 0.085, 0.048),
        ((-0.18, -0.14, 1.82), (-0.36, -0.22, 1.64), (-0.42, -0.20, 1.44), 0.075, 0.042),
        ((0.18, -0.15, 1.85), (0.31, -0.25, 1.68), (0.37, -0.24, 1.48), 0.072, 0.040),
        ((0.02, -0.16, 1.94), (-0.18, -0.28, 1.94), (-0.34, -0.24, 1.88), 0.080, 0.045),
    ]
    for p0, p1, p2, w, th in bangs:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.85, 0.014], [th, th * 0.8, 0.012],
                          m['hair'], rig_h, tip_mat_idx=m['hair_hi'])

    # MASSIVE spiky starburst high ponytail bursting up-back-left (+X, +Y, +Z)
    hb.add_cyl((0.08, 0.16, 1.90), (0.15, 0.24, 1.98), 0.105, 0.095, 10, m['dark'], rig_h)
    pony_spikes = [
        ((0.12, 0.20, 1.95), (0.20, 0.34, 2.22), (0.26, 0.44, 2.42), 0.105),
        ((0.10, 0.20, 1.95), (0.04, 0.30, 2.20), (-0.04, 0.36, 2.38), 0.098),
        ((0.14, 0.20, 1.94), (0.35, 0.32, 2.14), (0.52, 0.38, 2.26), 0.100),
        ((0.15, 0.22, 1.92), (0.38, 0.40, 2.00), (0.56, 0.50, 2.02), 0.095),
        ((0.14, 0.24, 1.89), (0.34, 0.48, 1.84), (0.48, 0.62, 1.76), 0.090),
        ((0.10, 0.24, 1.90), (0.16, 0.50, 1.92), (0.20, 0.68, 1.88), 0.092),
        ((0.08, 0.22, 1.92), (-0.06, 0.44, 2.04), (-0.18, 0.58, 2.12), 0.088),
        ((0.12, 0.22, 1.86), (0.24, 0.44, 1.72), (0.32, 0.56, 1.56), 0.082),
    ]
    for p0, p1, p2, w in pony_spikes:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.90, 0.016], [w * 0.58, w * 0.52, 0.014],
                          m['hair'], rig_h, tip_mat_idx=m['hair_hi'])

    # Chunky white & glowing-pink over-ear sport headphones!
    hb_arc = []
    for i in range(9):
        t = (i / 8.0) * math.pi  # 0 (right) -> pi (left)
        x = math.cos(t) * 0.375
        z = 1.62 + math.sin(t) * 0.385
        hb_arc.append((x, 0.02, z))
    hb.add_strip_quads(hb_arc, 0.082, 0.042, m['white'], rig_h, outward_hint=(0, 0, 1))
    # Subtle glowing pink top strip on headband
    hb.add_strip_quads([(p[0], p[1] - 0.01, p[2] + 0.022) for p in hb_arc[2:7]],
                       0.024, 0.016, m['neon'], rig_h, outward_hint=(0, 0, 1))
    # Sculpted round earcups with glowing hot-pink center rings!
    for side in (-1, 1):
        # Dark soft cushion against ear
        hb.add_cyl((side * 0.315, 0.01, 1.565), (side * 0.365, 0.01, 1.565),
                   0.125, 0.128, 12, m['dark'], rig_h)
        # Chunky white outer shell
        hb.add_cyl((side * 0.365, 0.01, 1.565), (side * 0.425, 0.01, 1.565),
                   0.128, 0.108, 12, m['white'], rig_h)
        # Bright glowing pink ring & core disc on outside of earcup
        hb.add_cyl((side * 0.422, 0.01, 1.565), (side * 0.440, 0.01, 1.565),
                   0.088, 0.082, 12, m['neon'], rig_h)
        hb.add_cyl((side * 0.436, 0.01, 1.565), (side * 0.448, 0.01, 1.565),
                   0.048, 0.045, 12, m['dark'], rig_h)

    # Translucent glowing hot-pink visor
    hb.build_visor(m['visor'], m['neon'], m['white'], z=1.575, width=0.325, height=0.135, depth_y=-0.328)

    # Dark athletic crop top with exposed warm-tan midriff + glowing hot-pink V-chevron!
    hb.build_torso(
        m['charcoal'], m['pants'], m['dark'], m['silver'], m['neon'],
        waist_scale=0.88, chest_scale=0.93, shoulder_width=0.92,
        crop_midriff=True, skin_mat=m['skin'], neck_collar_mat=m['skin']
    )
    # Glowing hot-pink V-chevron emblem on crop top chest
    hb.add_strip_quads(
        [(-0.145, -0.212, 1.09), (0.0, -0.232, 0.90), (0.145, -0.212, 1.09)],
        0.036, 0.022, m['neon'], ('torso',)
    )
    # Crop top bottom glowing pink hem band
    hb.add_strip_quads(
        [(-0.215, -0.14, 0.815), (-0.11, -0.195, 0.815), (0.0, -0.205, 0.815),
         (0.11, -0.195, 0.815), (0.215, -0.14, 0.815)],
        0.024, 0.018, m['neon'], ('torso',)
    )

    # Arms: bare upper arms, white-grey forearm sport sleeves, dark fingerless gloves & pink cuffs
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['charcoal'], m['dark'], m['neon'],
            muscle=0.86, sleeve_len=0.22, wrist_cuff_mat=m['white']
        )
        # White forearm wrap band
        hb.add_cyl((side * 0.54, 0.0, 1.107), (side * 0.69, 0.0, 1.107),
                   0.084, 0.076, 10, m['white'], ('arm', side))

    # Sleek dark plum-charcoal pants with hot-pink circuit stripes, white calf wraps & pink sneakers
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['pants'], m['pants'], m['white'],
            m['charcoal'], m['white'], m['neon'],
            leg_style='sleek', knee_pad_mat=m['dark'], bulk=0.95
        )
        # Glowing pink angular circuit stripe along outer thigh/knee
        hb.add_strip_quads(
            [(side * 0.285, -0.02, 0.49), (side * 0.292, -0.04, 0.36), (side * 0.275, -0.06, 0.24)],
            0.024, 0.018, m['neon'], ('leg', side), outward_hint=(side, -0.3, 0)
        )

    # Twin glowing hot-pink discs on LEFT hip (side = +1)
    hb.build_hip_discs(+1, m['dark'], m['metal'], m['neon'], hip_x=0.305)
    return hb


# =============================================================================
# 3. SHADE — Cool hooded cyan/teal-blue cyber-striker girl (back-left)
# =============================================================================
def build_shade():
    hb = HeroBuilder('shade')
    m = _common_mats(hb, '#12DCFF', '#18E0FF', skin_hex='#F4C9AE')
    m['hair'] = hb.mats.get('hair', '#243C68', roughness=0.46)
    m['hair_hi'] = hb.mats.get('hair_cyan', '#2CE8FF', roughness=0.32,
                               emission='#20E0FF', emission_strength=1.4)
    m['iris'] = hb.mats.get('iris', '#162844', roughness=0.22)
    m['hood'] = hb.mats.get('hood_white', '#DCE4F0', roughness=0.48, metallic=0.05)
    m['hood_in'] = hb.mats.get('hood_in', '#243A5E', roughness=0.55)
    m['suit'] = hb.mats.get('suit', '#22283A', roughness=0.48, metallic=0.14)

    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=0.86, cheek_width=0.95, head_scale=0.98,
        smile='smirk', eyes_style='cool'
    )

    rig_h = ('rigid', 'head')
    # Sleek angled deep-navy bob haircut framing cheeks + bright glowing cyan inner strands!
    bob_cap = [
        hb.make_profile_ring(0, 0.03, 1.68, 0.338, 0.320, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.04, 1.84, 0.332, 0.322, segs=12, squircle=0.18),
        hb.make_profile_ring(0, 0.045, 1.94, 0.245, 0.255, segs=12, squircle=0.15),
    ]
    hb.add_loft(bob_cap, m['hair'], rig_h, cap_start=True, cap_end=True)

    # Diagonal swept forehead bangs + angled bob cheek panels
    bob_locks = [
        # Side-swept forehead fringe
        ((0.12, -0.18, 1.88), (-0.08, -0.34, 1.76), (-0.28, -0.33, 1.56), 0.095, 0.046, m['hair']),
        ((0.00, -0.20, 1.89), (-0.18, -0.34, 1.74), (-0.32, -0.30, 1.46), 0.085, 0.042, m['hair']),
        # Left & right bob curtains framing face cleanly
        ((-0.24, -0.06, 1.82), (-0.33, -0.14, 1.56), (-0.29, -0.20, 1.32), 0.095, 0.052, m['hair']),
        ((0.24, -0.06, 1.82), (0.33, -0.14, 1.56), (0.29, -0.20, 1.32), 0.095, 0.052, m['hair']),
        # Glowing bright cyan inner bob highlights peeking right next to cheeks!
        ((-0.20, -0.12, 1.76), (-0.27, -0.18, 1.54), (-0.24, -0.22, 1.35), 0.048, 0.032, m['hair_hi']),
        ((0.20, -0.12, 1.76), (0.27, -0.18, 1.54), (0.24, -0.22, 1.35), 0.048, 0.032, m['hair_hi']),
    ]
    for p0, p1, p2, w, th, hm in bob_locks:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.90, 0.025], [th, th * 0.85, 0.015], hm, rig_h)

    # Oversized crisp white futuristic hood UP with stylish peaked crown & glowing cyan rim
    hood_angles = [math.radians(a) for a in range(-125, 130, 25)]
    front_outer, mid_outer, back_outer, peak_back = [], [], [], []
    front_inner, mid_inner = [], []
    for ang in hood_angles:
        sx = math.sin(ang)
        cz = math.cos(ang)
        peak_lift = 0.055 * (max(0.0, cz) ** 3)
        rx_f, rz_f = 0.445, 0.455
        front_outer.append((sx * rx_f, -0.35 + 0.08 * (1.0 - max(0.0, cz)), 1.61 + cz * rz_f + peak_lift))
        front_inner.append((sx * (rx_f - 0.052), -0.32 + 0.08 * (1.0 - max(0.0, cz)), 1.61 + cz * (rz_f - 0.052) + peak_lift * 0.7))
        mid_outer.append((sx * 0.468, 0.08, 1.63 + cz * 0.468 + peak_lift * 1.1))
        mid_inner.append((sx * 0.410, 0.08, 1.63 + cz * 0.410 + peak_lift * 0.7))
        back_outer.append((sx * 0.340, 0.42, 1.64 + cz * 0.360))
        peak_back.append((sx * 0.140, 0.55, 1.68 + cz * 0.180))

    # Build thick closed hood shell (outer + front rim bevel + inner lining + back cap)
    # Loop closed across each cross-section by connecting outer -> inner reversed
    def closed_c_ring(outer, inner):
        return outer + list(reversed(inner))

    hood_rings = [
        closed_c_ring(front_outer, front_inner),
        closed_c_ring(mid_outer, mid_inner),
        closed_c_ring(back_outer, [(p[0] * 0.72, p[1] - 0.06, p[2] - 0.02) for p in back_outer]),
    ]
    hb.add_loft(hood_rings, m['hood'], rig_h, cap_start=True, cap_end=True, smooth=False)
    # Back hood pointed tail cap
    hb.add_loft([back_outer + [(0.0, 0.34, 1.24)], peak_back + [(0.0, 0.46, 1.38)]],
                m['hood'], rig_h, cap_start=False, cap_end=True, smooth=False)
    # Inner dark-blue hood shadow lining
    hb.add_loft([front_inner + [(0.0, -0.18, 1.26)], mid_inner + [(0.0, 0.12, 1.26)]],
                m['hood_in'], rig_h, cap_start=False, cap_end=True, smooth=False)
    # BRIGHT GLOWING ELECTRIC-CYAN INNER HOOD RIM!
    hb.add_strip_quads(front_inner, 0.026, 0.024, m['neon'], rig_h, outward_hint=(0, -1, 0))

    # White cropped hoodie shoulder cowl draped over collarbone (smoothly blended neck_hood!)
    cowl_rings = [
        hb.make_profile_ring(0, 0.02, 1.07, 0.345, 0.265, segs=12, squircle=0.35),
        hb.make_profile_ring(0, 0.02, 1.19, 0.325, 0.255, segs=12, squircle=0.32),
        hb.make_profile_ring(0, 0.03, 1.28, 0.285, 0.245, segs=12, squircle=0.25),
    ]
    hb.add_loft(cowl_rings, m['hood'], ('neck_hood',), cap_start=True, cap_end=True)

    # Sleek dark navy-charcoal bodysuit torso with glowing cyan chest circuit V-lines
    hb.build_torso(
        m['suit'], m['suit'], m['dark'], m['hood'], m['neon'],
        waist_scale=0.86, chest_scale=0.93, shoulder_width=0.94,
        crop_midriff=False, neck_collar_mat=m['hood']
    )
    # Glowing cyan Y-circuit pattern across chest & abdomen
    hb.add_strip_quads(
        [(-0.14, -0.21, 1.08), (0.0, -0.232, 0.94), (0.0, -0.205, 0.66)],
        0.028, 0.018, m['neon'], ('torso',)
    )
    hb.add_strip_quads(
        [(0.14, -0.21, 1.08), (0.0, -0.232, 0.94)],
        0.028, 0.018, m['neon'], ('torso',)
    )

    # Bare athletic arms with white shoulder cowl cap & dark fingerless gloves
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['hood'], m['dark'], m['neon'],
            muscle=0.86, sleeve_len=0.24, wrist_cuff_mat=m['dark']
        )

    # Sleek dark navy-charcoal legs with glowing cyan lightning-bolt stripes & dark cyber-boots
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['suit'], m['suit'], m['dark'],
            m['suit'], m['dark'], m['neon'],
            leg_style='sleek', knee_pad_mat=m['dark'], bulk=0.95
        )
        # Diagonal lightning cyan circuit stripe down thigh & shin
        hb.add_strip_quads(
            [(side * 0.265, -0.04, 0.48), (side * 0.240, -0.095, 0.34),
             (side * 0.275, -0.06, 0.26), (side * 0.235, -0.095, 0.16)],
            0.024, 0.018, m['neon'], ('leg', side), outward_hint=(side * 0.7, -0.7, 0)
        )

    # Twin glowing cyan discs on LEFT hip (side = +1)
    hb.build_hip_discs(+1, m['dark'], m['metal'], m['neon'], hip_x=0.305)
    return hb


# =============================================================================
# 4. STRIKER — Center hero boy with spiky brown hair & electric cyan gear
# =============================================================================
def build_striker():
    hb = HeroBuilder('striker')
    m = _common_mats(hb, '#0AE6FF', '#12E8FF', skin_hex='#F0B48C')
    m['hair'] = hb.mats.get('hair', '#6E3E24', roughness=0.46)
    m['hair_hi'] = hb.mats.get('hair_hi', '#985A36', roughness=0.42)
    m['iris'] = hb.mats.get('iris', '#1688C4', roughness=0.22)
    m['shorts'] = hb.mats.get('shorts', '#252B3C', roughness=0.58)

    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=0.96, cheek_width=1.00, head_scale=1.02,
        smile='open_grin', eyes_style='determined'
    )

    rig_h = ('rigid', 'head')
    # Chunkier chestnut hair base cap seamlessly anchoring all hero spikes
    hair_cap = [
        hb.make_profile_ring(0, 0.03, 1.67, 0.350, 0.328, segs=12, squircle=0.22),
        hb.make_profile_ring(0, 0.035, 1.84, 0.348, 0.335, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.04, 1.95, 0.280, 0.275, segs=12, squircle=0.16),
        hb.make_profile_ring(0, 0.04, 2.00, 0.160, 0.160, segs=12, squircle=0.12),
    ]
    hb.add_loft(hair_cap, m['hair'], rig_h, cap_start=True, cap_end=True)
    hb.build_back_hair_shell(m['hair'], z_bot=1.40, z_top=1.74, width=0.338, depth_back=0.330)

    # ICONIC FULL LAYERED SPIKY HERO HAIR
    spikes = [
        ((0.04, -0.08, 1.92), (-0.10, -0.13, 2.20), (-0.28, -0.14, 2.40), 0.140, 0.078),
        ((-0.08, -0.02, 1.90), (-0.30, -0.04, 2.12), (-0.54, -0.02, 2.24), 0.132, 0.072),
        ((0.14, -0.04, 1.91), (0.08, -0.08, 2.18), (0.02, -0.06, 2.38), 0.128, 0.070),
        ((0.20, 0.02, 1.88), (0.34, 0.02, 2.10), (0.46, 0.04, 2.24), 0.118, 0.064),
        ((-0.02, 0.04, 1.94), (-0.22, 0.04, 2.16), (-0.42, 0.06, 2.32), 0.125, 0.066),
        ((0.14, -0.18, 1.87), (-0.02, -0.34, 1.83), (-0.22, -0.36, 1.72), 0.108, 0.056),
        ((0.24, -0.14, 1.83), (0.14, -0.32, 1.79), (-0.02, -0.36, 1.69), 0.098, 0.052),
        ((-0.14, -0.16, 1.85), (-0.32, -0.26, 1.77), (-0.45, -0.24, 1.64), 0.096, 0.050),
        ((0.02, -0.18, 1.89), (-0.16, -0.32, 1.86), (-0.36, -0.30, 1.78), 0.100, 0.052),
        ((-0.24, 0.04, 1.82), (-0.44, 0.08, 1.92), (-0.58, 0.12, 1.96), 0.104, 0.054),
        ((0.24, 0.06, 1.80), (0.40, 0.12, 1.88), (0.50, 0.16, 1.92), 0.096, 0.050),
        ((0.00, 0.18, 1.90), (-0.06, 0.36, 2.10), (-0.14, 0.50, 2.22), 0.122, 0.064),
        ((0.12, 0.18, 1.86), (0.24, 0.36, 1.98), (0.32, 0.48, 2.04), 0.108, 0.058),
        ((-0.12, 0.20, 1.84), (-0.28, 0.38, 1.90), (-0.40, 0.50, 1.90), 0.108, 0.058),
        ((0.00, 0.22, 1.72), (0.00, 0.38, 1.70), (0.00, 0.48, 1.62), 0.112, 0.056),
    ]
    for p0, p1, p2, w, th in spikes:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.86, 0.016], [th, th * 0.80, 0.014],
                          m['hair'], rig_h, tip_mat_idx=m['hair_hi'])

    hb.build_visor(m['visor'], m['neon'], m['white'], z=1.59, width=0.352, height=0.148,
                   depth_y=-0.340, style='sharp')

    # Heroic athletic torso + tailored curved white vest + electric cyan trim!
    hb.build_torso(
        m['charcoal'], m['shorts'], m['white'], m['silver'], m['neon'],
        waist_scale=0.98, chest_scale=1.05, shoulder_width=1.08,
        crop_midriff=False, neck_collar_mat=m['dark']
    )
    hb.build_vest_panels(
        m['white'], m['neon'], chest_scale=1.05, waist_scale=0.98,
        shoulder_width=1.08, open_gap=0.115, trim_neon=True
    )
    hb.add_box((0.0, 0.095, 1.215), (0.285, 0.175, 0.072), m['white'], ('torso',), bevel=0.016)

    # Arms with white/charcoal armored shoulder pads, glowing cyan stripe & dark fingerless gloves
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['charcoal'], m['dark'], m['neon'],
            muscle=1.02, sleeve_len=0.28, wrist_cuff_mat=m['dark'],
            arm_armor_mat=m['white']
        )

    # Baggy dark athletic shorts with glowing cyan circuit stripe + bare knees + compression shin guards + GLOWING CYAN SNEAKERS!
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['shorts'], m['skin'], m['charcoal'],
            m['white'], m['charcoal'], m['neon'],
            leg_style='shorts', knee_pad_mat=None, bulk=1.02
        )
        # Bold glowing cyan circuit line along shorts outer hem
        hb.add_strip_quads(
            [(side * 0.295, -0.02, 0.48), (side * 0.298, -0.05, 0.37),
             (side * 0.245, -0.115, 0.345), (side * 0.155, -0.125, 0.345)],
            0.024, 0.018, m['neon'], ('leg', side), outward_hint=(side * 0.5, -0.8, 0)
        )
        # Compression shin guard glowing cyan chevron plate
        hb.add_box((side * 0.171, -0.096, 0.205), (0.088, 0.032, 0.085),
                   m['dark'], ('leg', side), bevel=0.008)
        hb.add_box((side * 0.171, -0.112, 0.208), (0.048, 0.018, 0.056),
                   m['neon'], ('leg', side), bevel=0.004)

    # Twin glowing electric-cyan discs cleanly holstered on RIGHT hip (side = -1)
    hb.build_hip_discs(-1, m['dark'], m['white'], m['neon'], hip_x=0.315)
    return hb


# =============================================================================
# 5. BLAZE — Dramatic fiery-orange ponytail & chest X-emblem girl (back-right)
# =============================================================================
def build_blaze():
    hb = HeroBuilder('blaze')
    m = _common_mats(hb, '#FF6E08', '#FF7C10', skin_hex='#F0B28A')
    m['hair'] = hb.mats.get('hair', '#EC5410', roughness=0.44)
    m['hair_hi'] = hb.mats.get('hair_hi', '#FF9820', roughness=0.38,
                               emission='#FF7010', emission_strength=0.30)
    m['iris'] = hb.mats.get('iris', '#D85810', roughness=0.22)
    m['shorts'] = hb.mats.get('shorts', '#282B36', roughness=0.58)
    m['sock'] = hb.mats.get('sock', '#E4E8F0', roughness=0.62)

    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=0.88, cheek_width=0.96, head_scale=0.98,
        smile='open_grin', eyes_style='determined'
    )

    rig_h = ('rigid', 'head')
    # Fiery orange hair cap
    hair_cap = [
        hb.make_profile_ring(0, 0.03, 1.67, 0.340, 0.320, segs=12, squircle=0.20),
        hb.make_profile_ring(0, 0.04, 1.83, 0.335, 0.325, segs=12, squircle=0.18),
        hb.make_profile_ring(0, 0.045, 1.94, 0.250, 0.255, segs=12, squircle=0.15),
    ]
    hb.add_loft(hair_cap, m['hair'], rig_h, cap_start=True, cap_end=True)
    hb.build_back_hair_shell(m['hair'], z_bot=1.39, z_top=1.73, width=0.332, depth_back=0.325)

    # Full sweeping fiery bangs + crown hair blades seamlessly blending into ponytail!
    bangs = [
        ((0.02, -0.18, 1.92), (-0.14, -0.34, 1.80), (-0.30, -0.34, 1.62), 0.102, 0.052),
        ((-0.02, -0.18, 1.92), (0.14, -0.34, 1.80), (0.30, -0.34, 1.62), 0.102, 0.052),
        ((0.00, -0.20, 1.92), (0.04, -0.35, 1.79), (0.08, -0.36, 1.67), 0.078, 0.044),
        ((-0.18, -0.14, 1.84), (-0.34, -0.22, 1.62), (-0.40, -0.22, 1.44), 0.080, 0.044),
        ((0.18, -0.14, 1.84), (0.34, -0.22, 1.62), (0.40, -0.22, 1.44), 0.080, 0.044),
        ((0.10, -0.06, 1.94), (-0.06, 0.04, 2.02), (-0.22, 0.18, 1.98), 0.115, 0.056),
        ((-0.04, -0.06, 1.94), (-0.20, 0.04, 1.98), (-0.32, 0.16, 1.92), 0.105, 0.052),
    ]
    for p0, p1, p2, w, th in bangs:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.85, 0.015], [th, th * 0.80, 0.012],
                          m['hair'], rig_h, tip_mat_idx=m['hair_hi'])

    # MASSIVE DRAMATIC SWEPT-RIGHT FIERY PONYTAIL (-X, +Y, +Z — huge flaming silhouette!)
    hb.add_cyl((-0.10, 0.16, 1.88), (-0.18, 0.24, 1.96), 0.105, 0.095, 10, m['dark'], rig_h)
    flame_pony = [
        ((-0.14, 0.20, 1.94), (-0.34, 0.30, 2.20), (-0.52, 0.38, 2.38), 0.115),
        ((-0.14, 0.20, 1.94), (-0.18, 0.32, 2.22), (-0.22, 0.42, 2.42), 0.105),
        ((-0.16, 0.22, 1.92), (-0.46, 0.30, 2.08), (-0.74, 0.36, 2.18), 0.118),
        ((-0.18, 0.22, 1.88), (-0.48, 0.34, 1.90), (-0.76, 0.42, 1.88), 0.115),
        ((-0.16, 0.24, 1.85), (-0.44, 0.40, 1.74), (-0.66, 0.50, 1.62), 0.105),
        ((-0.14, 0.25, 1.83), (-0.32, 0.46, 1.66), (-0.46, 0.60, 1.48), 0.095),
        ((-0.10, 0.24, 1.88), (-0.14, 0.50, 1.96), (-0.18, 0.68, 1.96), 0.100),
        ((-0.08, 0.22, 1.90), (0.06, 0.42, 2.06), (0.18, 0.56, 2.16), 0.090),
    ]
    for p0, p1, p2, w in flame_pony:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.90, 0.018], [w * 0.55, w * 0.50, 0.014],
                          m['hair'], rig_h, tip_mat_idx=m['hair_hi'])

    # Translucent glowing orange/amber visor
    hb.build_visor(m['visor'], m['neon'], m['dark'], z=1.58, width=0.330, height=0.135, depth_y=-0.330)

    # Dark athletic crop top with exposed midriff + BOLD GLOWING ORANGE X-EMBLEM ON CHEST!
    hb.build_torso(
        m['charcoal'], m['shorts'], m['white'], m['silver'], m['neon'],
        waist_scale=0.87, chest_scale=0.94, shoulder_width=0.95,
        crop_midriff=True, skin_mat=m['skin'], neck_collar_mat=m['skin']
    )
    # Iconic glowing fiery-orange X-emblem right across chest!
    hb.add_strip_quads(
        [(-0.135, -0.215, 1.095), (0.0, -0.236, 0.965), (0.135, -0.215, 0.845)],
        0.038, 0.024, m['neon'], ('torso',)
    )
    hb.add_strip_quads(
        [(0.135, -0.215, 1.095), (0.0, -0.236, 0.965), (-0.135, -0.215, 0.845)],
        0.038, 0.024, m['neon'], ('torso',)
    )

    # Bare athletic arms with dark bicep bands & dark fingerless gloves + orange wrist cuffs
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['charcoal'], m['dark'], m['neon'],
            muscle=0.89, sleeve_len=0.22, wrist_cuff_mat=m['dark'],
            has_bicep_band=True
        )

    # Dark athletic shorts with orange trim + bare knees + tall crisp white athletic socks + orange sneakers!
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['shorts'], m['skin'], m['sock'],
            m['white'], m['silver'], m['neon'],
            leg_style='shorts', knee_pad_mat=None, bulk=0.96
        )
        # Orange glowing stripe along shorts hem & thigh band
        hb.add_strip_quads(
            [(side * 0.285, -0.02, 0.46), (side * 0.285, -0.05, 0.345), (side * 0.16, -0.125, 0.345)],
            0.024, 0.018, m['neon'], ('leg', side), outward_hint=(side * 0.5, -0.8, 0)
        )
        # Dark top cuff ring on tall white athletic socks
        hb.add_cyl((side * 0.171, 0.0, 0.215), (side * 0.171, 0.0, 0.245),
                   0.094, 0.094, 10, m['charcoal'], ('leg', side))

    # Twin glowing fiery-orange discs on RIGHT hip (side = -1)
    hb.build_hip_discs(-1, m['dark'], m['white'], m['neon'], hip_x=0.305)
    return hb


# =============================================================================
# 6. VOLT — Skater/scout kid with baseball cap, silver hair & neon lime gear (front-right)
# =============================================================================
def build_volt():
    hb = HeroBuilder('volt')
    m = _common_mats(hb, '#7EFF08', '#78FF08', skin_hex='#F6CCAA')
    m['hair'] = hb.mats.get('hair', '#E6ECF6', roughness=0.44)
    m['iris'] = hb.mats.get('iris', '#48B818', roughness=0.22)
    m['cap'] = hb.mats.get('cap_dark', '#2A303E', roughness=0.55)
    m['sleeve'] = hb.mats.get('sleeve_grey', '#CED6E4', roughness=0.52)
    m['pants'] = hb.mats.get('pants', '#262B38', roughness=0.62)

    hb.build_stylized_head(
        m['skin'], m['dark'], m['eye_w'], m['iris'], m['hair'],
        jaw_width=0.90, cheek_width=0.98, head_scale=1.01,
        smile='smirk', eyes_style='determined'
    )

    rig_h = ('rigid', 'head')
    # SCULPTED FUTURISTIC BASEBALL CAP (dark crown + crisp white forward brim + glowing neon-lime chevron!)
    cap_rings = [
        hb.make_profile_ring(0, 0.01, 1.72, 0.362, 0.352, segs=12, squircle=0.25),
        hb.make_profile_ring(0, 0.015, 1.85, 0.352, 0.348, segs=12, squircle=0.22),
        hb.make_profile_ring(0, 0.02, 1.96, 0.285, 0.285, segs=12, squircle=0.18),
        hb.make_profile_ring(0, 0.02, 2.02, 0.165, 0.168, segs=12, squircle=0.12),
    ]
    hb.add_loft(cap_rings, m['cap'], rig_h, cap_start=True, cap_end=True)
    # Cap top button
    hb.add_box((0.0, 0.02, 2.035), (0.065, 0.065, 0.028), m['neon'], rig_h, bevel=0.008)

    # Crisp WHITE curved forward baseball cap brim (facing -Y!)
    brim_pts_in = [
        (-0.30, -0.26, 1.725), (-0.18, -0.34, 1.735), (0.0, -0.365, 1.740),
        (0.18, -0.34, 1.735), (0.30, -0.26, 1.725),
    ]
    brim_pts_out = [
        (-0.32, -0.44, 1.700), (-0.20, -0.56, 1.712), (0.0, -0.605, 1.718),
        (0.20, -0.56, 1.712), (0.32, -0.44, 1.700),
    ]
    brim_top_in = [(p[0], p[1], p[2] + 0.032) for p in brim_pts_in]
    brim_top_out = [(p[0], p[1], p[2] + 0.022) for p in brim_pts_out]
    hb.add_loft(
        [brim_pts_in + list(reversed(brim_top_in)), brim_pts_out + list(reversed(brim_top_out))],
        m['white'], rig_h, cap_start=True, cap_end=True
    )

    # Bold glowing neon-lime chevron stripe up center front of cap crown!
    hb.add_strip_quads(
        [(0.0, -0.355, 1.755), (0.0, -0.345, 1.875), (0.0, -0.245, 1.985), (0.0, -0.05, 2.025)],
        0.062, 0.026, m['neon'], rig_h, outward_hint=(0, -0.7, 0.7)
    )

    # Dramatic spiky SILVER-WHITE hair tufts poking out from under BOTH sides & back of cap!
    hb.build_back_hair_shell(m['hair'], z_bot=1.42, z_top=1.73, width=0.335, depth_back=0.328)
    tufts = [
        # Right side (-X) tufts bursting outward!
        ((-0.28, -0.05, 1.72), (-0.48, -0.08, 1.74), (-0.64, -0.06, 1.80), 0.095, 0.048),
        ((-0.28, 0.06, 1.70), (-0.48, 0.12, 1.66), (-0.62, 0.16, 1.62), 0.088, 0.045),
        ((-0.24, -0.18, 1.70), (-0.38, -0.26, 1.62), (-0.46, -0.26, 1.50), 0.075, 0.038),
        # Left side (+X) tufts bursting outward!
        ((0.28, -0.05, 1.72), (0.48, -0.08, 1.74), (0.64, -0.06, 1.80), 0.095, 0.048),
        ((0.28, 0.06, 1.70), (0.48, 0.12, 1.66), (0.62, 0.16, 1.62), 0.088, 0.045),
        ((0.24, -0.18, 1.70), (0.38, -0.26, 1.62), (0.46, -0.26, 1.50), 0.075, 0.038),
        # Back spiky skater hair tufts!
        ((0.00, 0.24, 1.70), (0.00, 0.44, 1.66), (0.00, 0.58, 1.58), 0.100, 0.048),
        ((-0.14, 0.22, 1.68), (-0.28, 0.40, 1.60), (-0.38, 0.52, 1.50), 0.088, 0.044),
        ((0.14, 0.22, 1.68), (0.28, 0.40, 1.60), (0.38, 0.52, 1.50), 0.088, 0.044),
    ]
    for p0, p1, p2, w, th in tufts:
        hb.add_hair_spike([p0, p1, p2], [w, w * 0.85, 0.015], [th, th * 0.80, 0.012],
                          m['hair'], rig_h)

    # Translucent glowing neon-lime visor tucked cleanly under cap brim!
    hb.build_visor(m['visor'], m['neon'], m['dark'], z=1.585, width=0.338, height=0.135, depth_y=-0.335)

    # Dark & white tailored skater athletic vest with glowing neon-lime V-chest accent!
    hb.build_torso(
        m['charcoal'], m['pants'], m['dark'], m['white'], m['neon'],
        waist_scale=0.93, chest_scale=0.98, shoulder_width=0.98,
        crop_midriff=False, neck_collar_mat=m['white']
    )
    hb.build_vest_panels(
        m['white'], m['neon'], chest_scale=0.98, waist_scale=0.93,
        shoulder_width=0.98, open_gap=0.115, trim_neon=False
    )
    # Neon lime V-accent on chest
    hb.add_strip_quads(
        [(-0.125, -0.205, 1.09), (0.0, -0.222, 0.885), (0.125, -0.205, 1.09)],
        0.036, 0.020, m['neon'], ('torso',)
    )

    # Short light-grey sleeves, bare forearms, dark fingerless gloves & bright neon-lime wrist cuffs
    for side in (-1, 1):
        hb.build_arm(
            side, m['skin'], m['sleeve'], m['dark'], m['neon'],
            muscle=0.91, sleeve_len=0.34, wrist_cuff_mat=m['dark']
        )

    # Dark cargo/athletic pants with bold glowing neon-lime leg bands & lime-sole skater sneakers!
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['pants'], m['pants'], m['dark'],
            m['charcoal'], m['white'], m['neon'],
            leg_style='baggy', knee_pad_mat=m['dark'], bulk=0.99
        )
        # Bold glowing neon-lime wrap bands on thigh & shin
        hb.add_cyl((side * 0.171, 0.0, 0.365), (side * 0.171, 0.0, 0.405),
                   0.132, 0.132, 10, m['neon'], ('leg', side))
        hb.add_cyl((side * 0.171, 0.0, 0.205), (side * 0.171, 0.0, 0.242),
                   0.116, 0.116, 10, m['neon'], ('leg', side))

    # Twin glowing neon-lime discs holstered slightly back on RIGHT hip (side = -1)
    hb.build_hip_discs(-1, m['dark'], m['metal'], m['neon'],
                       y_offset=0.055, z_center=0.525, tilt_back=-0.22, hip_x=0.315)
    return hb


# =============================================================================
# 7. PHANTOM — Mysterious cyber-helmeted electric-violet player (far-right)
# =============================================================================
def build_phantom():
    hb = HeroBuilder('phantom')
    m = _common_mats(hb, '#B438FF', '#C44CFF')
    m['obsidian'] = hb.mats.get('obsidian', '#221A36', roughness=0.38, metallic=0.28)
    m['armor'] = hb.mats.get('armor_white', '#E4EAF6', roughness=0.28, metallic=0.18)
    m['visor_glow'] = hb.mats.get('visor_glow', '#CC48FF', roughness=0.12, metallic=0.0,
                                  emission='#C038FF', emission_strength=3.6)
    m['suit'] = hb.mats.get('suit', '#251E38', roughness=0.52, metallic=0.15)

    # Armored dark cyber-neck
    neck_rings = [
        hb.make_profile_ring(0, 0.01, 1.15, 0.125, 0.120, segs=8),
        hb.make_profile_ring(0, 0.005, 1.25, 0.118, 0.115, segs=8),
        hb.make_profile_ring(0, 0.0, 1.35, 0.120, 0.118, segs=8),
    ]
    hb.add_loft(neck_rings, m['obsidian'], ('neck',), cap_start=True, cap_end=True)

    # FULL FUTURISTIC CYBER-HELMET (no human face! Deep dark-violet base + white armor plates + GLOWING V-VISOR SLIT!)
    rig_h = ('rigid', 'head')
    helm_slices = [
        (1.275, -0.055, 0.135, 0.165, 0.35),
        (1.360, -0.035, 0.255, 0.275, 0.38),
        (1.485, -0.015, 0.335, 0.345, 0.36),
        (1.625,  0.000, 0.355, 0.365, 0.34),
        (1.775,  0.015, 0.340, 0.360, 0.30),
        (1.905,  0.030, 0.255, 0.285, 0.22),
        (1.975,  0.040, 0.145, 0.175, 0.15),
    ]
    h_rings = [
        hb.make_profile_ring(0, cy, z, rx, ry, segs=12, front_flat=0.35, squircle=sq)
        for (z, cy, rx, ry, sq) in helm_slices
    ]
    hb.add_loft(h_rings, m['obsidian'], rig_h, cap_start=True, cap_end=True)

    # Crisp white/silver armored helmet plates (brow crest, cheeks, crown fin, ear pods!)
    # Top aerodynamic white crown crest
    crest_pts = [
        (0.0, -0.325, 1.75), (0.0, -0.22, 1.93), (0.0, 0.04, 2.005),
        (0.0, 0.26, 1.94), (0.0, 0.37, 1.76), (0.0, 0.33, 1.54),
    ]
    hb.add_strip_quads(crest_pts, 0.165, 0.055, m['armor'], rig_h, outward_hint=(0, 0, 1))
    # Side white cheek & jaw armor shells
    for side in (-1, 1):
        hb.add_box((side * 0.285, -0.06, 1.53), (0.145, 0.345, 0.285),
                   m['armor'], rig_h, rot=(0.12, side * 0.14, side * 0.22), bevel=0.025)
        hb.add_box((side * 0.245, 0.12, 1.76), (0.165, 0.285, 0.225),
                   m['armor'], rig_h, rot=(-0.15, -side * 0.22, -side * 0.15), bevel=0.025)
        # Sleek armored ear sensor pod with violet glow dot
        hb.add_cyl((side * 0.34, 0.03, 1.59), (side * 0.395, 0.03, 1.59),
                   0.095, 0.075, 10, m['armor'], rig_h)
        hb.add_cyl((side * 0.392, 0.03, 1.59), (side * 0.408, 0.03, 1.59),
                   0.045, 0.042, 10, m['visor_glow'], rig_h)

    # ICONIC GLOWING ELECTRIC-VIOLET V-SHAPED VISOR SLIT across dark faceplate!
    # Main dramatic V chevron
    hb.add_strip_quads(
        [(-0.235, -0.265, 1.695), (-0.135, -0.345, 1.635), (0.0, -0.368, 1.445),
         (0.135, -0.345, 1.635), (0.235, -0.265, 1.695)],
        0.044, 0.028, m['visor_glow'], rig_h, outward_hint=(0, -1, 0)
    )
    # Upper glowing brow accent line
    hb.add_strip_quads(
        [(-0.185, -0.310, 1.735), (0.0, -0.352, 1.675), (0.185, -0.310, 1.735)],
        0.022, 0.020, m['visor_glow'], rig_h, outward_hint=(0, -1, 0)
    )

    # Draped dark-violet futuristic hood cowl resting around neck/upper back!
    cowl_rings = [
        hb.make_profile_ring(0, 0.04, 1.12, 0.345, 0.285, segs=12, squircle=0.35),
        hb.make_profile_ring(0, 0.06, 1.24, 0.325, 0.295, segs=12, squircle=0.30),
        hb.make_profile_ring(0, 0.08, 1.31, 0.255, 0.245, segs=12, squircle=0.25),
    ]
    hb.add_loft(cowl_rings, m['obsidian'], ('neck_hood',), cap_start=True, cap_end=True)

    # Armored futuristic white/silver jacket over dark-violet undersuit!
    hb.build_torso(
        m['armor'], m['suit'], m['obsidian'], m['armor'], m['neon'],
        waist_scale=0.96, chest_scale=1.06, shoulder_width=1.10,
        crop_midriff=False, neck_collar_mat=m['obsidian']
    )
    # Dark obsidian V-panel on center chest & glowing violet vertical core lines
    hb.add_box((0.0, -0.185, 0.935), (0.175, 0.115, 0.455),
               m['obsidian'], ('torso',), bevel=0.018)
    for side in (-1, 1):
        hb.add_strip_quads(
            [(side * 0.095, -0.242, 0.72), (side * 0.105, -0.250, 0.96), (side * 0.135, -0.235, 1.14)],
            0.026, 0.020, m['neon'], ('torso',)
        )

    # Segmented white cyber-jacket arms with white shoulder pauldrons & FULL dark cyber-gloves
    for side in (-1, 1):
        hb.build_arm(
            side, m['armor'], m['armor'], m['obsidian'], m['neon'],
            muscle=1.00, sleeve_len=0.70, wrist_cuff_mat=m['obsidian'],
            arm_armor_mat=m['armor'], full_glove=True
        )
        # Sleek forearm violet strip
        hb.add_box((side * 0.565, -0.082, 1.107), (0.165, 0.028, 0.042),
                   m['neon'], ('arm', side), bevel=0.005)

    # Dark armored obsidian-violet pants with glowing violet vertical shin stripes & white armor plates
    for side in (-1, 1):
        hb.build_leg_and_sneaker(
            side, m['suit'], m['suit'], m['obsidian'],
            m['obsidian'], m['armor'], m['neon'],
            leg_style='sleek', knee_pad_mat=m['armor'], bulk=1.03
        )
        # Vertical glowing electric-violet shin circuit stripe!
        hb.add_strip_quads(
            [(side * 0.275, -0.04, 0.47), (side * 0.268, -0.055, 0.30), (side * 0.252, -0.065, 0.16)],
            0.028, 0.020, m['neon'], ('leg', side), outward_hint=(side * 0.8, -0.6, 0)
        )
        # White shin armor plate
        hb.add_box((side * 0.171, -0.102, 0.195), (0.098, 0.038, 0.095),
                   m['armor'], ('leg', side), bevel=0.010)

    # Twin glowing electric-violet discs on RIGHT hip (side = -1)
    hb.build_hip_discs(-1, m['obsidian'], m['armor'], m['neon'], hip_x=0.315)
    return hb


HERO_REGISTRY = [
    {
        'id': 'titan',
        'name': 'Titan',
        'role': 'Heavy Powerhouse',
        'accent': '#FFB618',
        'builder': build_titan,
        'notes': 'Broad muscular build, spiky dread-ponytail with glowing gold band, sculpted goatee/beard, glowing amber visor, white/charcoal athletic vest with gold stripes, baggy joggers, twin gold discs on right hip.'
    },
    {
        'id': 'pulse',
        'name': 'Pulse',
        'role': 'Agile Striker',
        'accent': '#FF2C90',
        'builder': build_pulse,
        'notes': 'Vibrant hot-pink spiky high ponytail & swept bangs, white & glowing-pink sport headphones, translucent hot-pink visor, dark crop top with pink V-chevron, white forearm wraps, pink-circuit pants, twin pink discs on left hip.'
    },
    {
        'id': 'shade',
        'name': 'Shade',
        'role': 'Stealth Tactician',
        'accent': '#20E0FF',
        'builder': build_shade,
        'notes': 'Navy-blue bob with glowing cyan inner highlights, oversized crisp white hood UP with dark-blue cavity & glowing cyan rim, sleek dark bodysuit with cyan Y-circuit & lightning leg stripes, twin cyan discs on left hip.'
    },
    {
        'id': 'striker',
        'name': 'Striker',
        'role': 'All-Rounder Captain',
        'accent': '#18E8FF',
        'builder': build_striker,
        'notes': 'Iconic spiky chestnut-brown swept hero hair, translucent electric-cyan wrap visor, confident grin, white/silver armored vest & shoulder pads, dark athletic shorts with cyan circuit hem, compression shin guards, glowing cyan-sole sneakers, twin cyan discs on right hip.'
    },
    {
        'id': 'blaze',
        'name': 'Blaze',
        'role': 'High-Speed Attacker',
        'accent': '#FF7A14',
        'builder': build_blaze,
        'notes': 'Massive dramatic fiery-orange spiky side-ponytail with golden tips, translucent orange visor, joyful open grin, dark crop top with bold glowing orange X-emblem, dark shorts with orange trim, tall white athletic socks, twin orange discs on right hip.'
    },
    {
        'id': 'volt',
        'name': 'Volt',
        'role': 'Skater Scout',
        'accent': '#8CFF1A',
        'builder': build_volt,
        'notes': 'Dark charcoal & white baseball cap with glowing neon-lime crown chevron, spiky silver-white side & back hair tufts, translucent neon-lime visor, dark/white skater vest with lime V-accent, cargo pants with neon-lime bands, lime-sole sneakers, twin lime discs on right back-hip.'
    },
    {
        'id': 'phantom',
        'name': 'Phantom',
        'role': 'Cyber Enforcer',
        'accent': '#BC48FF',
        'builder': build_phantom,
        'notes': 'Full obsidian-violet & white armored cyber-helmet with intense glowing violet V-shaped visor slit, draped dark hood cowl, white armored futuristic jacket & shoulder pauldrons, full dark gloves, armored violet-striped pants & boots, twin violet discs on right hip.'
    },
]
