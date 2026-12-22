"""Blender 5.2: fit a Signal kit to the native Ace or Jet body (Quaternius Standard)."""
import math
import shutil
import tempfile
from pathlib import Path
import sys

import bmesh
import bpy
from mathutils import Vector

args = sys.argv[sys.argv.index('--') + 1:]
source = Path(args[0])
athlete = args[1] if len(args) > 1 else 'ace'
if athlete not in ('ace', 'jet'):
    raise ValueError('Expected ace or jet')
jet = athlete == 'jet'
output = Path(__file__).resolve().parents[1] / 'assets' / 'kk' / 'trial' / (athlete + '.glb')
output.parent.mkdir(exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)


def load(folder, stem):
    bpy.ops.import_scene.gltf(filepath=str(folder / (stem + '.gltf')), import_shading='NORMALS')


base = source / 'Base Characters' / 'Godot - UE'
hair = source / 'Hairstyles' / 'Rigged to Head Bone' / 'glTF (Godot -Unreal)'
# The Standard export names two unused normal maps differently in its glTF.
with tempfile.TemporaryDirectory() as staging:
    temp = Path(staging)
    for item in base.iterdir():
        if item.is_file() and item.suffix in ['.gltf', '.bin', '.png']:
            shutil.copyfile(item, temp / item.name)
    for key in ['T_Eye_Normal', 'T_Hair_1_Normal']:
        shutil.copyfile(base / (key + '.png'), temp / (key + '_png.png'))
    load(temp, 'Superhero_Female_FullBody' if jet else 'Superhero_Male_FullBody')
    for image in bpy.data.images:
        if image.source == 'FILE' and image.has_data:
            image.pack()
arm = bpy.data.objects['Armature']
body = bpy.data.objects['Superhero_Female' if jet else 'SuperHero_Male']
styles = ['Hair_Buns', 'Hair_BuzzedFemale'] if jet else ['Hair_SimpleParted', 'Hair_Beard', 'Hair_Buzzed']
for name in styles:
    load(hair, name)
    piece = bpy.data.objects[name]
    piece.parent = arm
    piece.modifiers[0].object = arm
    piece.data.materials[0] = bpy.data.objects['Eyebrows'].data.materials[0]


def finish(name, color):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*color, 1)
    m.roughness = .74
    return m


cloth = {
    'Jersey': (.02, .3, .5), 'Sleeve': (.02, .3, .5), 'Binding': (.02, .7, .93),
    'Shorts': (.02, .075, .15), 'Compression': (.006, .012, .035),
    'Sneaker': (.87, .93, 1), 'Outsole': (.97, .51, .04),
}
materials = {key: finish(key, color) for key, color in cloth.items()}
for mat in materials.values():
    body.data.materials.append(mat)
slots = {mat.name: i for i, mat in enumerate(body.data.materials)}

# Cut the kit boundaries into the original weighted surface, so an elbow or knee
# can never poke through an independently animated shell.
bm = bmesh.new()
bm.from_mesh(body.data)
shoulder, cuff, collar = (.161, .329, 1.495) if jet else (.2, .39, 1.568)
for axis, levels in [(2, [.102, .635, .651, .67, .725, .8, .91, 1.018, 1.041, 1.06, 1.115, 1.19]),
                     (0, [-cuff - .014, -cuff, -shoulder, shoulder, cuff, cuff + .014])]:
    normal = [0, 0, 0]
    normal[axis] = 1
    for level in levels:
        bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                               plane_co=[value * level for value in normal], plane_no=normal,
                               dist=.00001, clear_inner=axis == 2 and level == .102)

for v in bm.verts:
    x, y, h = v.co
    side = 1 if x > 0 else -1
    if .635 <= h < .86:
        # Open the shorts below the hips, then taper back in at the inner hem.
        fullness = max(0, min(1, (.86 - h) / .14))
        amount = fullness * (.003 if h < .645 else .025)
        v.co.x += amount * max(-.4, min(1, (abs(x) - .102) / .078)) * side
        v.co.y += (y - .034) * amount * 7
    if 1.04 <= h < 1.34:
        fullness = math.sin(math.pi * (h - 1.04) / .30)
        v.co.x *= 1.045 + (.16 if jet else .105) * fullness
        v.co.y *= 1.05 + .16 * fullness
    if jet and 1.21 < h < 1.45 and abs(x) < shoulder and y < -.025:
        # Bridge the center before fitting the panel so vertices stay in order.
        weight = math.sin(math.pi * (h - 1.21) / .24) * (1 - (x / shoulder) ** 2)
        v.co.y += (min(y, -.134) - y) * weight
    if .66 < h < 1.041:
        v.co.y += .019 * math.sin((h - .66) / .381 * math.pi)

# Shape a scoop collar around the front and a shallower drop at the nape.
def neckline(x, y):
    radius = .085 if jet else .112
    drop = (.066 if jet else .092) if y < 0 else .047
    return collar - max(0, 1 - (x / radius) ** 2) * drop


def ease(t):
    t = max(0, min(1, t))
    return t * t * (3 - 2 * t)


def jersey_front(x, depth, h):
    # A single fabric panel drapes from the upper chest, with ease through
    # the waist. Preserve the neck, sleeve seam and shorts binding.
    if h <= 1.041 or h >= 1.405 or depth <= .014 or abs(x) >= .161:
        return x, depth

    upper = ease((h - 1.06) / .24)
    width = .145 + .009 * upper
    reach = .092 + .025 * upper - 1.8 * max(0, h - 1.29) ** 2
    radius = ((abs(x) / width) ** 2.4 + ((depth - .014) / reach) ** 2.4) ** (1 / 2.4)
    weight = ease((h - 1.041) / .105) * ease((1.405 - h) / .024)
    weight *= ease((depth - .014) / .052) * ease((.161 - abs(x)) / .014)
    scale = 1 + .92 * weight * (1 / radius - 1)
    return x * scale, .014 + (depth - .014) * scale


def cloth_radius(x, depth, h):
    # Rounded shoulder-to-waist sections. The print stays smooth while
    # the knit gathers in shallow vertical folds toward the side seams.
    side = abs(x) / .161
    crest = 1.285 - .012 * side ** 2
    rise = max(0, (h - crest) / .125)
    drop = max(0, (crest - h) / .244)
    reach = .118 - .032 * rise ** 2.65 - .032 * drop ** 1.38
    width = .15 + .006 * ease((h - 1.17) / .12) - .01 * ease((h - 1.325) / .09)
    fold = math.sin(98 * abs(x) + 13 * h) * ease((side - .36) / .32)
    reach += .003 * fold * ease((1.3 - h) / .13)
    return ((abs(x) / width) ** 2.15 + (abs(depth - .01) / reach) ** 2.15) ** (1 / 2.15)


def cloth_weight(x, depth, h):
    edge = ease((h - 1.041) / .045) * ease((1.428 - h) / .032)
    return edge * ease((depth - .012) / .052) * ease((.161 - abs(x)) / .018)


def drape_jersey(x, depth, h):
    weight = cloth_weight(x, depth, h)
    if not weight:
        return x, depth
    scale = 1 + .78 * weight * (1 / cloth_radius(x, depth, h) - 1)
    return x * scale, .01 + (depth - .01) * scale


def cloth_normal(x, depth, h, normal):
    # Use the panel's gradient across the print, not the original sculpt's
    # shading. Blend back to the mesh normals at the collar and seams.
    weight = cloth_weight(x, depth, h)
    if not weight:
        return normal
    d = .0005
    gradient = Vector((
        cloth_radius(x + d, depth, h) - cloth_radius(x - d, depth, h),
        cloth_radius(x, depth - d, h) - cloth_radius(x, depth + d, h),
        cloth_radius(x, depth, h + d) - cloth_radius(x, depth, h - d),
    ))
    return normal.lerp(gradient.normalized(), weight).normalized()


for v in bm.verts:
    if v.co.z > 1.35:
        v.co.z -= neckline(v.co.x, v.co.y) - collar
for z in [collar - .023, collar]:
    bmesh.ops.bisect_plane(bm, geom=list(bm.verts) + list(bm.edges) + list(bm.faces),
                           plane_co=(0, 0, z), plane_no=(0, 0, 1), dist=.00001)
for v in bm.verts:
    if v.co.z > 1.35:
        v.co.z += neckline(v.co.x, v.co.y) - collar
    if jet:
        x, depth = jersey_front(v.co.x, -v.co.y, v.co.z)
        x, depth = drape_jersey(x, depth, v.co.z)
        v.co.x, v.co.y = x, -depth
uv = bm.loops.layers.uv.active
for face in bm.faces:
    x, y, h = face.calc_center_median()
    if h < .635:
        name = 'Compression'
    elif h < 1.041:
        name = 'Shorts'
    elif abs(x) > cuff + .014:
        continue
    elif h > 1.41 and sum(v.co.z - neckline(v.co.x, v.co.y) for v in face.verts) > 0:
        continue
    elif abs(x) > cuff:
        name = 'Binding'
    elif abs(x) > shoulder:
        name = 'Sleeve'
    elif h > 1.41 and sum(v.co.z - neckline(v.co.x, v.co.y) + .023 for v in face.verts) > 0:
        name = 'Binding'
    else:
        name = 'Jersey'
    face.material_index = slots[name]
    if name in ('Jersey', 'Shorts'):
        front = y < .015
        for loop in face.loops:
            px, py, z = loop.vert.co
            if name == 'Jersey':
                a = math.atan2(px * .75, -py + .016) / (math.pi * 2)
                u = .25 + a
                if y > .016 and u < .25:
                    u += 1
                t = (z - 1.041) / (collar - 1.088)
            else:
                if z < .865:
                    leg = 1 if x > 0 else -1
                    curve = math.atan2(px - .11 * leg, max(.002, abs(py - .034))) / math.pi
                    lateral = .11 * leg + .21 * curve
                    blend = min(1, (.865 - z) / .1)
                    px = px * (1 - blend) + lateral * blend
                u = (.25 + px / .89) if front else (.75 - px / .89)
                t = (z - .635) / .406
            loop[uv].uv = (u, max(.002, min(.998, t)))
bm.to_mesh(body.data)
bm.free()
if jet:
    body.data.update()
    body.data.normals_split_custom_set_from_vertices([
        cloth_normal(v.co.x, -v.co.y, v.co.z, v.normal) for v in body.data.vertices
    ])


def shoe(side):
    verts, faces, bands = [], [], []
    # Heel counter, heel-to-toe rocker, toe box and a raised tongue.
    rings = [
        (.006, .066, .142, -.012), (.012, .075, .149, -.012),
        (.034, .078, .151, -.012), (.045, .077, .149, -.012),
        (.054, .072, .147, -.012), (.076, .07, .137, -.019),
        (.092, .064, .114, -.04), (.12, .058, .086, -.067),
        (.135, .055, .073, -.079), (.142, .052, .068, -.08),
    ]
    n = 28
    for row, (z, width, length, centre) in enumerate(rings):
        for i in range(n):
            a = i * 2 * math.pi / n
            fx, fz = math.cos(a), math.sin(a)
            front = max(fz, 0)
            verts.append((side * .114 + width * fx * (1 + .24 * fz),
                          -(centre + length * fz), z + .014 * front ** 5))
            if row:
                a0 = row * n + i
                a1 = row * n + (i + 1) % n
                faces.append((a0 - n, a0, a1, a1 - n))
                bands.append(1 if row <= 2 else 3 if row in (3, 9) or (row in (6, 7) and i in (0, 1, 12, 13, 19, 20, 21, 22)) else 0)
    faces.extend([tuple(range(n)), tuple(reversed(range(len(verts) - n, len(verts))))])
    bands.extend([1, 3])
    for j in range(4):
        # Four flat laces, seated on the sloping vamp.
        t = j / 3
        z = .115 + .035 * t
        y = -.061 + .058 * t
        start = len(verts)
        for i in range(9):
            x = (i - 4) * .010
            for edge in [-1, 1]:
                verts.append((side * .114 + x, y + edge * .004, z - x * x * 7 + edge * .002))
            if i:
                n0 = start + 2 * i
                faces.append((n0 - 2, n0, n0 + 1, n0 - 1))
                bands.append(3)
    me = bpy.data.meshes.new('Trainer')
    me.from_pydata(verts, [], faces)
    for m in ['Sneaker', 'Outsole', 'Binding', 'Compression']:
        me.materials.append(materials[m])
    for f, band in zip(me.polygons, bands):
        f.material_index = band
        f.use_smooth = len(f.vertices) == 4
    obj = bpy.data.objects.new('Trainer', me)
    bpy.context.collection.objects.link(obj)
    obj.parent = arm
    obj.modifiers.new('Rig', 'ARMATURE').object = arm
    suffix = 'l' if side == 1 else 'r'
    obj.vertex_groups.new(name='foot_' + suffix).add(list(range(len(verts))), 1, 'REPLACE')


shoe(1)
shoe(-1)
bpy.ops.object.select_all(action='DESELECT')
for obj in [arm, *arm.children]:
    obj.select_set(True)
    if obj.type != 'MESH':
        continue
    while len(obj.data.uv_layers) > 1:
        obj.data.uv_layers.remove(obj.data.uv_layers[-1])
    while obj.data.color_attributes:
        obj.data.color_attributes.remove(obj.data.color_attributes[0])
    for m in obj.data.materials:
        if m.node_tree:
            nodes = m.node_tree.nodes
            for node in list(nodes):
                if node.type == 'TEX_IMAGE' and node.image:
                    if 'Normal' in node.image.name or 'Roughness' in node.image.name:
                        nodes.remove(node)
                    elif node.image.size[0] > 1024:
                        node.image.scale(1024, 1024)
                        node.image.pack()

bpy.context.view_layer.objects.active = arm
bpy.ops.export_scene.gltf(filepath=str(output), export_format='GLB', use_selection=True,
                          export_animations=False, export_image_format='JPEG', export_jpeg_quality=91,
                          export_extras=False, export_yup=True)
