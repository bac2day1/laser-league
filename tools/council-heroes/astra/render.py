"""Re-import the final GLBs. Run check.mjs --render first, then sheet.mjs after this script."""
import json
import math
import sys
from pathlib import Path
import bpy
from mathutils import Matrix, Vector

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
OUT=ROOT/'assets'/'council-heroes'/'astra'
ids=[h['id'] for h in json.loads((OUT/'manifest.json').read_text())['heroes']]
poses=json.loads((HERE/'pose-samples.json').read_text())
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=10
scene.cycles.use_denoising=True
scene.cycles.transparent_max_bounces=5
scene.cycles.max_bounces=5
scene.render.film_transparent=True
scene.render.image_settings.file_format='PNG'
scene.render.image_settings.color_mode='RGBA'
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
world=bpy.data.worlds.new('Studio • azure skylight')
scene.world=world
world.use_nodes=True
bg=world.node_tree.nodes.get('Background')
bg.inputs['Color'].default_value=(.58,.69,.88,1)
bg.inputs['Strength'].default_value=.53


def sun(name,source,energy,color,size):
    lt=bpy.data.lights.new(name,'SUN')
    lt.energy=energy;lt.color=color;lt.angle=math.radians(size)
    o=bpy.data.objects.new(name,lt);scene.collection.objects.link(o)
    o.rotation_euler=(-Vector(source)).to_track_quat('-Z','Y').to_euler()


sun('Warm stadium key',(-2.2,-4,4.4),3.1,(1.,.865,.76),17)
sun('Cool sideline fill',(3.5,-1,2.1),1.2,(.62,.79,1.),24)
sun('Backboard rim',(1.5,3,2.1),2.6,(.83,.77,1.),12)
scene.view_layers[0].use_pass_emit=True
tree=bpy.data.node_groups.new('Bloom source','CompositorNodeTree')
scene.compositing_node_group=tree
tree.interface.new_socket(name='Image',in_out='OUTPUT',socket_type='NodeSocketColor')
render_layers=tree.nodes.new('CompositorNodeRLayers')
render_layers.scene=scene
dest=tree.nodes.new('NodeGroupOutput')
tree.links.new(render_layers.outputs['Image'],dest.inputs['Image'])
emission=tree.nodes.new('CompositorNodeOutputFile')
emission.directory=str(HERE)
emission.format.media_type='IMAGE'
emission.format.file_format='PNG'
emission.file_output_items.new('RGBA','Glow')
emission.save_as_render=False
tree.links.new(render_layers.outputs['Emission'],emission.inputs['Glow'])
camdata=bpy.data.cameras.new('Field camera')
cam=bpy.data.objects.new('Field camera',camdata);scene.collection.objects.link(cam)
scene.camera=cam;camdata.type='ORTHO'
rigs={}
for key in ids:
    before=set(scene.objects)
    bpy.ops.import_scene.gltf(filepath=str(OUT/(key+'.glb')))
    objects=set(scene.objects)-before
    r=next(o for o in objects if o.type=='ARMATURE')
    meshes=[o for o in objects if o.type=='MESH' and o.find_armature()==r]
    r.rotation_mode='XYZ'
    rigs[key]=r,meshes


def rest(rig):
    for b in rig.pose.bones:b.matrix_basis=Matrix.Identity(4)


def pose(rig,key):
    # THREE's actual skin palette is converted from glTF Y-up, not reinterpreted
    # as Blender Euler angles. This preserves bind axes even at wrists and toes.
    C=Matrix.Rotation(math.pi/2,4,'X')
    mats={}
    for b in rig.data.bones:
        arr=poses[key]['bones'][b.name]
        delta=Matrix([arr[i:i+4] for i in range(0,16,4)]).transposed()
        mats[b.name]=C@delta@C.inverted()@b.matrix_local
    for pb in rig.pose.bones:
        b=pb.bone;desired=mats[b.name]
        local=b.matrix_local.inverted()@desired
        if b.parent:
            local=b.matrix_local.inverted()@b.parent.matrix_local@mats[b.parent.name].inverted_safe()@desired
        pb.matrix_basis=local


def bounds(meshes):
    bpy.context.view_layer.update()
    dg=bpy.context.evaluated_depsgraph_get()
    vertices=[]
    for o in meshes:
        ev=o.evaluated_get(dg)
        vertices.extend(ev.matrix_world @ v.co for v in ev.data.vertices)
    return tuple((min(p[j] for p in vertices),max(p[j] for p in vertices)) for j in range(3))


def render(label):
    portrait=label=='faces'; motion=label in ('motion','audit')
    pitch=math.radians(4 if portrait else 6)
    spacing=1.038 if portrait else (1.86 if motion else 2.035)
    height=395 if portrait else (508 if motion else 453)
    scene.render.resolution_x=2800;scene.render.resolution_y=height;scene.render.resolution_percentage=100
    camdata.ortho_scale=spacing*7
    vertical=camdata.ortho_scale*height/2800
    target=Vector((0,0,1.678 if portrait else vertical*.475))
    cam.location=target+Vector((0,-12*math.cos(pitch),12*math.sin(pitch)))
    cam.rotation_euler=(target-cam.location).to_track_quat('-Z','Y').to_euler()
    angles=([14,-14,10,12,-10,19,19] if not motion else [31,-41,-31,-33,-20,38,34])
    if label=='audit':angles=[156,-137,168,-157,-135,157,150]
    for i,key in enumerate(ids):
        rig,meshes=rigs[key]
        rest(rig);rig.location=(0,0,0);rig.scale=(1,1,1)
        rig.rotation_euler=(0,0,math.radians(angles[i]))
        if motion:pose(rig,key)
        if portrait:
            rig.location.x=(i-3)*spacing+(.072 if key=='blaze' else -.025 if key=='pulse' else 0)
        else:
            bx,by,bz=bounds(meshes)
            rig.location.x=(i-3)*spacing-(bx[0]+bx[1])*.5
            rig.location.y=-(by[0]+by[1])*.5
            rig.location.z=-bz[0]
    bpy.context.view_layer.update()
    scene.render.filepath=str(HERE/(label+'.png'))
    emission.file_name='aov-'+label
    bpy.ops.render.render(write_still=True)
    print('RENDERED',label,flush=True)


labels=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else ['rest','faces','motion']
for label in labels:render(label)
