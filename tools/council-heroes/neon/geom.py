"""Procedural low-poly stylized BMesh toolkit & Rig_Medium skinning engine for NEON council heroes."""
import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


RIG_BONES = [
    'root', 'hips', 'spine', 'chest', 'head',
    'upperarm.l', 'lowerarm.l', 'wrist.l', 'hand.l', 'handslot.l',
    'upperarm.r', 'lowerarm.r', 'wrist.r', 'hand.r', 'handslot.r',
    'upperleg.l', 'lowerleg.l', 'foot.l', 'toes.l',
    'upperleg.r', 'lowerleg.r', 'foot.r', 'toes.r',
]


def srgb_to_linear(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def hex_rgba(hex_str, alpha=1.0):
    h = hex_str.lstrip('#')
    r = srgb_to_linear(int(h[0:2], 16) / 255.0)
    g = srgb_to_linear(int(h[2:4], 16) / 255.0)
    b = srgb_to_linear(int(h[4:6], 16) / 255.0)
    return (r, g, b, alpha)


def smoothstep(edge0, edge1, x):
    if edge1 == edge0:
        return 1.0 if x >= edge1 else 0.0
    t = max(0.0, min(1.0, (x - edge0) / (edge1 - edge0)))
    return t * t * (3.0 - 2.0 * t)


class MatLib:
    """Manages clean embedded PBR materials for one hero mesh."""

    def __init__(self, prefix):
        self.prefix = prefix
        self.mats = []
        self.by_key = {}

    def get(self, key, color, roughness=0.58, metallic=0.0,
            emission=None, emission_strength=0.0, alpha=1.0, coat=0.0):
        if key in self.by_key:
            return self.by_key[key]
        mat = bpy.data.materials.new(name=f"{self.prefix}_{key}")
        mat.use_nodes = True
        bsdf = mat.node_tree.nodes.get('Principled BSDF')
        rgba = hex_rgba(color, 1.0) if isinstance(color, str) else color
        bsdf.inputs['Base Color'].default_value = (rgba[0], rgba[1], rgba[2], 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if 'Coat Weight' in bsdf.inputs and coat > 0.0:
            bsdf.inputs['Coat Weight'].default_value = coat
        if emission is not None and emission_strength > 0.0:
            ec = hex_rgba(emission, 1.0) if isinstance(emission, str) else emission
            bsdf.inputs['Emission Color'].default_value = (ec[0], ec[1], ec[2], 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
        if alpha < 0.999:
            bsdf.inputs['Alpha'].default_value = alpha
            if hasattr(mat, 'blend_method'):
                mat.blend_method = 'BLEND'
            if hasattr(mat, 'surface_render_method'):
                mat.surface_render_method = 'BLENDED'
            mat.use_backface_culling = False
        idx = len(self.mats)
        self.mats.append(mat)
        self.by_key[key] = idx
        return idx


class HeroBuilder:
    """Accumulates tagged stylized geometry parts into a single cleanly skinned Body mesh."""

    def __init__(self, hero_id):
        self.hero_id = hero_id
        self.mats = MatLib(hero_id)
        self.bm = bmesh.new()
        self.rig_layer = self.bm.verts.layers.int.new('rig_tag')
        self.rig_modes = []
        self.rig_mode_to_id = {}

    def _tag(self, rig_mode):
        if rig_mode not in self.rig_mode_to_id:
            self.rig_mode_to_id[rig_mode] = len(self.rig_modes)
            self.rig_modes.append(rig_mode)
        return self.rig_mode_to_id[rig_mode]

    def _tag_verts(self, verts, rig_mode):
        tid = self._tag(rig_mode)
        for v in verts:
            v[self.rig_layer] = tid

    def _style_faces(self, faces, mat_idx, smooth=False):
        for f in faces:
            f.material_index = mat_idx
            f.smooth = smooth

    # ---------- Primitive Sculpting Helpers ----------

    def add_loft(self, rings, mat_idx, rig_mode, cap_start=True, cap_end=True,
                 smooth=False, ring_mats=None):
        """
        Loft a sequence of 3D point loops (each loop same length N).
        ring_mats: optional list of material indices for each quad band (len = len(rings)-1).
        """
        n = len(rings[0])
        bm = self.bm
        v_rings = []
        all_verts = []
        for pts in rings:
            vr = [bm.verts.new(Vector(p)) for p in pts]
            v_rings.append(vr)
            all_verts.extend(vr)
        self._tag_verts(all_verts, rig_mode)

        new_faces = []
        for i in range(len(v_rings) - 1):
            r0 = v_rings[i]
            r1 = v_rings[i + 1]
            band_mat = ring_mats[i] if (ring_mats and i < len(ring_mats)) else mat_idx
            for j in range(n):
                jn = (j + 1) % n
                try:
                    f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.material_index = band_mat
                    f.smooth = smooth
                    new_faces.append(f)
                except ValueError:
                    pass
        if cap_start and len(v_rings[0]) >= 3:
            try:
                f = bm.faces.new(list(reversed(v_rings[0])))
                f.material_index = ring_mats[0] if (ring_mats and len(ring_mats) > 0) else mat_idx
                f.smooth = smooth
                new_faces.append(f)
            except ValueError:
                pass
        if cap_end and len(v_rings[-1]) >= 3:
            try:
                f = bm.faces.new(v_rings[-1])
                f.material_index = ring_mats[-1] if (ring_mats and len(ring_mats) > 0) else mat_idx
                f.smooth = smooth
                new_faces.append(f)
            except ValueError:
                pass
        bmesh.ops.recalc_face_normals(bm, faces=new_faces)
        return all_verts, new_faces

    def add_box(self, center, size, mat_idx, rig_mode, rot=(0, 0, 0), bevel=0.0, smooth=False):
        """Chamfered stylized box."""
        bm = self.bm
        sx, sy, sz = size
        m = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((sx, sy, sz, 1.0))
        ret = bmesh.ops.create_cube(bm, size=1.0, matrix=m)
        verts = ret['verts']
        edges = list({e for v in verts for e in v.link_edges})
        faces = list({f for v in verts for f in v.link_faces})
        if bevel > 0.0:
            res = bmesh.ops.bevel(bm, geom=edges, offset=bevel, segments=1,
                                  affect='EDGES', clamp_overlap=True)
            verts = [v for v in (set(verts) | set(res['verts'])) if v.is_valid]
            faces = list({f for v in verts for f in v.link_faces if f.is_valid})
        self._tag_verts(verts, rig_mode)
        self._style_faces(faces, mat_idx, smooth=smooth)
        return verts, faces

    def add_cyl(self, p0, p1, r0, r1, segs, mat_idx, rig_mode,
                cap0=True, cap1=True, squash_y=1.0, smooth=False):
        """Oriented tapered cylinder/prism between p0 and p1."""
        v0, v1 = Vector(p0), Vector(p1)
        axis = v1 - v0
        length = axis.length
        if length < 1e-6:
            return [], []
        z_dir = axis.normalized()
        up = Vector((0, 0, 1)) if abs(z_dir.z) < 0.92 else Vector((0, 1, 0))
        x_dir = up.cross(z_dir).normalized()
        y_dir = z_dir.cross(x_dir).normalized()

        ring0, ring1 = [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs + math.pi / segs
            ca, sa = math.cos(a), math.sin(a)
            ring0.append(v0 + x_dir * (ca * r0) + y_dir * (sa * r0 * squash_y))
            ring1.append(v1 + x_dir * (ca * r1) + y_dir * (sa * r1 * squash_y))
        return self.add_loft([ring0, ring1], mat_idx, rig_mode,
                             cap_start=cap0, cap_end=cap1, smooth=smooth)

    def add_octa_sphere(self, center, radii, mat_idx, rig_mode, segs=10, rings_n=6,
                        rot=(0, 0, 0), smooth=False):
        """Stylized faceted ellipsoid."""
        bm = self.bm
        rx, ry, rz = radii
        m = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ Matrix.Diagonal((rx, ry, rz, 1.0))
        ret = bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings_n, radius=1.0, matrix=m)
        verts = ret['verts']
        faces = list({f for v in verts for f in v.link_faces})
        self._tag_verts(verts, rig_mode)
        self._style_faces(faces, mat_idx, smooth=smooth)
        return verts, faces

    def add_hair_spike(self, points, widths, thicknesses, mat_idx, rig_mode,
                       tip_mat_idx=None, ridge_dir=None):
        """
        Builds a crisp chiseled low-poly diamond/pentagonal hair blade following a 3D spine curve.
        points: list of 3D Vector/tuple along spike from root to tip (len >= 3).
        widths: half-width per point.
        thicknesses: half-thickness per point.
        """
        pts = [Vector(p) for p in points]
        n_pts = len(pts)
        bm = self.bm
        v_rings = []
        all_verts = []
        faces = []

        # Cross-section: 4-point crisp diamond (left, top-ridge, right, bottom-belly)
        for i in range(n_pts - 1):
            p = pts[i]
            if i == 0:
                tang = (pts[1] - pts[0]).normalized()
            else:
                tang = (pts[min(i + 1, n_pts - 1)] - pts[i - 1]).normalized()
            if ridge_dir is not None:
                up_hint = Vector(ridge_dir).normalized()
            else:
                # point ridge generally outward from head center (0, 0, 1.60)
                out = p - Vector((0.0, 0.0, 1.60))
                up_hint = out.normalized() if out.length > 0.05 else Vector((0, 0, 1))
            side = tang.cross(up_hint)
            if side.length < 1e-4:
                side = tang.cross(Vector((0, 1, 0)))
            if side.length < 1e-4:
                side = Vector((1, 0, 0))
            side.normalize()
            normal = side.cross(tang).normalized()

            w = widths[i]
            th = thicknesses[i]
            ring_pts = [
                p - side * w,
                p + normal * th * 1.15,
                p + side * w,
                p - normal * th * 0.75,
            ]
            vr = [bm.verts.new(rp) for rp in ring_pts]
            v_rings.append(vr)
            all_verts.extend(vr)

        tip_v = bm.verts.new(pts[-1])
        all_verts.append(tip_v)
        self._tag_verts(all_verts, rig_mode)

        for i in range(len(v_rings) - 1):
            r0, r1 = v_rings[i], v_rings[i + 1]
            m_use = tip_mat_idx if (tip_mat_idx is not None and i >= len(v_rings) - 2) else mat_idx
            for j in range(4):
                jn = (j + 1) % 4
                try:
                    f = bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
                    f.material_index = m_use
                    f.smooth = False
                    faces.append(f)
                except ValueError:
                    pass
        # Connect last ring to sharp tip
        last_r = v_rings[-1]
        m_tip = tip_mat_idx if tip_mat_idx is not None else mat_idx
        for j in range(4):
            jn = (j + 1) % 4
            try:
                f = bm.faces.new((last_r[j], last_r[jn], tip_v))
                f.material_index = m_tip
                f.smooth = False
                faces.append(f)
            except ValueError:
                pass
        # Cap root
        try:
            f = bm.faces.new(list(reversed(v_rings[0])))
            f.material_index = mat_idx
            f.smooth = False
            faces.append(f)
        except ValueError:
            pass
        bmesh.ops.recalc_face_normals(bm, faces=faces)
        return all_verts, faces

    def add_strip_quads(self, curve_pts, width, thickness, mat_idx, rig_mode, outward_hint=None):
        """Raised 3D glowing neon circuit/trim ribbon along a 3D polyline."""
        pts = [Vector(p) for p in curve_pts]
        if len(pts) < 2:
            return [], []
        rings = []
        for i, p in enumerate(pts):
            if i == 0:
                t = (pts[1] - pts[0]).normalized()
            elif i == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = ((pts[i + 1] - pts[i]).normalized() + (pts[i] - pts[i - 1]).normalized())
                t = t.normalized() if t.length > 1e-4 else Vector((0, 0, 1))
            if outward_hint is not None:
                n = Vector(outward_hint).normalized()
            else:
                n = Vector((p.x, p.y, 0.0))
                n = n.normalized() if n.length > 1e-4 else Vector((0, -1, 0))
            b = t.cross(n)
            if b.length < 1e-4:
                b = t.cross(Vector((0, 0, 1)))
            b.normalize()
            n = b.cross(t).normalized()
            hw = width * 0.5
            ht = thickness * 0.5
            rings.append([
                p - b * hw - n * ht,
                p + b * hw - n * ht,
                p + b * hw + n * ht,
                p - b * hw + n * ht,
            ])
        return self.add_loft(rings, mat_idx, rig_mode, cap_start=True, cap_end=True, smooth=False)

    # ---------- Shared Hero Anatomy Builders ----------

    def make_profile_ring(self, cx, cy, z, rx, ry, segs=10, front_flat=0.0,
                          back_flat=0.0, squircle=0.0, jaw_taper=0.0):
        """Generates a clean stylized anatomical cross-section ring at height z."""
        pts = []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs + math.pi / segs
            ca = math.cos(a)
            sa = math.sin(a)
            # Squircle blend for faceted athletic silhouettes
            if squircle > 0.0:
                p = 2.0 / (1.0 + squircle * 0.7)
                sx = math.copysign(abs(ca) ** p, ca)
                sy = math.copysign(abs(sa) ** p, sa)
                ca = ca * (1.0 - squircle) + sx * squircle
                sa = sa * (1.0 - squircle) + sy * squircle
            x = ca * rx
            y = sa * ry
            # Front is -Y, back is +Y
            if y < 0.0 and front_flat > 0.0:
                y *= (1.0 - front_flat * 0.25)
            if y > 0.0 and back_flat > 0.0:
                y *= (1.0 - back_flat * 0.25)
            if y < 0.0 and jaw_taper > 0.0:
                x *= (1.0 - jaw_taper * (-sa) * 0.25)
            pts.append((cx + x, cy + y, z))
        return pts

    def build_stylized_head(self, skin_mat, dark_mat, white_mat, iris_mat,
                            brow_mat, jaw_width=1.0, cheek_width=1.0,
                            head_scale=1.0, smile='grin', has_beard=False,
                            beard_mat=None, eyes_style='determined'):
        """
        Builds an expressive KayKit-proportioned faceted stylized head centered at Z~1.58,
        facing -Y, with ears, nose, brows, 3D multi-layer eyes, and sculpted mouth.
        """
        s = head_scale
        jw = jaw_width
        cw = cheek_width
        rig = ('rigid', 'head')

        # Neck (smoothly blended between chest and head!)
        neck_rings = [
            self.make_profile_ring(0, 0.01, 1.16, 0.112 * s, 0.108 * s, segs=12),
            self.make_profile_ring(0, 0.005, 1.24, 0.102 * s, 0.098 * s, segs=12),
            self.make_profile_ring(0, 0.0, 1.33, 0.105 * s, 0.102 * s, segs=12),
        ]
        self.add_loft(neck_rings, skin_mat, ('neck',), cap_start=True, cap_end=True, smooth=True)

        # Main sculpted stylized head loft (Z = 1.275 chin -> 1.94 crown)
        # Smooth-shaded 16-segment silhouette so skin looks clean, warm, and charming!
        head_slices = [
            # z,    cy,     rx,           ry,          front_flat, squircle, jaw_taper
            (1.275, -0.045, 0.090*jw*s,   0.100*s,     0.15, 0.20, 0.35),
            (1.335, -0.032, 0.200*jw*s,   0.222*s,     0.22, 0.22, 0.28),
            (1.425, -0.014, 0.292*cw*s,   0.288*s,     0.28, 0.22, 0.15),
            (1.535,  0.000, 0.324*cw*s,   0.314*s,     0.28, 0.20, 0.04),
            (1.665,  0.005, 0.334*cw*s,   0.326*s,     0.22, 0.18, 0.0),
            (1.795,  0.012, 0.314*cw*s,   0.314*s,     0.15, 0.15, 0.0),
            (1.895,  0.015, 0.235*cw*s,   0.245*s,     0.08, 0.10, 0.0),
            (1.945,  0.015, 0.125*cw*s,   0.135*s,     0.0,  0.08, 0.0),
        ]
        rings = [
            self.make_profile_ring(0, cy, z, rx, ry, segs=16,
                                   front_flat=ff, squircle=sq, jaw_taper=jt)
            for (z, cy, rx, ry, ff, sq, jt) in head_slices
        ]
        self.add_loft(rings, skin_mat, rig, cap_start=True, cap_end=True, smooth=True)

        # Stylized ears on +/-X
        for side in (-1, 1):
            ex = side * 0.320 * cw * s
            self.add_box((ex, 0.015, 1.545), (0.062 * s, 0.090 * s, 0.130 * s),
                         skin_mat, rig, rot=(0.0, side * 0.12, side * 0.22), bevel=0.018, smooth=True)

        # Cute sculpted stylized nose
        self.add_box((0.0, -0.304 * s, 1.500), (0.044 * s, 0.056 * s, 0.062 * s),
                     skin_mat, rig, rot=(0.30, 0.0, 0.0), bevel=0.014, smooth=True)

        # Expressive 3D Eyes (placed cleanly on front face at Y ~ -0.286..-0.306)
        eye_z = 1.572
        eye_x = 0.118 * cw * s
        eye_y = -0.288 * s
        for side in (-1, 1):
            ex = side * eye_x
            if eyes_style == 'cool':
                # Sleek confident half-lidded eyes (Shade)
                self.add_box((ex, eye_y - 0.008, eye_z + 0.024), (0.102 * s, 0.032 * s, 0.022 * s),
                             dark_mat, rig, rot=(0.0, side * 0.10, side * 0.18), bevel=0.005)
                self.add_box((ex, eye_y - 0.003, eye_z - 0.002), (0.088 * s, 0.028 * s, 0.038 * s),
                             white_mat, rig, rot=(0.0, 0.0, side * 0.16), bevel=0.006)
                self.add_box((ex - side * 0.004, eye_y - 0.012, eye_z - 0.003),
                             (0.050 * s, 0.024 * s, 0.036 * s),
                             iris_mat, rig, rot=(0.0, 0.0, side * 0.16), bevel=0.005)
                self.add_box((ex + side * 0.014, eye_y - 0.018, eye_z + 0.006),
                             (0.016 * s, 0.012 * s, 0.014 * s),
                             white_mat, rig, rot=(0.0, 0.0, side * 0.16))
            else:
                # Crisp stylized expressive hero eyes (sclera + iris + pupil + bright catchlight)
                self.add_box((ex, eye_y - 0.002, eye_z), (0.095 * s, 0.034 * s, 0.072 * s),
                             white_mat, rig, rot=(0.0, 0.0, side * 0.16), bevel=0.010)
                self.add_box((ex - side * 0.004, eye_y - 0.011, eye_z - 0.002),
                             (0.058 * s, 0.028 * s, 0.062 * s),
                             iris_mat, rig, rot=(0.0, 0.0, side * 0.16), bevel=0.008)
                self.add_box((ex - side * 0.004, eye_y - 0.017, eye_z - 0.003),
                             (0.030 * s, 0.020 * s, 0.034 * s),
                             dark_mat, rig, rot=(0.0, 0.0, side * 0.16), bevel=0.004)
                # Bright specular catchlight
                self.add_box((ex + side * 0.016, eye_y - 0.022, eye_z + 0.016),
                             (0.018 * s, 0.012 * s, 0.018 * s),
                             white_mat, rig, rot=(0.0, 0.0, side * 0.16))
                # Upper lash arc
                self.add_box((ex, eye_y - 0.012, eye_z + 0.036),
                             (0.104 * s, 0.032 * s, 0.018 * s),
                             dark_mat, rig, rot=(0.0, -side * 0.08, side * 0.16), bevel=0.004)

            # Expressive sculpted eyebrows
            brow_tilt = -side * (0.14 if eyes_style == 'determined' else 0.06)
            self.add_box((ex, eye_y - 0.016, eye_z + 0.076),
                         (0.108 * s, 0.034 * s, 0.026 * s),
                         brow_mat, rig, rot=(0.0, brow_tilt, side * 0.16), bevel=0.006)

        # Expressive CURVED stylized mouth! (Clean charming smiles, zero fang artifacts!)
        my = -0.278 * s
        mz = 1.402
        if smile == 'open_grin':
            # Joyful heroic D-smile (bright clean curved smile + subtle warm dark mouth edge)
            dark_lip = [
                (-0.068 * s, my + 0.012, mz + 0.016),
                (-0.032 * s, my - 0.002, mz - 0.006),
                (0.000,      my - 0.006, mz - 0.012),
                (0.032 * s,  my - 0.002, mz - 0.006),
                (0.068 * s,  my + 0.012, mz + 0.016),
            ]
            self.add_strip_quads(dark_lip, 0.032 * s, 0.014 * s, dark_mat, rig, outward_hint=(0, -1, 0))
            teeth_bar = [
                (-0.056 * s, my + 0.002, mz + 0.010),
                (0.000,      my - 0.010, mz + 0.002),
                (0.056 * s,  my + 0.002, mz + 0.010),
            ]
            self.add_strip_quads(teeth_bar, 0.022 * s, 0.014 * s, white_mat, rig, outward_hint=(0, -1, 0))
        elif smile == 'grin':
            # Warm confident curved smile
            smile_curve = [
                (-0.068 * s, my + 0.010, mz + 0.016),
                (-0.028 * s, my - 0.004, mz + 0.000),
                (0.028 * s,  my - 0.004, mz + 0.000),
                (0.068 * s,  my + 0.010, mz + 0.016),
            ]
            self.add_strip_quads(smile_curve, 0.022 * s, 0.016 * s, white_mat, rig, outward_hint=(0, -1, 0))
            self.add_strip_quads([(p[0], p[1] + 0.003, p[2] + 0.010) for p in smile_curve],
                                 0.008 * s, 0.012 * s, dark_mat, rig, outward_hint=(0, -1, 0))
        elif smile == 'smirk':
            # Confident upturned anime/KayKit smirk!
            smirk_curve = [
                (-0.052 * s, my + 0.006, mz + 0.000),
                (0.000,      my - 0.004, mz - 0.004),
                (0.042 * s,  my + 0.000, mz + 0.006),
                (0.068 * s,  my + 0.010, mz + 0.020),
            ]
            self.add_strip_quads(smirk_curve, 0.014 * s, 0.014 * s, dark_mat, rig, outward_hint=(0, -1, 0))

        # Optional sculpted beard & goatee (Titan)
        if has_beard and beard_mat is not None:
            # Sculpted chin beard block hugging jaw
            self.add_box((0.0, -0.215 * s, 1.320), (0.210 * jw * s, 0.155 * s, 0.112 * s),
                         beard_mat, rig, rot=(0.15, 0.0, 0.0), bevel=0.026)
            # Side jawstrap beard bars
            for side in (-1, 1):
                self.add_box((side * 0.212 * jw * s, -0.108 * s, 1.385),
                             (0.082 * s, 0.185 * s, 0.092 * s),
                             beard_mat, rig, rot=(0.22, 0.0, side * 0.42), bevel=0.018)
            # Mustache frame
            self.add_box((0.0, -0.268 * s, 1.442), (0.145 * s, 0.052 * s, 0.026 * s),
                         beard_mat, rig, rot=(0.0, 0.0, 0.0), bevel=0.007)
            # Warm curved teeth smile inside beard!
            b_smile = [
                (-0.062 * s, my + 0.004, mz + 0.014),
                (0.000,      my - 0.008, mz + 0.000),
                (0.062 * s,  my + 0.004, mz + 0.014),
            ]
            self.add_strip_quads(b_smile, 0.024 * s, 0.016 * s, white_mat, rig, outward_hint=(0, -1, 0))

    def build_back_hair_shell(self, hair_mat, z_bot=1.40, z_top=1.74, width=0.335, depth_back=0.340):
        """Covers the back hemisphere (+Y) of the cranium cleanly down to the nape for 360-degree polish."""
        rig = ('rigid', 'head')
        n_arc = 9
        z_levels = [
            (z_bot, 0.68, 0.72),
            (z_bot + (z_top - z_bot) * 0.35, 0.94, 0.96),
            (z_bot + (z_top - z_bot) * 0.72, 1.03, 1.02),
            (z_top, 1.00, 0.98),
        ]
        rings = []
        thick = 0.042
        for z, sx, sy in z_levels:
            outer, inner = [], []
            for k in range(n_arc):
                # Angle spanning back half of head: -0.08 rad (+X ear) -> pi+0.08 (-X ear) through +Y
                ang = -0.05 + (k / (n_arc - 1)) * (math.pi + 0.10)
                ca, sa = math.cos(ang), math.sin(ang)
                outer.append((ca * (width * sx + thick * 0.5), sa * (depth_back * sy + thick * 0.5) + 0.015, z))
                inner.append((ca * (width * sx - thick * 0.8), sa * (depth_back * sy - thick * 0.8) + 0.015, z))
            rings.append(outer + list(reversed(inner)))
        self.add_loft(rings, hair_mat, rig, cap_start=True, cap_end=True, smooth=False)

    def build_visor(self, glass_mat, glow_mat, frame_mat, z=1.585, width=0.345,
                    height=0.145, depth_y=-0.335, style='rect'):
        """
        Builds a curved translucent glowing futuristic sports visor with solid neon rim
        and temple straps wrapping around the head. 100% weighted to 'head'.
        """
        rig = ('rigid', 'head')
        segs = 8
        hh = height * 0.5
        # Curved wrap lens (7 faceted segments wrapping across front of eyes)
        front_pts_bot, front_pts_top = [], []
        back_pts_bot, back_pts_top = [], []
        thick = 0.018
        for i in range(segs + 1):
            t = (i / segs) * 2.0 - 1.0  # -1..+1
            ang = t * 0.92
            x = math.sin(ang) * width * 1.06
            y = depth_y + (1.0 - math.cos(ang)) * 0.165
            # Slight sporty notch in center bottom (nose bridge cutout)
            notch = 0.022 * max(0.0, 1.0 - abs(t) * 3.8)
            zb = z - hh + notch
            zt = z + hh + (0.012 if style == 'sharp' else 0.0) * abs(t)
            nx = math.sin(ang)
            ny = -math.cos(ang)
            front_pts_bot.append((x, y, zb))
            front_pts_top.append((x, y, zt))
            back_pts_bot.append((x - nx * thick, y - ny * thick, zb))
            back_pts_top.append((x - nx * thick, y - ny * thick, zt))

        # Construct solid translucent lens slab (closed box-strip along curve)
        bm = self.bm
        fb = [bm.verts.new(Vector(p)) for p in front_pts_bot]
        ft = [bm.verts.new(Vector(p)) for p in front_pts_top]
        bb = [bm.verts.new(Vector(p)) for p in back_pts_bot]
        bt = [bm.verts.new(Vector(p)) for p in back_pts_top]
        all_v = fb + ft + bb + bt
        self._tag_verts(all_v, rig)
        faces = []
        for i in range(segs):
            quads = [
                (fb[i], fb[i + 1], ft[i + 1], ft[i]),  # outer front
                (bt[i], bt[i + 1], bb[i + 1], bb[i]),  # inner back
                (ft[i], ft[i + 1], bt[i + 1], bt[i]),  # top edge
                (bb[i], bb[i + 1], fb[i + 1], fb[i]),  # bottom edge
            ]
            for q in quads:
                try:
                    f = bm.faces.new(q)
                    f.material_index = glass_mat
                    f.smooth = False
                    faces.append(f)
                except ValueError:
                    pass
        # End caps
        for q in [(bb[0], fb[0], ft[0], bt[0]), (fb[-1], bb[-1], bt[-1], ft[-1])]:
            try:
                f = bm.faces.new(q)
                f.material_index = glass_mat
                f.smooth = False
                faces.append(f)
            except ValueError:
                pass
        bmesh.ops.recalc_face_normals(bm, faces=faces)

        # Crisp glowing neon top & bottom rim strips
        top_curve = [(p[0], p[1] - 0.005, p[2] + 0.004) for p in front_pts_top]
        bot_curve = [(p[0], p[1] - 0.005, p[2] - 0.003) for p in front_pts_bot]
        self.add_strip_quads(top_curve, 0.022, 0.022, glow_mat, rig)
        self.add_strip_quads(bot_curve, 0.015, 0.016, glow_mat, rig)

        # Sleek side temple arms gripping ears
        for side in (-1, 1):
            p_end = front_pts_top[-1] if side == 1 else front_pts_top[0]
            temple = [
                (p_end[0], p_end[1] + 0.01, z + 0.015),
                (side * (width + 0.012), -0.08, z + 0.02),
                (side * (width - 0.008), 0.06, z + 0.01),
            ]
            self.add_strip_quads(temple, 0.032, 0.024, frame_mat, rig,
                                 outward_hint=(side, 0, 0))

    def build_torso(self, main_mat, lower_mat, belt_mat, buckle_mat, neon_mat,
                    waist_scale=1.0, chest_scale=1.0, shoulder_width=1.0,
                    crop_midriff=False, skin_mat=None, neck_collar_mat=None):
        """
        Builds a sculpted athletic KayKit-compatible torso from Z=0.405 (pelvis) to Z=1.22 (shoulders).
        Supports crop tops with exposed sculpted midriff (Pulse & Blaze) and muscular/sleek builds.
        """
        ws = waist_scale
        cs = chest_scale
        sw = shoulder_width

        # 9 cross-section rings from pelvis (0.405) to collar (1.22)
        slices = [
            # z,    cy,     rx,          ry,       sq
            (0.405,  0.00,  0.225 * ws,  0.165 * ws, 0.30),  # 0 bottom pelvis
            (0.495,  0.00,  0.260 * ws,  0.195 * ws, 0.32),  # 1 hip flare
            (0.585, -0.005, 0.240 * ws,  0.185 * ws, 0.30),  # 2 belt line
            (0.690, -0.008, 0.215 * ws,  0.172 * ws, 0.28),  # 3 waist / lower midriff
            (0.805, -0.010, 0.232 * cs,  0.185 * cs, 0.30),  # 4 upper midriff / ribs
            (0.935, -0.012, 0.275 * cs,  0.215 * cs, 0.34),  # 5 lower chest
            (1.065, -0.010, 0.305 * sw,  0.228 * cs, 0.38),  # 6 full chest/pectorals
            (1.175,  0.00,  0.265 * sw,  0.195 * cs, 0.32),  # 7 trapezius/shoulders
            (1.225,  0.005, 0.155 * cs,  0.138 * cs, 0.20),  # 8 neck base
        ]
        rings = [
            self.make_profile_ring(0, cy, z, rx, ry, segs=12, front_flat=0.22, squircle=sq)
            for (z, cy, rx, ry, sq) in slices
        ]
        # Assign per-band materials (8 bands between 9 rings)
        if crop_midriff and skin_mat is not None:
            band_mats = [
                lower_mat,  # 0.405-0.495 pelvis/shorts
                lower_mat,  # 0.495-0.585 hip
                skin_mat,   # 0.585-0.690 exposed lower midriff
                skin_mat,   # 0.690-0.805 exposed upper midriff
                main_mat,   # 0.805-0.935 crop top lower
                main_mat,   # 0.935-1.065 crop top chest
                main_mat,   # 1.065-1.175 shoulders
                neck_collar_mat if neck_collar_mat is not None else skin_mat,  # 1.175-1.225 collar
            ]
        else:
            band_mats = [
                lower_mat,
                lower_mat,
                main_mat,
                main_mat,
                main_mat,
                main_mat,
                main_mat,
                neck_collar_mat if neck_collar_mat is not None else main_mat,
            ]
        self.add_loft(rings, main_mat, ('torso',), cap_start=True, cap_end=True,
                      smooth=False, ring_mats=band_mats)

        # Utility belt around Z = 0.565..0.625 (weighted to hips!)
        belt_rings = [
            self.make_profile_ring(0, -0.004, 0.545, 0.265 * ws, 0.208 * ws, segs=12, squircle=0.35),
            self.make_profile_ring(0, -0.004, 0.558, 0.278 * ws, 0.218 * ws, segs=12, squircle=0.35),
            self.make_profile_ring(0, -0.004, 0.618, 0.274 * ws, 0.214 * ws, segs=12, squircle=0.35),
            self.make_profile_ring(0, -0.004, 0.630, 0.258 * ws, 0.202 * ws, segs=12, squircle=0.35),
        ]
        self.add_loft(belt_rings, belt_mat, ('rigid', 'hips'), cap_start=True, cap_end=True, smooth=False)

        # Front belt buckle + glowing core
        by = -0.222 * ws
        self.add_box((0.0, by, 0.588), (0.115, 0.048, 0.088), buckle_mat,
                     ('rigid', 'hips'), bevel=0.012)
        self.add_box((0.0, by - 0.018, 0.588), (0.068, 0.022, 0.044), neon_mat,
                     ('rigid', 'hips'), bevel=0.005)

    def build_vest_panels(self, vest_mat, neon_mat, chest_scale=1.0, waist_scale=1.0,
                          shoulder_width=1.0, open_gap=0.115, trim_neon=True):
        """Builds sleek tailored curved athletic vest shells wrapping both sides of the torso."""
        cs, ws, sw = chest_scale, waist_scale, shoulder_width
        z_levels = [
            (0.655, 0.228 * ws, 0.186 * ws),
            (0.805, 0.246 * cs, 0.200 * cs),
            (0.955, 0.290 * cs, 0.230 * cs),
            (1.085, 0.315 * sw, 0.242 * cs),
            (1.185, 0.275 * sw, 0.208 * cs),
        ]
        thick = 0.028
        for side in (-1, 1):
            # Angular span from front-gap around side to back-gap
            # Front is angle = -pi/2 (-Y), side is 0 (+X) or pi (-X), back is +pi/2 (+Y)
            n_arc = 7
            rings = []
            front_edge_pts = []
            for z, rx, ry in z_levels:
                outer, inner = [], []
                for k in range(n_arc):
                    # t=0 at front chest opening, t=1 at back opening
                    t = k / (n_arc - 1)
                    # angle around +X for side=+1: -1.18 rad (front-right of center) -> +1.18 rad (back)
                    ang = -1.16 + t * 2.32
                    if side < 0:
                        ang = math.pi - ang
                    ca, sa = math.cos(ang), math.sin(ang)
                    # Push front opening x cleanly outside open_gap
                    px = ca * (rx + thick)
                    py = sa * (ry + thick) - 0.008
                    ix = ca * (rx - 0.008)
                    iy = sa * (ry - 0.008) - 0.008
                    if k == 0 and abs(px) < open_gap:
                        px = side * open_gap
                        ix = side * (open_gap + 0.005)
                    outer.append((px, py, z))
                    inner.append((ix, iy, z))
                if side < 0:
                    ring = list(reversed(outer)) + inner
                else:
                    ring = outer + list(reversed(inner))
                rings.append(ring)
                front_edge_pts.append((outer[0][0], outer[0][1] - 0.006, z))
            self.add_loft(rings, vest_mat, ('torso',), cap_start=True, cap_end=True, smooth=False)
            if trim_neon:
                self.add_strip_quads(front_edge_pts, 0.026, 0.020, neon_mat, ('torso',),
                                     outward_hint=(side * 0.3, -0.95, 0))

    def build_arm(self, side, skin_mat, sleeve_mat, glove_mat, neon_mat,
                  muscle=1.0, sleeve_len=0.32, wrist_cuff_mat=None,
                  arm_armor_mat=None, has_bicep_band=False, full_glove=False):
        """
        Builds a sculpted athletic KayKit-compatible arm along X = side * [0.20 .. 0.96], Z = 1.107.
        side: +1 for Left (.l), -1 for Right (.r).
        """
        rig = ('arm', side)
        z0 = 1.107
        m = muscle
        # Cross-section stations along X from shoulder socket to wrist
        # (x_abs, ry, rz, mat_choice)
        stations = [
            (0.185, 0.118 * m, 0.125 * m),  # 0 shoulder cap inner
            (0.255, 0.122 * m, 0.128 * m),  # 1 deltoid peak
            (0.345, 0.102 * m, 0.105 * m),  # 2 bicep mid
            (0.454, 0.092 * m, 0.094 * m),  # 3 elbow
            (0.575, 0.090 * m, 0.092 * m),  # 4 forearm meat
            (0.685, 0.075 * m, 0.076 * m),  # 5 wrist taper
            (0.755, 0.078 * m, 0.078 * m),  # 6 wrist cuff / glove base
        ]
        rings = []
        for x_abs, ry, rz in stations:
            x = side * x_abs
            pts = []
            segs = 10
            for i in range(segs):
                a = 2.0 * math.pi * i / segs + math.pi / segs
                y = math.cos(a) * ry
                z = z0 + math.sin(a) * rz
                pts.append((x, y, z))
            if side < 0:
                pts.reverse()
            rings.append(pts)

        # Choose material per band based on sleeve_len
        band_mats = []
        for i in range(len(stations) - 1):
            xm = 0.5 * (stations[i][0] + stations[i + 1][0])
            if xm <= sleeve_len:
                band_mats.append(sleeve_mat)
            elif xm >= 0.68:
                band_mats.append(wrist_cuff_mat if wrist_cuff_mat is not None else glove_mat)
            else:
                band_mats.append(skin_mat)
        self.add_loft(rings, skin_mat, rig, cap_start=True, cap_end=True,
                      smooth=False, ring_mats=band_mats)

        # Optional shoulder cap / armor plate
        if arm_armor_mat is not None:
            self.add_box((side * 0.265, 0.0, z0 + 0.088 * m),
                         (0.165, 0.215 * m, 0.095 * m),
                         arm_armor_mat, rig, rot=(0.0, -side * 0.25, 0.0), bevel=0.022)
            # Glowing neon stripe on shoulder pad
            self.add_box((side * 0.275, -0.02, z0 + 0.132 * m),
                         (0.125, 0.055, 0.024),
                         neon_mat, rig, rot=(0.0, -side * 0.25, 0.0), bevel=0.005)

        # Optional bicep band (Blaze / athletic detail)
        if has_bicep_band:
            self.add_cyl((side * 0.365, 0.0, z0), (side * 0.415, 0.0, z0),
                         0.106 * m, 0.102 * m, 10, glove_mat, rig)

        # Glowing neon wrist band right at X = side * 0.715
        self.add_cyl((side * 0.695, 0.0, z0), (side * 0.735, 0.0, z0),
                     0.085 * m, 0.088 * m, 10, neon_mat, rig)

        # Sculpted stylized hand & fingerless glove (X = side * 0.755 .. 0.965)
        palm_mat = glove_mat
        finger_tip_mat = glove_mat if full_glove else skin_mat
        # Palm block
        self.add_box((side * 0.818, -0.004, z0), (0.118, 0.132, 0.082),
                     palm_mat, rig, bevel=0.016)
        # Back-of-hand knuckle accent
        self.add_box((side * 0.848, -0.002, z0 + 0.036), (0.048, 0.105, 0.020),
                     neon_mat, rig, bevel=0.004)
        # 4 sculpted low-poly fingers extending outward
        for fi, fy in enumerate((-0.044, -0.015, 0.015, 0.043)):
            flen = 0.086 if fi in (1, 2) else 0.074
            # Finger base (glove)
            self.add_box((side * 0.892, fy, z0 - 0.004), (0.044, 0.025, 0.028),
                         palm_mat, rig, bevel=0.005)
            # Finger tip (exposed fingertip or armored finger)
            self.add_box((side * (0.918 + flen * 0.35), fy, z0 - 0.010),
                         (flen * 0.68, 0.022, 0.024),
                         finger_tip_mat, rig, rot=(0.0, side * 0.14, 0.0), bevel=0.005)
        # Thumb pointing forward (-Y) and slightly down
        self.add_box((side * 0.822, -0.088, z0 - 0.016), (0.048, 0.075, 0.030),
                     palm_mat, rig, rot=(0.0, 0.0, -side * 0.45), bevel=0.006)
        self.add_box((side * 0.848, -0.128, z0 - 0.022), (0.038, 0.048, 0.025),
                     finger_tip_mat, rig, rot=(0.0, 0.0, -side * 0.30), bevel=0.005)

    def build_leg_and_sneaker(self, side, upper_mat, lower_mat, sock_mat,
                              shoe_main_mat, shoe_trim_mat, neon_mat,
                              leg_style='pants', skin_mat=None, knee_pad_mat=None,
                              bulk=1.0):
        """
        Builds a sculpted athletic KayKit-compatible leg (X = side * 0.171, Z = 0.52..0.12)
        and chunky stylized futuristic sneaker (Z = 0.00..0.155, Y = -0.255..+0.125).
        """
        rig = ('leg', side)
        cx = side * 0.171
        b = bulk

        # Leg slices from ankle (0.125) up to hip socket (0.515)
        if leg_style == 'shorts':
            # Baggy shorts down to knee (0.31), bare/legging calf below
            slices = [
                # z,    rx,         ry,        mat
                (0.115, 0.078 * b, 0.080 * b, sock_mat),
                (0.185, 0.086 * b, 0.090 * b, sock_mat),
                (0.265, 0.090 * b, 0.094 * b, lower_mat),
                (0.315, 0.092 * b, 0.094 * b, lower_mat),
                (0.335, 0.122 * b, 0.125 * b, upper_mat),  # shorts hem flare!
                (0.425, 0.126 * b, 0.128 * b, upper_mat),
                (0.518, 0.122 * b, 0.126 * b, upper_mat),
            ]
        elif leg_style == 'baggy':
            # Baggy athletic jogger pants tapering cleanly into ankle cuff (Titan / Volt)
            slices = [
                (0.115, 0.082 * b, 0.085 * b, sock_mat),
                (0.175, 0.105 * b, 0.110 * b, lower_mat),
                (0.285, 0.122 * b, 0.126 * b, lower_mat),
                (0.395, 0.126 * b, 0.130 * b, upper_mat),
                (0.518, 0.124 * b, 0.128 * b, upper_mat),
            ]
        else:
            # Sleek athletic pants / cyber bodysuit (Pulse / Shade / Phantom)
            slices = [
                (0.115, 0.078 * b, 0.082 * b, sock_mat),
                (0.205, 0.092 * b, 0.096 * b, lower_mat),
                (0.295, 0.102 * b, 0.106 * b, lower_mat),
                (0.405, 0.112 * b, 0.116 * b, upper_mat),
                (0.518, 0.116 * b, 0.120 * b, upper_mat),
            ]

        rings = [
            self.make_profile_ring(cx, 0.0, z, rx, ry, segs=10, squircle=0.25)
            for (z, rx, ry, _m) in slices
        ]
        band_mats = [slices[i][3] for i in range(len(slices) - 1)]
        self.add_loft(rings, upper_mat, rig, cap_start=True, cap_end=True,
                      smooth=False, ring_mats=band_mats)

        # Optional sculpted knee / shin guard pad
        if knee_pad_mat is not None:
            self.add_box((cx, -0.098 * b, 0.285), (0.115 * b, 0.045, 0.092),
                         knee_pad_mat, rig, rot=(0.12, 0.0, 0.0), bevel=0.012)

        # Chunky Futuristic Stylized Sneaker (Z = 0.000 .. 0.145, Y = -0.255 .. +0.118)
        # 1. Glowing neon outsole base (Z = 0.000 .. 0.036)
        sole_y_front = -0.252
        sole_y_back = 0.118
        sw = 0.112 * b
        sole_bot = [
            (cx - sw * 0.88, sole_y_front + 0.028, 0.000),
            (cx + sw * 0.88, sole_y_front + 0.028, 0.000),
            (cx + sw * 1.02, -0.105, 0.000),
            (cx + sw * 0.94, sole_y_back - 0.018, 0.000),
            (cx - sw * 0.94, sole_y_back - 0.018, 0.000),
            (cx - sw * 1.02, -0.105, 0.000),
        ]
        sole_top = [
            (cx - sw * 0.96, sole_y_front, 0.038),
            (cx + sw * 0.96, sole_y_front, 0.038),
            (cx + sw * 1.06, -0.105, 0.038),
            (cx + sw * 0.98, sole_y_back, 0.042),
            (cx - sw * 0.98, sole_y_back, 0.042),
            (cx - sw * 1.06, -0.105, 0.038),
        ]
        self.add_loft([sole_bot, sole_top], neon_mat, rig, cap_start=True, cap_end=True, smooth=False)

        # 2. Midsole wedge & main chunky upper (Z = 0.038 .. 0.135)
        upper_mid = [
            (cx - sw * 0.88, sole_y_front + 0.018, 0.088),
            (cx + sw * 0.88, sole_y_front + 0.018, 0.088),
            (cx + sw * 0.98, -0.095, 0.108),
            (cx + sw * 0.92, sole_y_back - 0.008, 0.125),
            (cx - sw * 0.92, sole_y_back - 0.008, 0.125),
            (cx - sw * 0.98, -0.095, 0.108),
        ]
        upper_top = [
            (cx - sw * 0.65, -0.165, 0.118),
            (cx + sw * 0.65, -0.165, 0.118),
            (cx + sw * 0.82, -0.065, 0.145),
            (cx + sw * 0.78, sole_y_back - 0.025, 0.148),
            (cx - sw * 0.78, sole_y_back - 0.025, 0.148),
            (cx - sw * 0.82, -0.065, 0.145),
        ]
        self.add_loft([sole_top, upper_mid, upper_top], shoe_main_mat, rig,
                      cap_start=False, cap_end=True, smooth=False,
                      ring_mats=[shoe_trim_mat, shoe_main_mat])

        # 3. Sneaker tongue, toe cap & athletic ankle strap
        self.add_box((cx, -0.115, 0.138), (0.115 * b, 0.075, 0.048),
                     shoe_trim_mat, rig, rot=(0.45, 0.0, 0.0), bevel=0.010)
        self.add_box((cx, -0.175, 0.096), (0.135 * b, 0.045, 0.024),
                     shoe_main_mat, rig, rot=(0.25, 0.0, 0.0), bevel=0.005)
        # Heel glowing tab
        self.add_box((cx, sole_y_back + 0.002, 0.105), (0.095 * b, 0.022, 0.045),
                     neon_mat, rig, bevel=0.004)

    def build_hip_discs(self, side, dark_mat, metal_mat, neon_mat,
                        y_offset=0.01, z_center=0.515, tilt_back=0.0, hip_x=0.315):
        """
        Builds twin iconic Laser League glowing energy discs mounted in a sleek holster
        on the hero's hip (100% weighted to 'hips' for rock-solid animation).
        side: +1 for Left hip (+X), -1 for Right hip (-X).
        """
        rig = ('rigid', 'hips')
        hx = side * hip_x

        # Holster bracket clamping onto belt
        self.add_box((side * (hip_x - 0.032), y_offset, z_center + 0.065),
                     (0.068, 0.125, 0.095), metal_mat, rig,
                     rot=(tilt_back, side * 0.18, 0.0), bevel=0.012)
        self.add_box((side * (hip_x - 0.015), y_offset - 0.045, z_center + 0.065),
                     (0.042, 0.032, 0.032), neon_mat, rig, bevel=0.005)

        # Twin layered glowing discs (outer disc slightly offset outward & back)
        for d_idx, (dx, dy, dz) in enumerate(((0.0, -0.025, 0.0), (0.056, 0.035, 0.012))):
            cx = hx + side * dx
            cy = y_offset + dy
            cz = z_center + dz
            center = Vector((cx, cy, cz))
            # Disc normal points mostly outward (+/-X), tilted cleanly along hip contour
            rot_m = Euler((tilt_back, side * 0.16, -side * 0.12), 'XYZ').to_matrix()
            n_dir = (rot_m @ Vector((side, 0, 0))).normalized()
            u_dir = (rot_m @ Vector((0, 1, 0))).normalized()
            v_dir = (rot_m @ Vector((0, 0, 1))).normalized()

            segs = 16
            r_outer = 0.158
            r_glow_in = 0.114
            r_core = 0.088
            th_outer = 0.016
            th_core = 0.010

            # Build 4 concentric rings (outer glowing plasma rim + recessed dark metal core)
            # Loft cross-section around the circular disc!
            profile = [
                # (radius, normal_offset)
                (r_outer,  th_outer * 0.65),
                (r_outer + 0.008, 0.0),
                (r_outer, -th_outer * 0.65),
                (r_glow_in, -th_outer),
                (r_core,  -th_core),
                (r_core,   th_core),
                (r_glow_in,  th_outer),
            ]
            # Use closed torus-like ring of quads around segs
            bm = self.bm
            p_len = len(profile)
            grid = []
            all_v = []
            for i in range(segs):
                a = 2.0 * math.pi * i / segs
                radial = u_dir * math.cos(a) + v_dir * math.sin(a)
                col = []
                for rad, noff in profile:
                    pt = center + radial * rad + n_dir * noff
                    v = bm.verts.new(pt)
                    col.append(v)
                    all_v.append(v)
                grid.append(col)
            # Inner dark hub cap centers
            hub_f = bm.verts.new(center + n_dir * (th_core * 1.15))
            hub_b = bm.verts.new(center - n_dir * (th_core * 1.15))
            all_v.extend([hub_f, hub_b])
            self._tag_verts(all_v, rig)

            faces = []
            for i in range(segs):
                inext = (i + 1) % segs
                c0, c1 = grid[i], grid[inext]
                for p in range(p_len):
                    pn = (p + 1) % p_len
                    # Outer rim bands (0,1,2,6) glow electric neon; inner bevels dark metallic!
                    m_use = neon_mat if p in (0, 1, 2, 6) else dark_mat
                    try:
                        f = bm.faces.new((c0[p], c1[p], c1[pn], c0[pn]))
                        f.material_index = m_use
                        f.smooth = False
                        faces.append(f)
                    except ValueError:
                        pass
                # Hub caps
                for tri in ((c0[5], c1[5], hub_f), (c1[4], c0[4], hub_b)):
                    try:
                        f = bm.faces.new(tri)
                        f.material_index = dark_mat
                        f.smooth = False
                        faces.append(f)
                    except ValueError:
                        pass
            bmesh.ops.recalc_face_normals(bm, faces=faces)

    # ---------- Finalization & Analytical Rig_Medium Skinning ----------

    def _compute_weights(self, co, mode):
        """Returns dict {bone_name: weight} normalized to sum=1.0, max 4 bones."""
        kind = mode[0]
        if kind == 'rigid':
            return {mode[1]: 1.0}

        if kind == 'neck':
            t = smoothstep(1.18, 1.29, co.z)
            return {'chest': 1.0 - t, 'head': t}

        if kind == 'neck_hood':
            t = smoothstep(1.12, 1.32, co.z)
            return {'chest': 1.0 - t, 'head': t}

        if kind == 'torso':
            z = co.z
            # Smooth spline across hips (0.40..0.58) -> spine (0.58..0.95) -> chest (0.95..1.24)
            w_hips = 1.0 - smoothstep(0.49, 0.68, z)
            w_chest = smoothstep(0.84, 1.06, z)
            w_spine = max(0.0, 1.0 - w_hips - w_chest)
            # Very gentle arm pull only on extreme outer upper shoulder corners
            w = {'hips': w_hips, 'spine': w_spine, 'chest': w_chest}
            if z > 0.98 and abs(co.x) > 0.235:
                arm_b = 'upperarm.l' if co.x > 0 else 'upperarm.r'
                t_arm = 0.35 * smoothstep(0.235, 0.32, abs(co.x)) * smoothstep(0.98, 1.08, z)
                w['chest'] *= (1.0 - t_arm)
                w[arm_b] = t_arm
            return w

        if kind == 'arm':
            side = mode[1]
            suf = '.l' if side > 0 else '.r'
            ax = abs(co.x)
            # Joints: chest/upperarm ~0.212, elbow ~0.454, wrist ~0.713, hand ~0.787
            w_chest = 1.0 - smoothstep(0.18, 0.26, ax)
            t_el = smoothstep(0.415, 0.495, ax)
            t_wr = smoothstep(0.685, 0.740, ax)
            t_ha = smoothstep(0.755, 0.805, ax)

            rem = 1.0 - w_chest
            w_ua = rem * (1.0 - t_el)
            w_la = rem * t_el * (1.0 - t_wr)
            w_wr = rem * t_wr * (1.0 - t_ha)
            w_ha = rem * t_ha
            return {
                'chest': w_chest,
                f'upperarm{suf}': w_ua,
                f'lowerarm{suf}': w_la,
                f'wrist{suf}': w_wr,
                f'hand{suf}': w_ha,
            }

        if kind == 'leg':
            side = mode[1]
            suf = '.l' if side > 0 else '.r'
            z = co.z
            y = co.y
            # Joints: hip ~0.519, knee ~0.292, ankle ~0.145, toes Y < -0.096
            w_hips = smoothstep(0.455, 0.535, z)
            t_kn = smoothstep(0.260, 0.325, z)
            t_an = smoothstep(0.120, 0.170, z)

            rem = 1.0 - w_hips
            w_ul = rem * t_kn
            w_ll = rem * (1.0 - t_kn) * t_an
            w_ft_total = rem * (1.0 - t_an)

            # Split foot vs toes cleanly at Y = -0.096
            t_toe = smoothstep(-0.075, -0.125, y) * (1.0 - smoothstep(0.08, 0.14, z))
            w_toes = w_ft_total * t_toe
            w_foot = w_ft_total * (1.0 - t_toe)
            return {
                'hips': w_hips,
                f'upperleg{suf}': w_ul,
                f'lowerleg{suf}': w_ll,
                f'foot{suf}': w_foot,
                f'toes{suf}': w_toes,
            }

        return {'hips': 1.0}

    def finish(self, armature_obj):
        """Converts accumulated BMesh into a cleanly weighted Mesh parented to Rig_Medium."""
        # Keep rig tags per vertex index before freeing BMesh
        self.bm.verts.ensure_lookup_table()
        vert_modes = [self.rig_modes[v[self.rig_layer]] for v in self.bm.verts]

        mesh_data = bpy.data.meshes.new(name=f"{self.hero_id}_Mesh")
        self.bm.to_mesh(mesh_data)
        self.bm.free()

        for mat in self.mats.mats:
            mesh_data.materials.append(mat)

        mesh_obj = bpy.data.objects.new(name='Body', object_data=mesh_data)
        bpy.context.collection.objects.link(mesh_obj)

        # Ensure identity transform & parent to Rig_Medium
        mesh_obj.matrix_world = Matrix.Identity(4)
        mesh_obj.parent = armature_obj

        # Create all 23 Rig_Medium vertex groups in exact order
        vgroups = {}
        for bname in RIG_BONES:
            vgroups[bname] = mesh_obj.vertex_groups.new(name=bname)

        # Assign normalized max-4 weights to every vertex
        for idx, v in enumerate(mesh_data.vertices):
            raw = self._compute_weights(v.co, vert_modes[idx])
            items = [(k, val) for k, val in raw.items() if val > 1e-4]
            items.sort(key=lambda kv: kv[1], reverse=True)
            items = items[:4]
            total = sum(val for _, val in items)
            if total <= 1e-6:
                items = [('hips', 1.0)]
                total = 1.0
            for bname, val in items:
                vgroups[bname].add([idx], val / total, 'REPLACE')

        # Add Armature modifier
        mod = mesh_obj.modifiers.new(name='Armature', type='ARMATURE')
        mod.object = armature_obj
        mod.use_vertex_groups = True

        # Validate mesh integrity
        assert len(mesh_data.vertices) > 500, f"{self.hero_id} too few verts"
        for v in mesh_data.vertices:
            assert len(v.groups) >= 1 and len(v.groups) <= 4, "Invalid bone count per vert"
            s = sum(g.weight for g in v.groups)
            assert abs(s - 1.0) < 1e-3, f"Unnormalized vertex weight {s}"

        return mesh_obj
