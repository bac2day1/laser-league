"""Opus council-hero forge: kitbashes real KayKit Rig_Medium character parts, recolours them into a per-hero
gradient-swatch atlas (KayKit style), and adds bespoke sculpted low-poly geometry (hair, visors, discs, headgear,
raycast-projected neon trims). Everything is skinned to the untouched KayKit Rig_Medium skeleton.

Run inside Blender:  blender -b --python heroforge.py -- <hero ids comma separated | all>
"""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import kklib

RIG_SRC = r"V:\repo\laser-league\assets_src\kaykit\_build\protagonist-a.glb"
OUT_DIR = r"V:\repo\laser-league\assets\council-heroes\opus"
COL_W, ATLAS_H = 32, 64
SHADE_LO, SHADE_HI = 0.5, 1.4
SPECIAL = ('NEON', 'VISOR', 'DEL')


def hx(h):
    return np.array([int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)])


def lum(c):
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]


def smoothstep(t):
    t = max(0.0, min(1.0, t))
    return t * t * (3 - 2 * t)


# ----------------------------------------------------------------------------------------------- geometry builder
class Geo:
    """Accumulates bespoke low-poly geometry with per-face role, per-corner shade and per-vertex bone weights."""

    def __init__(self, hero):
        self.hero = hero
        self.v, self.f, self.frole, self.fsmooth, self.vw, self.vshade = [], [], [], [], [], []

    def _add_verts(self, pts, weights, shade):
        base = len(self.v)
        for p in pts:
            p = Vector(p)
            self.v.append(p)
            self.vw.append(weights(p) if callable(weights) else weights)
            self.vshade.append(shade(p) if callable(shade) else shade)
        return base

    def face(self, idx, role, smooth=False):
        self.f.append(tuple(idx)); self.frole.append(role); self.fsmooth.append(smooth)

    def prism(self, rings, role, weights, shade=None, cap0=True, cap1=True, smooth=False, tip=None, caprole=None):
        """Loft through rings (lists of equal length, CCW around the travel direction). Optional tip point closes the end."""
        if shade is None:
            zs = [p.z for r in rings for p in r] + ([tip.z] if tip is not None else [])
            z0, z1 = min(zs), max(zs)
            shade = lambda p, z0=z0, z1=z1: 0.78 + 0.42 * ((p.z - z0) / max(1e-4, z1 - z0))
        n = len(rings[0])
        starts = [self._add_verts(r, weights, shade) for r in rings]
        for a, b in zip(starts, starts[1:]):
            for k in range(n):
                k2 = (k + 1) % n
                self.face((a + k, a + k2, b + k2, b + k), role, smooth)
        if cap0:
            self.face([starts[0] + k for k in reversed(range(n))], caprole or role, False)
        if tip is not None:
            t = self._add_verts([tip], weights, shade)
            last = starts[-1]
            for k in range(n):
                self.face((last + k, last + (k + 1) % n, t), role, smooth)
        elif cap1:
            self.face([starts[-1] + k for k in range(n)], caprole or role, False)

    # ---- primitives
    @staticmethod
    def frame(axis, up=Vector((0, 0, 1))):
        axis = Vector(axis).normalized()
        ref = Vector(up) if abs(axis.dot(Vector(up))) < 0.95 else Vector((1, 0, 0)) if abs(axis.x) < 0.9 else Vector((0, 1, 0))
        n = (ref - ref.dot(axis) * axis).normalized()
        b = axis.cross(n)
        return axis, n, b

    def cylinder(self, c, axis, r, h, sides, role, weights, r2=None, shade=None, caprole=None, smooth=False, rot=0.0, aspect=1.0):
        a, n, b = self.frame(axis)
        c = Vector(c)
        r2 = r if r2 is None else r2
        rings = []
        for t, rr in ((-h / 2, r), (h / 2, r2)):
            rings.append([c + a * t + (n * math.cos(2 * math.pi * k / sides + rot) * aspect + b * math.sin(2 * math.pi * k / sides + rot)) * rr for k in range(sides)])
        self.prism(rings, role, weights, shade, smooth=smooth, caprole=caprole)

    def torus(self, c, axis, R, r, segs, sides, role, weights, shade=1.0, smooth=True):
        a, n, b = self.frame(axis)
        c = Vector(c)
        rings = []
        for i in range(segs + 1):
            th = 2 * math.pi * i / segs
            radial = n * math.cos(th) + b * math.sin(th)
            center = c + radial * R
            tang = (-n * math.sin(th) + b * math.cos(th))
            rings.append([center + (radial * math.cos(2 * math.pi * k / sides) - a * math.sin(2 * math.pi * k / sides)) * r for k in range(sides)])
        self.prism(rings, role, weights, shade, cap0=False, cap1=False, smooth=smooth)

    def annulus(self, c, axis, r0, r1, h, segs, role, weights, shade=1.0):
        """Flat ring (washer) with thickness h along axis."""
        a, n, b = self.frame(axis)
        c = Vector(c)
        pts = lambda rr, t: [c + a * t + (n * math.cos(2 * math.pi * k / segs) + b * math.sin(2 * math.pi * k / segs)) * rr for k in range(segs)]
        o0, o1, i0, i1 = pts(r1, -h / 2), pts(r1, h / 2), pts(r0, -h / 2), pts(r0, h / 2)
        bo0 = self._add_verts(o0, weights, shade); bo1 = self._add_verts(o1, weights, shade)
        bi0 = self._add_verts(i0, weights, shade); bi1 = self._add_verts(i1, weights, shade)
        for k in range(segs):
            k2 = (k + 1) % segs
            self.face((bo0 + k, bo0 + k2, bo1 + k2, bo1 + k), role, True)
            self.face((bi0 + k2, bi0 + k, bi1 + k, bi1 + k2), role, True)
            self.face((bo1 + k, bo1 + k2, bi1 + k2, bi1 + k), role)
            self.face((bo0 + k2, bo0 + k, bi0 + k, bi0 + k2), role)

    def chamfer_box(self, c, size, role, weights, rot=Matrix.Identity(3), ch=0.25, shade=None):
        """Box with chamfered vertical edges (8-gon section) and chamfered top/bottom (3 rings)."""
        sx, sy, sz = [s / 2 for s in size]
        cx, cy = sx * ch, sy * ch
        sec = [(sx, -sy + cy), (sx, sy - cy), (sx - cx, sy), (-sx + cx, sy), (-sx, sy - cy), (-sx, -sy + cy), (-sx + cx, -sy), (sx - cx, -sy)]
        c = Vector(c)
        def ring(z, k):
            return [c + rot @ Vector((x * k, y * k, z)) for x, y in sec]
        dz = min(sx, sy, sz) * ch
        rings = [ring(-sz, 0.82), ring(-sz + dz, 1.0), ring(sz - dz, 1.0), ring(sz, 0.82)]
        self.prism(rings, role, weights, shade)

    def lock(self, pts, r0, role, weights, r1=0.0, sides=5, aspect=1.0, segs=8, up=(0, 0, 1), power=1.0, shade=None, smooth=False, twist=0.0):
        """Tapered hair lock / spike along a Catmull-Rom path. aspect flattens the section along the up-normal."""
        P = catmull([Vector(p) for p in pts], segs)
        rings = []
        a, n, b = self.frame(P[1] - P[0], Vector(up))
        for i, p in enumerate(P[:-1] if r1 == 0 else P):
            t = i / (len(P) - 1)
            T = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
            n = (n - n.dot(T) * T).normalized()
            b = T.cross(n)
            r = r1 + (r0 - r1) * (1 - t) ** power
            rot = twist * t
            rings.append([p + (n * math.cos(2 * math.pi * k / sides + rot) * aspect + b * math.sin(2 * math.pi * k / sides + rot)) * r for k in range(sides)])
        tip = P[-1] if r1 == 0 else None
        self.prism(rings, role, weights, shade, cap1=tip is None, tip=tip, smooth=smooth)

    def ellipsoid_patch(self, c, radii, az, el, nu, nv, role, weights, thick=0.02, shade=None, rim=None):
        """Thick curved patch of an ellipsoid (front = -Y). az/el in degrees. Returns surface(az, el, lift) -> point."""
        c = Vector(c)
        def S(a, e, lift=0.0):
            a, e = math.radians(a), math.radians(e)
            d = Vector((math.sin(a) * math.cos(e), -math.cos(a) * math.cos(e), math.sin(e)))
            p = Vector((d.x * radii[0], d.y * radii[1], d.z * radii[2]))
            n = Vector((p.x / radii[0] ** 2, p.y / radii[1] ** 2, p.z / radii[2] ** 2)).normalized()
            return c + p + n * lift
        sh = shade if shade is not None else (lambda p: 0.85 + 0.35 * max(0.0, min(1.0, (p.z - c.z + radii[2]) / (2 * radii[2]))))
        grid = lambda lift: [S(az[0] + (az[1] - az[0]) * i / nu, el[0] + (el[1] - el[0]) * j / nv, lift) for i in range(nu + 1) for j in range(nv + 1)]
        bo = self._add_verts(grid(thick / 2), weights, sh)
        bi = self._add_verts(grid(-thick / 2), weights, sh)
        idx = lambda i, j: i * (nv + 1) + j
        for i in range(nu):
            for j in range(nv):
                self.face((bo + idx(i, j), bo + idx(i + 1, j), bo + idx(i + 1, j + 1), bo + idx(i, j + 1)), role, True)
                self.face((bi + idx(i, j + 1), bi + idx(i + 1, j + 1), bi + idx(i + 1, j), bi + idx(i, j)), role, True)
        rr = rim or role
        for i in range(nu):
            for j in (0, nv):
                a, b = idx(i, j), idx(i + 1, j)
                self.face((bo + b, bo + a, bi + a, bi + b) if j == 0 else (bo + a, bo + b, bi + b, bi + a), rr)
        for j in range(nv):
            for i in (0, nu):
                a, b = idx(i, j), idx(i, j + 1)
                self.face((bo + a, bo + b, bi + b, bi + a) if i == 0 else (bo + b, bo + a, bi + a, bi + b), rr)
        return S

    # ---- raycast-projected neon trims
    def decal(self, path, view, width, role='NEON', height=0.007, step=0.01, bvh=None, sink=0.004):
        H = self.hero
        bvh = bvh or H.bvh
        P = resample([Vector((u, v)) for u, v in path], step)
        hits = []
        for q in P:
            o, d = view_ray(view, q)
            loc, nrm, idx, dist = bvh.ray_cast(o, d)
            hits.append(None if loc is None else (loc, nrm if nrm.dot(d) < 0 else -nrm))
        segs, cur = [], []
        for h in hits:
            if h is None:
                if len(cur) > 1: segs.append(cur)
                cur = []
            else:
                cur.append(h)
        if len(cur) > 1: segs.append(cur)
        for seg in segs:
            pts = [h[0] for h in seg]
            nrms = []
            for i in range(len(seg)):
                acc = Vector()
                for j in range(max(0, i - 2), min(len(seg), i + 3)): acc += seg[j][1]
                nrms.append(acc.normalized())
            rings = []
            for i, (p, n) in enumerate(zip(pts, nrms)):
                t = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
                s = t.cross(n).normalized()
                w = width / 2
                rings.append([p - n * sink + s * w, p - n * sink - s * w, p + n * height - s * w * 0.75, p + n * height + s * w * 0.75])
            self.prism(rings, role, H.skin_weights, 1.0)


def catmull(P, segs):
    if len(P) == 2:
        return [P[0].lerp(P[1], i / segs) for i in range(segs + 1)]
    out = []
    ext = [P[0] * 2 - P[1]] + P + [P[-1] * 2 - P[-2]]
    nseg = len(P) - 1
    per = max(2, round(segs / nseg))
    for s in range(nseg):
        p0, p1, p2, p3 = ext[s:s + 4]
        for i in range(per):
            t = i / per
            out.append(0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t ** 3))
    out.append(P[-1].copy())
    return out


def resample(P, step):
    out = [P[0]]
    for a, b in zip(P, P[1:]):
        n = max(1, int((b - a).length / step))
        out += [a.lerp(b, i / n) for i in range(1, n + 1)]
    return out


def view_ray(view, q):
    u, v = q
    if view == 'front': return Vector((u, -3, v)), Vector((0, 1, 0))
    if view == 'back': return Vector((u, 3, v)), Vector((0, -1, 0))
    if view == 'left': return Vector((3, u, v)), Vector((-1, 0, 0))
    if view == 'right': return Vector((-3, u, v)), Vector((1, 0, 0))
    if view == 'top': return Vector((u, v, 3)), Vector((0, 0, -1))
    raise ValueError(view)


# ----------------------------------------------------------------------------------------------- hero assembly
class Hero:
    def __init__(self, hid, palette, accent, visor=None):
        self.id, self.palette, self.accent = hid, dict(palette), accent
        self.visor_color = visor or accent
        self.roles = ['UNSET'] + list(self.palette.keys()) + list(SPECIAL)
        self.parts = []
        bpy.ops.wm.read_factory_settings(use_empty=True)
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=RIG_SRC)
        new = set(bpy.data.objects) - before
        self.rig = [o for o in new if o.type == 'ARMATURE'][0]
        for o in new:
            if o is not self.rig: bpy.data.objects.remove(o, do_unlink=True)
        self.rig.animation_data_clear()
        for b in self.rig.pose.bones:
            b.matrix_basis = Matrix.Identity(4)
        self.rig.matrix_world = Matrix.Identity(4)
        self.bone_head = {b.name: b.head_local.copy() for b in self.rig.data.bones}
        self.geo = Geo(self)

    def rid(self, role):
        if role not in self.roles:
            raise KeyError(f'{self.id}: unknown role {role}')
        return self.roles.index(role)

    # ---- KayKit parts
    def part(self, src, suffixes, rules, default='DEL'):
        """Import KayKit source character `src` (roster id) and keep meshes ending with any suffix, recoloured by rules.
        rules: list of (hex|'*', role, predicate(center, normal) or None); first match wins."""
        path = os.path.join(kklib.KK, kklib.ROSTER[src])
        before = set(bpy.data.objects)
        bpy.ops.import_scene.gltf(filepath=path)
        new = set(bpy.data.objects) - before
        keep = []
        for o in new:
            if o.type == 'MESH' and any(o.name.endswith(s) for s in suffixes):
                keep.append(o)
        prepared = []
        for o in keep:
            mw = o.matrix_world.copy()
            pb = o.parent_bone if o.parent_type == 'BONE' else None
            if not pb:
                cur = o.parent
                while cur is not None:
                    if cur.parent_type == 'BONE' and cur.parent_bone:
                        pb = cur.parent_bone
                        break
                    cur = cur.parent
            freg, lcol, means = kklib.face_regions(o)
            o.parent = None
            o.data.transform(mw)
            o.matrix_world = Matrix.Identity(4)
            for m in list(o.modifiers): o.modifiers.remove(m)
            if pb:
                for g in list(o.vertex_groups): o.vertex_groups.remove(g)
                g = o.vertex_groups.new(name=pb)
                g.add(list(range(len(o.data.vertices))), 1.0, 'REPLACE')
            me = o.data
            me.update()
            cr = [(hx(h) if h != '*' else None, role, pred) for h, role, pred in [(r + (None,))[:3] for r in rules]]
            roles = np.zeros(len(me.polygons), dtype=np.int32)
            shades = np.ones(len(me.loops), dtype=np.float32)
            for fi, f in enumerate(me.polygons):
                m = means[freg[fi]]
                role = default
                for col, rl, pred in cr:
                    if col is not None and np.abs(m - col).max() > 0.012: continue
                    if pred is not None and not pred(f.center, f.normal): continue
                    role = rl
                    break
                roles[fi] = self.rid(role)
                lm = max(1e-3, lum(m))
                for li in f.loop_indices:
                    shades[li] = min(SHADE_HI, max(SHADE_LO, lum(lcol[li]) / lm))
            a = me.attributes.new('role', 'INT', 'FACE'); a.data.foreach_set('value', roles)
            s = me.attributes.new('shade', 'FLOAT', 'CORNER'); s.data.foreach_set('value', shades)
            me.materials.clear()
            delete_faces(o, roles == self.rid('DEL'))
            o.name = f'{self.id}_{o.name}'
            prepared.append(o)
        for o in new:
            if o not in prepared: bpy.data.objects.remove(o, do_unlink=True)
        self.parts += prepared
        return prepared

    def drop_islands(self, objs, pred, max_faces=48):
        """Delete small disconnected mesh islands (e.g. KayKit lapel badges or mic booms) without punching holes in the mesh underneath."""
        for o in objs:
            me = o.data
            bm = bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table()
            visited = set()
            kill = []
            for f in bm.faces:
                if f.index in visited: continue
                stack = [f]; comp = []
                while stack:
                    cur = stack.pop()
                    if cur.index in visited: continue
                    visited.add(cur.index); comp.append(cur)
                    for v in cur.verts:
                        for nf in v.link_faces:
                            if nf.index not in visited: stack.append(nf)
                if len(comp) <= max_faces:
                    avg = sum((x.calc_center_median() for x in comp), Vector()) / len(comp)
                    if pred(avg, len(comp)):
                        kill.extend(comp)
            if kill:
                mask = np.zeros(len(me.polygons), dtype=bool)
                for f in kill: mask[f.index] = True
                bm.free()
                delete_faces(o, mask)
            else:
                bm.free()

    def join_parts(self, bulk=None):
        body = join(self.parts, f'{self.id.capitalize()}_Body')
        self.body = body
        self.vg_names = {g.index: g.name for g in body.vertex_groups}
        self.vweights = [{self.vg_names[g.group]: g.weight for g in v.groups if g.weight > 0} for v in body.data.vertices]
        if bulk:
            self._bulk(bulk)
        bm = bmesh.new(); bm.from_mesh(body.data); bm.faces.ensure_lookup_table()
        self.bvh = BVHTree.FromBMesh(bm)
        self.face_verts = [[v.index for v in f.verts] for f in bm.faces]
        # head-only BVH (faces fully driven by the head bone) for visor fitting
        hb = bm.copy()
        kill = [f for f in hb.faces if not all(self.vweights[v.index].get('head', 0) > 0.95 for v in f.verts)]
        bmesh.ops.delete(hb, geom=kill, context='FACES')
        self.bvh_head = BVHTree.FromBMesh(hb)
        bm.free(); hb.free()

    def _bulk(self, bulk):
        """Bulk up mesh volume (never the skeleton): torso scales about the spine axis, arms about the arm axis,
        legs about each leg axis. Factors blend by skin weight so seams stay continuous."""
        az = self.bone_head['upperarm.l'].z
        for v, wd in zip(self.body.data.vertices, self.vweights):
            co = v.co
            ft = 1 + sum(wd.get(b, 0) * (bulk.get(b, 1) - 1) for b in ('hips', 'spine', 'chest'))
            fa = 1 + sum(wd.get(b + s, 0) * (bulk.get(b, 1) - 1) for b in ('upperarm', 'lowerarm', 'wrist', 'hand') for s in ('.l', '.r'))
            fl = 1 + sum(wd.get(b + s, 0) * (bulk.get(b, 1) - 1) for b in ('upperleg', 'lowerleg') for s in ('.l', '.r'))
            x, y, z = co.x * ft, co.y * ft, co.z
            y, z = y * fa, az + (z - az) * fa
            lx = math.copysign(0.171, x)
            x, y = lx + (x - lx) * fl, y * fl
            v.co = (x, y, z)
        self.body.data.update()

    def skin_weights(self, p):
        loc, nrm, idx, dist = self.bvh.find_nearest(p)
        acc = {}
        tot = 0
        for vi in self.face_verts[idx]:
            w = 1.0 / (0.002 + (self.body.data.vertices[vi].co - loc).length)
            tot += w
            for g, gw in self.vweights[vi].items():
                acc[g] = acc.get(g, 0) + gw * w
        return {g: w / tot for g, w in acc.items()}

    # ---- signature accessories
    def visor(self, z0=1.52, z1=1.71, span=72, offset=0.034, thick=0.018, cy=-0.04, cz=1.62, pods='dark', bow=0.016, role='VISOR', rim='NEON'):
        """Sleek wrap-around sports visor fitted to the face by raycasting the head silhouette.
        Uses a single crisp front-facing translucent lens (no muddy double-wall overlap) framed by a
        front-visible beveled glowing neon border with a central nose-bridge notch."""
        g = self.geo
        N = 25
        angs = [math.radians(-span + 2 * span * i / (N - 1)) for i in range(N)]
        rows = [z0 + (z1 - z0) * k / 4 for k in range(5)]
        radii = []
        for th in angs:
            d = Vector((math.sin(th), -math.cos(th), 0))
            best = 0.0
            for z in rows:
                c = Vector((0, cy, z))
                loc, nrm, idx, dist = self.bvh_head.ray_cast(c + d * 2.0, -d)
                if loc is not None:
                    best = max(best, (loc - c).dot(d))
            radii.append(best + offset)
        for _ in range(3):
            radii = [radii[0]] + [(radii[i - 1] + 2 * radii[i] + radii[i + 1]) / 4 for i in range(1, N - 1)] + [radii[-1]]
        w = {'head': 1.0}
        rim_w = 0.018  # front-visible glowing border thickness

        def z_bounds(th):
            # subtle central nose-bridge notch on the bottom rim + sleek wrap taper at temples
            u = abs(th) / max(1e-4, math.radians(span))
            notch = 0.030 * math.exp(-((th / math.radians(15)) ** 2))
            taper = 0.012 * (u ** 2.2)
            return z0 + notch + taper, z1 - taper * 0.5

        def pt(i, frac_z, radial_add=0.0):
            th, r = angs[i], radii[i]
            zb0, zb1 = z_bounds(th)
            z = zb0 + (zb1 - zb0) * frac_z
            k = 1.0 - 4.0 * (frac_z - 0.5) ** 2
            d = Vector((math.sin(th), -math.cos(th), 0))
            return Vector((0, cy, z)) + d * (r + bow * k + radial_add)

        # Single crisp curved front-facing translucent lens (zero inner-wall alpha doubling!)
        if role == 'VISOR':
            lens_pts = []
            for i in range(N):
                for fz in (0.08, 0.5, 0.92):
                    lens_pts.append(pt(i, fz, 0.0))
            bl = g._add_verts(lens_pts, w, 1.0)
            for i in range(N - 1):
                for j in range(2):
                    a, b2 = i * 3 + j, (i + 1) * 3 + j
                    g.face((bl + a, bl + b2, bl + b2 + 1, bl + a + 1), role, True)
        else:
            # Opaque faceplate fallback (e.g. thick shell)
            outer, inner = [], []
            for i in range(N):
                for fz in (0.0, 0.5, 1.0):
                    outer.append(pt(i, fz, thick / 2))
                    inner.append(pt(i, fz, -thick / 2))
            bo = g._add_verts(outer, w, 1.0); bi = g._add_verts(inner, w, 1.0)
            for i in range(N - 1):
                for j in range(2):
                    a, b2 = i * 3 + j, (i + 1) * 3 + j
                    g.face((bo + a, bo + b2, bo + b2 + 1, bo + a + 1), role, True)
                    g.face((bi + a + 1, bi + b2 + 1, bi + b2, bi + a), role, True)

        # Front-visible glowing neon frame around top brow, bottom notched rim, and left/right edges
        def add_rail(frac_outer, frac_inner, r_front=0.008, r_back=-0.014):
            rings = []
            for i in range(N):
                p_fo = pt(i, frac_outer, r_front)
                p_fi = pt(i, frac_inner, r_front)
                p_bi = pt(i, frac_inner, r_back)
                p_bo = pt(i, frac_outer, r_back)
                rings.append([p_fo, p_fi, p_bi, p_bo] if frac_outer > frac_inner else [p_fi, p_fo, p_bo, p_bi])
            g.prism(rings, rim, w, 1.0, cap0=True, cap1=True, smooth=False)

        add_rail(1.04, 0.89, 0.009, -0.015)   # sleek glowing top brow bar
        add_rail(-0.02, 0.11, 0.007, -0.013)  # glowing bottom rim following nose-bridge notch
        for side_i in (0, N - 1):
            p0, p1 = pt(side_i, 0.0, 0.008), pt(side_i, 1.02, 0.008)
            g.lock([p0, (p0 + p1) * 0.5, p1], rim_w * 0.72, rim, w, r1=rim_w * 0.72, sides=6, segs=4, shade=1.0)

        # sleek dark temple pods anchoring the visor
        if pods:
            for th, r in ((angs[0], radii[0]), (angs[-1], radii[-1])):
                d = Vector((math.sin(th), -math.cos(th), 0))
                zb0, zb1 = z_bounds(th)
                c = Vector((0, cy, (zb0 + zb1) * 0.5)) + d * (r - 0.004)
                g.cylinder(c, d, 0.048, 0.045, 8, pods, w, r2=0.036, caprole=pods)

        def surface(th_deg, z, lift=0.0):
            th = math.radians(th_deg)
            f = (th + math.radians(span)) / math.radians(2 * span) * (N - 1)
            i0 = max(0, min(N - 2, int(f)))
            r = radii[i0] + (radii[i0 + 1] - radii[i0]) * (f - i0)
            k = 1.0 - 4 * ((z - (z0 + z1) / 2) / (z1 - z0)) ** 2
            d = Vector((math.sin(th), -math.cos(th), 0))
            return Vector((0, cy, z)) + d * (r + bow * k + lift)
        return surface

    def disc(self, c, axis, R=0.12, bone='hips', core='disc', hub='white'):
        g = self.geo
        w = {bone: 1.0}
        a = Vector(axis).normalized()
        c = Vector(c)
        g.cylinder(c, a, R * 0.9, 0.032, 24, core, w, shade=1.0, smooth=False)
        g.torus(c, a, R * 0.93, 0.021, 24, 6, 'NEON', w)
        for s in (-1, 1):
            g.annulus(c + a * s * 0.017, a, R * 0.42, R * 0.55, 0.006, 24, 'NEON', w)
        g.cylinder(c, a, R * 0.18, 0.05, 10, hub, w, shade=1.0)

    def twin_discs(self, side, z=0.58, x=0.40, R=0.13, tilt=28, holster='dark', hub='white', y=0.0):
        """Two glowing discs holstered on a hip clip, facing outward/forward. side: 'l' (+X) or 'r' (-X)."""
        sx = 1 if side == 'l' else -1
        w = {'hips': 1.0}
        g = self.geo
        g.chamfer_box((sx * (x - 0.08), y, z), (0.07, 0.22, 0.11), holster, w)
        for k, dy in enumerate((-0.09, 0.09)):
            ax = Matrix.Rotation(math.radians(-sx * tilt), 3, 'Z') @ Vector((sx, 0, 0))
            self.disc((sx * (x + 0.015 * (1 - k)), y + dy, z + 0.012 * k), ax, R, hub=hub)

    # ---- finish
    def finish(self, extra_meta=None):
        g = self.geo
        if g.v:
            me = bpy.data.meshes.new(f'{self.id}_bespoke')
            me.from_pydata([tuple(v) for v in g.v], [], g.f)
            me.update()
            ob = bpy.data.objects.new(f'{self.id}_bespoke', me)
            bpy.context.scene.collection.objects.link(ob)
            ra = me.attributes.new('role', 'INT', 'FACE')
            ra.data.foreach_set('value', [self.rid(r) for r in g.frole])
            sh = me.attributes.new('shade', 'FLOAT', 'CORNER')
            sh.data.foreach_set('value', [g.vshade[me.loops[i].vertex_index] for i in range(len(me.loops))])
            me.polygons.foreach_set('use_smooth', g.fsmooth)
            groups = {}
            for vi, wd in enumerate(g.vw):
                for name, wt in wd.items():
                    if wt <= 1e-4: continue
                    if name not in groups: groups[name] = ob.vertex_groups.new(name=name)
                    groups[name].add([vi], wt, 'REPLACE')
            self.body = join([self.body, ob], self.body.name)
        body = self.body
        me = body.data
        roles = np.zeros(len(me.polygons), dtype=np.int32)
        me.attributes['role'].data.foreach_get('value', roles)
        unset = int((roles == 0).sum())
        if unset: raise RuntimeError(f'{self.id}: {unset} faces without role')
        # materials
        atlas_roles = list(self.palette.keys())
        ncol = len(atlas_roles)
        img = bpy.data.images.new(f'{self.id}_atlas', ncol * COL_W, ATLAS_H, alpha=False)
        px = np.zeros((ATLAS_H, ncol * COL_W, 4), dtype=np.float32)
        px[:, :, 3] = 1
        for ci, r in enumerate(atlas_roles):
            base = hx(self.palette[r])
            for j in range(ATLAS_H):
                m = SHADE_LO + (SHADE_HI - SHADE_LO) * (j + 0.5) / ATLAS_H
                px[j, ci * COL_W:(ci + 1) * COL_W, :3] = np.clip(base * m, 0, 1)
        img.pixels.foreach_set(px.ravel())
        img.filepath_raw = os.path.join(HERE, '_cache', f'{self.id}_atlas.png')
        os.makedirs(os.path.dirname(img.filepath_raw), exist_ok=True)
        img.file_format = 'PNG'
        img.save()
        img.pack()
        me.materials.clear()
        me.materials.append(make_atlas_mat(f'{self.id}_atlas', img))
        me.materials.append(make_neon_mat(f'{self.id}_neon', self.accent))
        me.materials.append(make_visor_mat(f'{self.id}_visor', self.visor_color))
        shades = np.ones(len(me.loops), dtype=np.float32)
        me.attributes['shade'].data.foreach_get('value', shades)
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        uv = me.uv_layers.new(name='UVMap')
        uvs = np.zeros((len(me.loops), 2), dtype=np.float32)
        mat_idx = np.zeros(len(me.polygons), dtype=np.int32)
        neon_id, visor_id = self.rid('NEON'), self.rid('VISOR')
        for f in me.polygons:
            r = roles[f.index]
            if r == neon_id: mat_idx[f.index] = 1
            elif r == visor_id: mat_idx[f.index] = 2
            col = atlas_roles.index(self.roles[r]) if self.roles[r] in atlas_roles else 0
            for li in f.loop_indices:
                v = (shades[li] - SHADE_LO) / (SHADE_HI - SHADE_LO)
                uvs[li] = ((col + 0.5) / ncol, min(0.98, max(0.02, v)))
        uv.data.foreach_set('uv', uvs.ravel())
        me.polygons.foreach_set('material_index', mat_idx)
        me.attributes.remove(me.attributes['role'])
        me.attributes.remove(me.attributes['shade'])
        # deformation hygiene
        bpy.ops.object.select_all(action='DESELECT')
        body.select_set(True); bpy.context.view_layer.objects.active = body
        bpy.ops.object.vertex_group_clean(group_select_mode='ALL', limit=0.01)
        bpy.ops.object.vertex_group_limit_total(group_select_mode='ALL', limit=4)
        bpy.ops.object.vertex_group_normalize_all(group_select_mode='ALL', lock_active=False)
        for name in self.bone_head:
            if name not in body.vertex_groups: body.vertex_groups.new(name=name)
        body.parent = self.rig
        body.matrix_parent_inverse = Matrix.Identity(4)
        body.matrix_world = Matrix.Identity(4)
        mod = body.modifiers.new('Armature', 'ARMATURE'); mod.object = self.rig
        # export
        bpy.ops.object.select_all(action='DESELECT')
        self.rig.select_set(True); body.select_set(True)
        bpy.context.view_layer.objects.active = self.rig
        out = os.path.join(OUT_DIR, f'{self.id}.glb')
        bpy.ops.export_scene.gltf(filepath=out, export_format='GLB', use_selection=True, export_animations=False,
                                  export_skins=True, export_apply=False, export_morph=False, export_yup=True)
        stats = {'verts': len(me.vertices), 'faces': len(me.polygons), 'tris': sum(len(p.vertices) - 2 for p in me.polygons)}
        print('EXPORTED', out, stats)
        return stats


def delete_faces(o, mask):
    if not mask.any(): return
    me = o.data
    bpy.ops.object.select_all(action='DESELECT')
    bpy.context.view_layer.objects.active = o
    o.select_set(True)
    me.polygons.foreach_set('select', mask)
    me.vertices.foreach_set('select', np.zeros(len(me.vertices), dtype=bool))
    me.edges.foreach_set('select', np.zeros(len(me.edges), dtype=bool))
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_mode(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')
    me.polygons.foreach_set('select', mask)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.delete(type='FACE')
    bpy.ops.object.mode_set(mode='OBJECT')


def join(objs, name):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active
    o.name = name; o.data.name = name
    return o


def _principled(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    return m, m.node_tree.nodes['Principled BSDF']


def make_atlas_mat(name, img):
    m, p = _principled(name)
    t = m.node_tree.nodes.new('ShaderNodeTexImage'); t.image = img; t.interpolation = 'Linear'
    m.node_tree.links.new(t.outputs['Color'], p.inputs['Base Color'])
    p.inputs['Roughness'].default_value = 0.72
    p.inputs['Metallic'].default_value = 0.0
    return m


def srgb_to_lin(c):
    return [(x / 12.92) if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]


def make_neon_mat(name, accent):
    m, p = _principled(name)
    c = srgb_to_lin(hx(accent))
    p.inputs['Base Color'].default_value = (*c, 1)
    p.inputs['Emission Color'].default_value = (*c, 1)
    p.inputs['Emission Strength'].default_value = 1.6
    p.inputs['Roughness'].default_value = 0.35
    p.inputs['Metallic'].default_value = 0.0
    return m


def make_visor_mat(name, accent):
    m, p = _principled(name)
    c = srgb_to_lin(hx(accent))
    p.inputs['Base Color'].default_value = (*c, 1)
    p.inputs['Alpha'].default_value = 0.34
    p.inputs['Emission Color'].default_value = (*c, 1)
    p.inputs['Emission Strength'].default_value = 0.95
    p.inputs['Roughness'].default_value = 0.05
    p.inputs['Metallic'].default_value = 0.08
    if 'Coat Weight' in p.inputs:
        p.inputs['Coat Weight'].default_value = 1.0
    m.surface_render_method = 'BLENDED'
    m.use_backface_culling = True
    return m


if __name__ == '__main__':
    import heroes
    ids = sys.argv[sys.argv.index('--') + 1].split(',') if '--' in sys.argv else ['all']
    heroes.run(ids)
