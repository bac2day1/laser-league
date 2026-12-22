"""Bake in-place Quaternius UAL 1 and 2 Standard actions onto Ace or Jet (Blender 5.2)."""
import sys
from pathlib import Path

import bpy
from mathutils import Quaternion, Vector


folder = Path(__file__).resolve().parents[1] / 'assets' / 'kk' / 'trial'
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = 120
library1, library2, *options = sys.argv[sys.argv.index('--') + 1:]
body = options[0] if options else 'ace'
if body not in ('ace', 'jet'):
    raise ValueError('Expected ace or jet')
bpy.ops.import_scene.gltf(filepath=str(folder / (body + '.glb')))
athlete = bpy.data.objects['Armature']
bpy.ops.import_scene.gltf(filepath=str(Path(library1).resolve()))
model = next(o for o in scene.objects if o.type == 'ARMATURE' and o != athlete)
model.animation_data.use_nla = False
bpy.ops.import_scene.gltf(filepath=str(Path(library2).resolve()))
athlete.animation_data_create()

# Keep the Superhero's proportions. A local translation copied from the UAL
# mannequin would shorten the legs and pull the shoulders out of their sockets.
links = []
for bone in athlete.pose.bones:
    src = model.pose.bones[bone.name]
    offset = src.bone.matrix_local.to_quaternion().inverted() @ bone.bone.matrix_local.to_quaternion()
    local = bone.bone.matrix_local.to_quaternion()
    if bone.parent:
        parent = bone.parent.bone.matrix_local.to_quaternion()
        local = parent.inverted() @ local
    links.append((bone, src, offset, local.inverted()))
feet = []
for side in ('l', 'r'):
    foot = athlete.pose.bones['foot_' + side]
    shoe = next(o for o in athlete.children if o.type == 'MESH' and o.vertex_groups.get(foot.name)
                and o.name.startswith('Trainer') and any(g.group == o.vertex_groups[foot.name].index
                                                        for g in o.data.vertices[0].groups))
    inv = foot.bone.matrix_local.inverted()
    feet.append((foot, [inv @ v.co for v in shoe.data.vertices if v.co.z < .03]))

for name in ['Idle_Loop', 'Walk_Loop', 'Sprint_Loop', 'Jog_Fwd_Loop', 'Crouch_Idle_Loop',
             'Hit_Chest', 'Hit_Head', 'Dance_Loop', 'Jump_Land', 'OverhandThrow', 'Idle_No_Loop']:
    action = bpy.data.actions[name]
    model.animation_data.action = action
    model.animation_data.action_slot = action.slots[0]
    last = round(action.frame_range[1])
    athlete.animation_data.action = None
    # The foot turns rapidly through toe-off. Sample the sole between the 30 Hz
    # source keys so interpolation cannot drive the trainer through the court.
    step = 1 if name == 'Sprint_Loop' else 4
    for frame in range(0, last + 1, step):
        scene.frame_set(0 if frame == last and name.endswith('_Loop') else frame)
        world = {bone.name: src.matrix.to_quaternion() @ offset for bone, src, offset, _ in links}
        for bone, src, offset, inverse in links:
            pose = world[bone.name]
            if bone.parent:
                pose = world[bone.parent.name].inverted() @ pose
            local = inverse @ pose
            if name == 'Idle_Loop' and bone.name.startswith(('index_', 'middle_', 'ring_', 'pinky_', 'thumb_')):
                local = local.slerp(Quaternion(), .58)
            if local.dot(bone.rotation_quaternion) < 0:
                local.negate()
            bone.rotation_quaternion = local
            bone.keyframe_insert('rotation_quaternion', frame=frame)
        pelvis = athlete.pose.bones['pelvis']
        src = model.pose.bones['pelvis']
        delta = src.head - src.bone.head_local
        pelvis.location = pelvis.bone.matrix_local.to_quaternion().inverted() @ delta
        bpy.context.view_layer.update()
        ground = min((foot.matrix @ v).z for foot, sole in feet for v in sole)
        # Preserve the flight phase of the sprint, not a floating walk or idle.
        lift = 0
        if name in ('Sprint_Loop', 'Jog_Fwd_Loop', 'Dance_Loop'):
            lift = max(0, min(model.pose.bones[key + side].head.z - height
                              for side in ('l', 'r') for key, height in [('foot_', .105), ('ball_', .015)]))
        pelvis.location += pelvis.bone.matrix_local.to_quaternion().inverted() @ Vector((0, 0, lift - ground))
        pelvis.keyframe_insert('location', frame=frame)
    baked = athlete.animation_data.action
    action.name = 'Source_' + name
    baked.name = name
    track = athlete.animation_data.nla_tracks.new()
    track.name = name
    track.strips.new(name, 0, baked)
    track.mute = True

athlete.animation_data.action = None
for track in athlete.animation_data.nla_tracks:
    track.mute = False
bpy.ops.object.select_all(action='DESELECT')
athlete.select_set(True)
bpy.context.view_layer.objects.active = athlete
bpy.ops.export_scene.gltf(filepath=str(folder / (body + '-motion.glb')), export_format='GLB', use_selection=True,
                          export_animations=True, export_animation_mode='NLA_TRACKS', export_yup=True,
                          export_optimize_animation_size=True, export_force_sampling=True)
