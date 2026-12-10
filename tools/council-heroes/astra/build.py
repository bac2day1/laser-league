"""blender --background --factory-startup --python-exit-code 1 --python build.py"""
import json
import struct
import sys
from pathlib import Path
import bpy

HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
OUT=ROOT/'assets'/'council-heroes'/'astra'
SOURCE=ROOT/'assets_src'/'kaykit'/'_build'/'protagonist-a.glb'
sys.path.insert(0,str(HERE))
sys.dont_write_bytecode=True
import mesh
import uniforms
import heads


def read_glb(path):
    b=path.read_bytes()
    n=struct.unpack_from('<I',b,12)[0]
    return json.loads(b[20:20+n]),bytearray(b[28+n:])


def write_glb(path,j,data):
    js=json.dumps(j,separators=(',',':'),ensure_ascii=False).encode()
    js+=b' '*(-len(js)%4)
    data+=bytes(-len(data)%4)
    path.write_bytes(struct.pack('<4sIIII',b'glTF',2,28+len(js)+len(data),len(js),0x4e4f534a)+js+
                     struct.pack('<II',len(data),0x004e4942)+data)


def ibm(j):
    acc=j['accessors'][j['skins'][0]['inverseBindMatrices']]
    view=j['bufferViews'][acc['bufferView']]
    return view.get('byteOffset',0)+acc.get('byteOffset',0),view.get('byteStride',64)


def exact_bind(path):
    # Blender may choose a new edit-bone axis when importing a GLB. The game applies
    # raw glTF local rotation tracks by name; restore the native basis AND inverse.
    ref,buf=read_glb(SOURCE)
    out,data=read_glb(path)
    a,b=ref['skins'][0],out['skins'][0]
    na=[ref['nodes'][i]['name'] for i in a['joints']]
    nb=[out['nodes'][i]['name'] for i in b['joints']]
    assert set(na)==set(nb) and len(na)==len(nb)==23
    ra,rs=ibm(ref)
    wa,ws=ibm(out)
    for k,name in enumerate(nb):
        i=na.index(name)
        native=ref['nodes'][a['joints'][i]]
        node=out['nodes'][b['joints'][k]]
        for field in ('translation','rotation','scale','matrix'):
            node.pop(field,None)
            if field in native:
                node[field]=native[field]
        assert sorted(ref['nodes'][c]['name'] for c in native.get('children',[]))==sorted(out['nodes'][c]['name'] for c in node.get('children',[]))
        data[wa+ws*k:wa+ws*k+64]=buf[ra+rs*i:ra+rs*i+64]
    b['name']='Rig_Medium'
    assert not out.get('animations') and len(out['meshes'])==1
    assert any(n['name']=='Rig_Medium' for n in out['nodes'])
    for n in out['nodes']:
        if 'mesh' in n or n['name']=='Rig_Medium':
            assert not any(k in n for k in ('translation','rotation','scale','matrix')), n
    write_glb(path,out,data)


NOTES=[
  'Gold-bound faceted locs, amber shield, two-tone beard, broad deltoids and double gold hip rotors.',
  'Fuchsia fan ponytail, concentric audio pods, cropped V jersey, pink knee piping and left-hand-side holster.',
  'A hollow, cyan-lined white hood frames a navy asymmetric bob; split circuitwork and left-side rotors.',
  'Swept chestnut quiff, bridge-notched cyan shield, silver shoulder shells, powered outsoles and a match disc bound to handslot.r.',
  'Swept flame ponytail, laughing expression, crossover orange racer top, bare thighs and white sport socks.',
  'Paneled snapback, curved sandwich brim, pale windswept tufts, cargo flap and chartreuse light rails.',
  'Sealed violet helmet, luminous forked optic, cheek guards, segmented white shell and violet knee armour.'
]


def main():
    OUT.mkdir(exist_ok=True,parents=True)
    args=sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else []
    heroes=[]
    for i,key in enumerate(uniforms.IDS):
        if not args or key in args:
            bpy.ops.wm.read_factory_settings(use_empty=True)
            bpy.ops.import_scene.gltf(filepath=str(SOURCE))
            rig=next(o for o in bpy.context.scene.objects if o.type=='ARMATURE')
            assert rig.name=='Rig_Medium' and len(rig.data.bones)==23
            for o in list(bpy.context.scene.objects):
                if o!=rig:bpy.data.objects.remove(o,do_unlink=True)
            shop=mesh.Atelier(rig,uniforms.palette(key),key)
            uniforms.build(shop,key)
            start=len(shop.v)
            heads.build(shop,key)
            assert all(w=={'head':1} for w in shop.w[start:])
            shop.finish()
            path=OUT/(key+'.glb')
            bpy.ops.export_scene.gltf(filepath=str(path),export_format='GLB',export_animations=False,
                                      export_skins=True,export_apply=False,export_all_influences=False,
                                      export_rest_position_armature=True)
            exact_bind(path)
            print('BUILT',key,len(shop.v),'workshop vertices',flush=True)
        heroes.append(dict(id=key,name=key.title(),role=uniforms.DATA[key][-2],accent='#'+uniforms.DATA[key][0],
                           glb=key+'.glb',notes=NOTES[i]))
    (OUT/'manifest.json').write_text(json.dumps({
        'seat':'astra','approach':'Original faceted sportswear, faces and equipment tailored in Blender directly around the imported KayKit Rig_Medium. Native joint-local transforms and inverse-bind matrices are preserved byte-for-byte in the shipped skeleton.',
        'highlights':['One skinned mesh per athlete; shared vertex-color fabric, alloy and shell materials.',
                      'Six expressive faces, one sealed full helmet, five translucent visors and seven distinct head silhouettes.',
                      'Twin beveled induction discs, competition numbers, fitted angular seamwork, articulated fingers and flexible multi-layer trainers.'],
        'heroes':heroes},indent=2)+'\n',encoding='utf-8')


main()
