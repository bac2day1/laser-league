"""Contact-sheet renderer for the Opus seat: row 1 = all heroes in T-pose, row 2 = same heroes posed by real
KayKit Rig_Medium animation clips (proves skinning against the shared skeleton).
usage: blender -b --python render_preview.py -- <out.png> [ids] [mode]
mode: sheet (default) | turn (front/side/back of each id) | anim (several clips per id)"""
import bpy, sys, os, math
from mathutils import Vector, Matrix

OUT_DIR = r"V:\repo\laser-league\assets\council-heroes\opus"
ANIM_DIR = r"V:\repo\kaykit-library\data\collection\KayKit Character Animations 1.1\Animations\gltf\Rig_Medium"
ANIM_FILES = ('Rig_Medium_General.glb', 'Rig_Medium_MovementBasic.glb', 'Rig_Medium_MovementAdvanced.glb', 'Rig_Medium_Simulation.glb', 'Rig_Medium_CombatRanged.glb', 'Rig_Medium_CombatMelee.glb')
ORDER = ['titan', 'pulse', 'shade', 'striker', 'blaze', 'volt', 'phantom']
POSES = {'titan': ('Cheering', 0.45), 'pulse': ('Running_A', 0.25), 'shade': ('Ranged_Magic_Raise', 0.5), 'striker': ('Throw', 0.38),
         'blaze': ('Jump_Full_Short', 0.35), 'volt': ('Crouching', 0.4), 'phantom': ('Ranged_Magic_Shoot', 0.4)}

argv = sys.argv[sys.argv.index('--') + 1:]
out = argv[0]
ids = argv[1].split(',') if len(argv) > 1 and argv[1] != 'all' else ORDER
mode = argv[2] if len(argv) > 2 else 'sheet'

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene


def import_hero(hid, x, y=0.0, rotz=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, hid + '.glb'))
    new = set(bpy.data.objects) - before
    rig = [o for o in new if o.type == 'ARMATURE'][0]
    for o in new:
        if o.parent is None:
            o.rotation_mode = 'XYZ'; o.location = (x, y, 0); o.rotation_euler = (0, 0, rotz)
    return rig


actions = {}
def load_anims():
    for f in ANIM_FILES:
        before = set(bpy.data.objects); acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=os.path.join(ANIM_DIR, f))
        for a in set(bpy.data.actions) - acts:
            actions[a.name] = a
        for o in set(bpy.data.objects) - before:
            bpy.data.objects.remove(o, do_unlink=True)
    print('ACTIONS', sorted(actions))


def find_action(name):
    for k, a in actions.items():
        if k == name or k.startswith(name): return a
    for k, a in actions.items():
        if name.lower() in k.lower(): return a
    return list(actions.values())[0]


def pose(rig, clip, t):
    act = find_action(clip)
    rig.animation_data_create()
    rig.animation_data.action = act
    if hasattr(rig.animation_data, 'action_slot') and len(getattr(act, 'slots', [])):
        rig.animation_data.action_slot = act.slots[0]
    f0, f1 = act.frame_range
    sc.frame_set(int(f0 + (f1 - f0) * t))
    mats = {b.name: b.matrix_basis.copy() for b in rig.pose.bones}
    rig.animation_data.action = None
    for b in rig.pose.bones: b.matrix_basis = mats[b.name]
    return act.name


def setup_render(w, h, cam_loc, cam_rot, ortho):
    sc.render.engine = 'BLENDER_EEVEE'
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'Medium High Contrast'
    cam = bpy.data.cameras.new('cam'); cam.type = 'ORTHO'; cam.ortho_scale = ortho
    co = bpy.data.objects.new('cam', cam); sc.collection.objects.link(co); sc.camera = co
    co.location = cam_loc; co.rotation_euler = cam_rot
    world = bpy.data.worlds.new('w'); sc.world = world; world.use_nodes = True
    bg = world.node_tree.nodes['Background']; bg.inputs[0].default_value = (0.05, 0.045, 0.12, 1); bg.inputs[1].default_value = 1.0
    for name, energy, rot, col in (('key', 3.2, (50, 0, -35), (1, 0.97, 0.94)), ('fill', 1.2, (65, 0, 60), (0.7, 0.75, 1.0)), ('rim', 2.5, (120, 0, 180), (0.75, 0.6, 1.0))):
        l = bpy.data.lights.new(name, 'SUN'); l.energy = energy; l.color = col
        lo = bpy.data.objects.new(name, l); sc.collection.objects.link(lo)
        lo.rotation_euler = [math.radians(a) for a in rot]
    bpy.ops.mesh.primitive_plane_add(size=80, location=(0, 0, 0))
    floor = bpy.context.active_object
    m = bpy.data.materials.new('floor'); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']; p.inputs['Base Color'].default_value = (0.03, 0.035, 0.08, 1); p.inputs['Roughness'].default_value = 0.35
    floor.data.materials.append(m)
    try:
        sc.eevee.use_raytracing = True
    except Exception:
        pass


if mode == 'sheet':
    # two stacked renders (T-pose row, animated row) stitched into one contact sheet
    load_anims()
    gap = 1.55
    n = len(ids)
    tpose, posed, labels = [], [], []
    for i, hid in enumerate(ids):
        x = (i - (n - 1) / 2) * gap
        rig = import_hero(hid, x, 0, math.radians(-15))
        tpose.append([o for o in bpy.data.objects if o == rig or o.parent == rig])
        rig = import_hero(hid, x, 0, math.radians(-15))
        labels.append(pose(rig, *POSES.get(hid, ('Idle_A', 0.3))))
        posed.append([o for o in bpy.data.objects if o == rig or o.parent == rig])
    print('POSED', labels)
    width = n * gap + 0.3
    W, Hh = 2800, 900
    setup_render(W, Hh, (0, -30, 1.25 + 30 * math.tan(math.radians(4))), (math.radians(86), 0, 0), width)
    import numpy as np
    rows = []
    for show, hide, tag in ((tpose, posed, 'tpose'), (posed, tpose, 'anim')):
        for grp in hide:
            for o in grp: o.hide_render = True
        for grp in show:
            for o in grp: o.hide_render = False
        p = out.replace('.png', f'_{tag}.png')
        sc.render.filepath = p
        bpy.ops.render.render(write_still=True)
        img = bpy.data.images.load(p)
        rows.append(np.array(img.pixels[:], dtype=np.float32).reshape(Hh, W, 4))
        bpy.data.images.remove(img)
        os.remove(p)
    sheet = np.concatenate([rows[1], rows[0]], axis=0)
    im = bpy.data.images.new('sheet', W, Hh * 2, alpha=True)
    im.pixels.foreach_set(sheet.ravel())
    im.filepath_raw = out; im.file_format = 'PNG'; im.save()
    print('WROTE', out)
    sys.exit(0)
elif mode == 'turn':
    gap = 1.5
    k = 0
    for hid in ids:
        for rot in (0, -50, 90, 180):
            import_hero(hid, k * gap, 0, math.radians(rot)); k += 1
    setup_render(450 * k, 760, ((k - 1) * gap / 2, -30, 1.25), (math.radians(90), 0, 0), k * gap)
elif mode == 'face':
    gap = 1.25
    k = 0
    for hid in ids:
        for rot in (0, -40, 180):
            import_hero(hid, k * gap, 0, math.radians(rot)); k += 1
    setup_render(420 * k, 470, ((k - 1) * gap / 2, -30, 1.72), (math.radians(90), 0, 0), k * gap)
elif mode == 'anim':
    load_anims()
    clips = argv[3].split(',') if len(argv) > 3 else ['Idle', 'Running_A', 'Cheer', 'Throw', 'Jump_Full_Short', 'Hit_A']
    gap = 1.6
    k = 0
    for hid in ids:
        for c in clips:
            rig = import_hero(hid, k * gap, 0, math.radians(-25))
            print('CLIP', hid, pose(rig, c, 0.4)); k += 1
    setup_render(330 * k, 760, ((k - 1) * gap / 2, -30, 1.15), (math.radians(90), 0, 0), k * gap)

sc.render.filepath = out
bpy.ops.render.render(write_still=True)
print('WROTE', out)
