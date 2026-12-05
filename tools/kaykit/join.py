"""Headless Blender step of tools/kaykit/build.mjs: merge each hero's skinned meshes into ONE mesh (one draw call, one skin) and export a GLB without animations.
Bone-parented props (non-skinned meshes) stay separate so they keep following their bone.
usage: blender --background --python join.py -- jobs.json   (jobs = [{"src": ..., "dst": ...}])"""
import bpy, sys, json

jobs = json.load(open(sys.argv[sys.argv.index('--') + 1]))
for j in jobs:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=j['src'])
    meshes = [o for o in bpy.data.objects if o.type == 'MESH' and any(m.type == 'ARMATURE' for m in o.modifiers)]
    for o in bpy.data.objects:
        o.select_set(False)
    for o in meshes:
        o.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    bpy.ops.object.join()
    bpy.context.active_object.name = 'Body'
    bpy.ops.export_scene.gltf(filepath=j['dst'], export_format='GLB', export_animations=False, export_skins=True, export_apply=False)
    print('JOINED', j['dst'])
