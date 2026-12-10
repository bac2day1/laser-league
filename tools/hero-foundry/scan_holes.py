"""Mandatory 360-degree backface-exposure hole scanner for Hero Foundry GLBs.
Usage: blender -b --python tools/hero-foundry/scan_holes.py -- <glb_path_1> [glb_path_2 ...]
Prints JSON summary per GLB on lines prefixed with HOLE_AUDIT:"""
import bpy, bmesh, math, sys, os, json
from mathutils import Vector
from mathutils.bvhtree import BVHTree

args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []

for path in args:
    if not os.path.exists(path):
        print('HOLE_AUDIT:' + json.dumps({'path': path, 'error': 'missing'}))
        continue
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    bm = bmesh.new()
    for o in bpy.data.objects:
        if o.type != 'MESH':
            continue
        me = o.data
        tmp = bmesh.new()
        tmp.from_mesh(me)
        tmp.faces.ensure_lookup_table()
        # Exclude translucent visor/glass primitives (intentionally single-sided)
        kill = [f for f in tmp.faces if f.material_index < len(me.materials) and any(k in me.materials[f.material_index].name.lower() for k in ('visor', 'glass', 'lens'))]
        if kill:
            bmesh.ops.delete(tmp, geom=kill, context='FACES')
        tmp.transform(o.matrix_world)
        m2 = bpy.data.meshes.new('tmp')
        tmp.to_mesh(m2)
        tmp.free()
        bm.from_mesh(m2)
        bpy.data.meshes.remove(m2)
    bm.faces.ensure_lookup_table()
    bvh = BVHTree.FromBMesh(bm)

    bad = []
    # Dense 360-degree sweep including upward-looking rays under caps/beanies/helmets!
    zs = (0.55, 0.70, 0.85, 0.95, 1.05, 1.15, 1.25, 1.38, 1.48, 1.54, 1.60, 1.65, 1.70, 1.76, 1.84, 1.94, 2.04)
    for z in zs:
        elevs = (-0.52, -0.25, 0.0, 0.25) if 1.45 <= z <= 1.85 else (-0.30, 0.0, 0.25)
        for deg in range(0, 360, 10):
            th = math.radians(deg)
            for elev in elevs:
                d = Vector((-math.sin(th), math.cos(th), -elev)).normalized()
                orig = Vector((0, 0, z)) - d * 2.5
                loc, nrm, idx, dist = bvh.ray_cast(orig, d)
                if loc is not None and nrm.dot(d) > 0.18:
                    bad.append((loc.x, loc.y, loc.z, deg))
    clusters = {}
    for x, y, z, deg in bad:
        k = (round(x / 0.16), round(y / 0.16), round(z / 0.16))
        clusters.setdefault(k, []).append((x, y, z, deg))
    sig = []
    for v in clusters.values():
        if len(v) >= 2:
            sig.append({
                'hits': len(v),
                'pos': [round(sum(p[i] for p in v) / len(v), 2) for i in range(3)],
                'deg': v[0][3],
            })
    sig.sort(key=lambda r: -r['hits'])
    bm.free()
    print('HOLE_AUDIT:' + json.dumps({
        'path': path,
        'backfaceHits': len(bad),
        'holeClusters': len(sig),
        'clusters': sig[:8],
        'pass': len(sig) == 0,
    }))
