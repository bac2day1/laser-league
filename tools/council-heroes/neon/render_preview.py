"""Renders preview.png (7 heroes in T-pose + 7 live anims.glb poses) and a closeup inspection sheet."""
import os
import math
import bpy
from mathutils import Vector

OUT_DIR = r'V:\repo\laser-league\assets\council-heroes\neon'
TOOLS_DIR = r'V:\repo\laser-league\tools\council-heroes\neon'
ANIMS_SOURCES = [
    r'V:\repo\kaykit-library\data\collection\KayKit Character Animations 1.1\Animations\gltf\Rig_Medium\Rig_Medium_General.glb',
    r'V:\repo\kaykit-library\data\collection\KayKit Character Animations 1.1\Animations\gltf\Rig_Medium\Rig_Medium_MovementBasic.glb',
    r'V:\repo\kaykit-library\data\collection\KayKit Character Animations 1.1\Animations\gltf\Rig_Medium\Rig_Medium_Simulation.glb',
    r'V:\repo\kaykit-library\data\collection\KayKit Character Animations 1.1\Animations\gltf\Rig_Medium\Rig_Medium_CombatRanged.glb',
]

HERO_IDS = ['titan', 'pulse', 'shade', 'striker', 'blaze', 'volt', 'phantom']
ANIM_TESTS = [
    ('Cheering', 18),
    ('Running_A', 6),
    ('Idle_B', 14),
    ('Throw', 13),
    ('Jump_Idle', 10),
    ('Walking_A', 8),
    ('Ranged_1H_Aiming', 12),
]


def setup_studio_scene(res_x, res_y):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = 'PNG'
    if hasattr(scene.eevee, 'taa_render_samples'):
        scene.eevee.taa_render_samples = 32

    # Clean view transform for punchy neon colors
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    scene.view_settings.exposure = 0.2

    # Deep cyber-arena world background
    world = bpy.data.worlds.new('ArenaWorld')
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get('Background')
    bg.inputs['Color'].default_value = (0.025, 0.032, 0.068, 1.0)
    bg.inputs['Strength'].default_value = 0.85

    # Studio 3-point + cool rim lighting
    def add_light(name, ltype, loc, rot, energy, color, size=4.0):
        ld = bpy.data.lights.new(name=name, type=ltype)
        ld.energy = energy
        ld.color = color
        if ltype == 'AREA':
            ld.shape = 'RECTANGLE'
            ld.size = size * 2.2
            ld.size_y = size
        lo = bpy.data.objects.new(name=name, object_data=ld)
        scene.collection.objects.link(lo)
        lo.location = loc
        lo.rotation_euler = rot
        return lo

    # Warm-white front key light
    add_light('Key', 'AREA', (0.0, -9.0, 6.5), (math.radians(58), 0, 0), 1400, (1.0, 0.96, 0.92), size=7.0)
    # Cool cyan-blue rim light from behind
    add_light('RimCyan', 'AREA', (-5.0, 7.0, 5.5), (math.radians(-125), 0, math.radians(-20)), 1100, (0.45, 0.85, 1.0), size=6.0)
    # Magenta accent rim from right-back
    add_light('RimPink', 'AREA', (6.0, 6.5, 5.0), (math.radians(-125), 0, math.radians(20)), 900, (1.0, 0.45, 0.85), size=6.0)
    # Soft front-low fill so faces under caps/hoods/visors are crystal clear
    add_light('Fill', 'AREA', (0.0, -8.0, 1.2), (math.radians(85), 0, 0), 420, (0.82, 0.90, 1.0), size=9.0)

    return scene


def add_stage_floor(z_level, y_center, width=18.0, depth=4.5, mat_name='StageFloor'):
    bpy.ops.mesh.primitive_plane_add(size=1.0, location=(0.0, y_center, z_level))
    fl = bpy.context.active_object
    fl.scale = (width, depth, 1.0)
    mat = bpy.data.materials.new(mat_name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes['Principled BSDF']
    bsdf.inputs['Base Color'].default_value = (0.035, 0.045, 0.085, 1.0)
    bsdf.inputs['Roughness'].default_value = 0.25
    bsdf.inputs['Metallic'].default_value = 0.3
    fl.data.materials.append(mat)
    return fl


def import_hero_at(hid, loc, yaw_deg=0.0):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=os.path.join(OUT_DIR, f'{hid}.glb'))
    added = [o for o in bpy.data.objects if o not in before]
    arm = next((o for o in added if o.type == 'ARMATURE'), None)
    assert arm is not None, f'No armature in {hid}.glb'
    arm.location = loc
    arm.rotation_euler = (0.0, 0.0, math.radians(yaw_deg))
    return arm, added


def load_actions_from_anims():
    acts = {}
    for src in ANIMS_SOURCES:
        if not os.path.exists(src):
            continue
        before_objs = set(bpy.data.objects)
        before_acts = set(bpy.data.actions)
        bpy.ops.import_scene.gltf(filepath=src)
        for o in list(bpy.data.objects):
            if o not in before_objs:
                bpy.data.objects.remove(o, do_unlink=True)
        for a in bpy.data.actions:
            if a not in before_acts:
                acts[a.name] = a
    return acts


def apply_action_pose(arm, action, frame):
    arm.animation_data_create()
    arm.animation_data.action = action
    if hasattr(action, 'slots') and len(action.slots) > 0:
        for slot in action.slots:
            if slot.target_id_type == 'OBJECT':
                arm.animation_data.action_slot = slot
                break
    bpy.context.scene.frame_set(frame)
    bpy.context.view_layer.update()


def point_camera(cam, loc, target, lens=55.0):
    cam.location = Vector(loc)
    direction = Vector(target) - cam.location
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens


def render_contact_sheet():
    scene = setup_studio_scene(2240, 1260)
    actions = load_actions_from_anims()

    spacing = 2.15
    start_x = -spacing * 3.0

    # Top row: ALL 7 heroes in T-pose on elevated studio riser (Z = 2.85)
    add_stage_floor(2.85, 0.0, width=22.0, depth=4.5, mat_name='FloorTop')
    for i, hid in enumerate(HERO_IDS):
        x = start_x + i * spacing
        import_hero_at(hid, (x, 0.0, 2.85), yaw_deg=-10.0)

    # Bottom row: ALL 7 heroes driven LIVE by anims.glb clips (Z = 0.0)
    add_stage_floor(0.0, 0.0, width=22.0, depth=4.5, mat_name='FloorBot')
    anim_arms = []
    for i, hid in enumerate(HERO_IDS):
        x = start_x + i * spacing
        arm, _ = import_hero_at(hid, (0.0, 0.0, 0.0), yaw_deg=0.0)
        anim_name, frame = ANIM_TESTS[i]
        act = actions.get(anim_name)
        if act is not None:
            apply_action_pose(arm, act, frame)
            pose_mats = {pb.name: pb.matrix_basis.copy() for pb in arm.pose.bones}
            arm.animation_data_clear()
            for pb in arm.pose.bones:
                pb.matrix_basis = pose_mats[pb.name]
            anim_arms.append((hid, anim_name, frame))
        else:
            print(f'WARNING: action {anim_name} not found!')
        # Position hero cleanly on stage AFTER baking pose so action root-location doesn't snap to 0!
        arm.location = (x, 0.0, 0.0)
        arm.rotation_euler = (0.0, 0.0, math.radians(-16.0))
    bpy.context.view_layer.update()
    print('[NEON] Applied live anim poses:', anim_arms)

    # Wide clean framing capturing ALL 7 heroes (titan -> phantom) in both rows!
    cam_data = bpy.data.cameras.new('MainCam')
    cam = bpy.data.objects.new('MainCam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    point_camera(cam, (0.0, -17.5, 2.75), (0.0, 0.0, 2.60), lens=37.0)

    out_img = os.path.join(OUT_DIR, 'preview.png')
    scene.render.filepath = out_img
    bpy.ops.render.render(write_still=True)
    print(f'[NEON] Rendered {out_img}')


def render_closeups():
    """Render tight head/upper-body 2-row inspection sheet (4 top, 3 bottom) with ALL 7 fully visible."""
    scene = setup_studio_scene(2000, 1150)
    positions = [
        # Top 4: Titan, Pulse, Shade, Striker
        (-3.15, 0.0, 2.25), (-1.05, 0.0, 2.25), (1.05, 0.0, 2.25), (3.15, 0.0, 2.25),
        # Bottom 3: Blaze, Volt, Phantom
        (-2.10, 0.0, 0.0), (0.0, 0.0, 0.0), (2.10, 0.0, 0.0),
    ]
    for i, hid in enumerate(HERO_IDS):
        import_hero_at(hid, positions[i], yaw_deg=-18.0)

    cam_data = bpy.data.cameras.new('CloseCam')
    cam = bpy.data.objects.new('CloseCam', cam_data)
    scene.collection.objects.link(cam)
    scene.camera = cam
    point_camera(cam, (0.0, -11.5, 2.55), (0.0, 0.0, 2.45), lens=44.0)

    out_img = os.path.join(TOOLS_DIR, 'closeup_check.png')
    scene.render.filepath = out_img
    bpy.ops.render.render(write_still=True)
    print(f'[NEON] Rendered {out_img}')


if __name__ == '__main__':
    render_contact_sheet()
    render_closeups()
