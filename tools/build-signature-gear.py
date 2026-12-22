"""Bake the tiny match kit from Quaternius' free Standard zips.

Python 3 + numpy + Pillow. Pass Modular Character Outfits - Fantasy, Characters -
Fantasy Races Kit, Bestiary - Dungeon Monsters Kit, in that order. Never publish
the input zips. Only CC0 Ranger parts enter the GLB. Fantasy Races and Bestiary
are QAL v1.0: the only output using them is finished, flat shorts print artwork.
https://quaternius.com/packs/modularcharacteroutfitsfantasy.html
https://quaternius.com/packs/charactersfantasyraces.html
https://quaternius.com/packs/bestiarydungeonmonsterskit.html
https://quaternius.com/license.html
"""
import io
import json
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

import numpy as np
from PIL import Image, ImageDraw


OUT = Path(__file__).resolve().parents[1] / 'assets' / 'kk' / 'trial' / 'gear'
OUT.mkdir(exist_ok=True)


def read_mesh(model, data, mesh):
    primitive = mesh['primitives'][0]

    def array(index, width):
        a = model['accessors'][index]
        view = model['bufferViews'][a['bufferView']]
        offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        dtype = {5123: '<u2', 5125: '<u4', 5126: '<f4'}[a['componentType']]
        return np.frombuffer(data, dtype, a['count'] * width, offset).reshape(-1, width)

    attrs = primitive['attributes']
    return (array(attrs['POSITION'], 3), array(attrs['NORMAL'], 3),
            array(attrs['TEXCOORD_0'], 2), array(primitive['indices'], 1).reshape(-1, 3))


def build_gear(pack):
    folder = next(n for n in pack.namelist() if n.endswith('/Modular Parts/T_Ranger_BaseColor.png')
                  and '/Legacy/' not in n).rsplit('/', 1)[0] + '/'
    atlas = np.asarray(Image.open(io.BytesIO(pack.read(folder + 'T_Ranger_BaseColor.png'))).convert('RGB'))
    model = dict(asset={'version': '2.0', 'copyright': 'Quaternius Ranger (CC0), adapted for Vyro'},
                 scenes=[{'nodes': []}], scene=0, nodes=[], meshes=[], accessors=[], bufferViews=[])
    data = bytearray()

    def store(values, code, kind, **options):
        i = len(model['accessors'])
        model['bufferViews'].append(dict(buffer=0, byteOffset=len(data), byteLength=values.nbytes))
        model['accessors'].append(dict(bufferView=i, componentType=code, type=kind, count=len(values), **options))
        data.extend(values.tobytes())
        data.extend(bytes(-len(data) % 4))
        return i

    for name, source, pivot in [
        ('Mantle', 'Male_Ranger_Acc_Pauldron', (.212, 1.455, -.069)),
        ('Guard', 'Male_Ranger_Feet_KneePads', (.094, .527, .001)),
        ('Cuff', 'Female_Ranger_Arms_Bracer', (.388, 1.400, -.071)),
    ]:
        g = json.loads(pack.read(folder + source + '.gltf'))
        binary = pack.read(folder + g['buffers'][0]['uri'])
        xyz, normals, uv, faces = read_mesh(g, binary, g['meshes'][0])
        # Store a single shell; mirror it at the contralateral joint in game.
        faces = faces[(xyz[faces, 0] > 0).all(axis=1)]
        ids, index = np.unique(faces.ravel(), return_inverse=True)
        pos = (xyz[ids] - pivot).astype('<f4')
        if name == 'Cuff':
            # The stock bracer follows a bent wrist. Keep the buckles and
            # ridges, but taper its bands around the straight forearm instead.
            along = pos[:, 0]
            pos[:, 1] -= .003
            pos[:, 2] -= np.interp(along, [0, .066, .16, .26], [-.021, -.014, .004, .014])
            radius = np.linalg.norm(pos[:, 1:], axis=1)
            target = np.interp(along, [0, .068, .16, .26], [.055, .055, .048, .033])
            relief = radius - np.interp(along, [0, .068, .16, .26], [.048, .049, .038, .034])
            pos[:, 1:] *= ((target + .55 * relief) / radius)[:, None]
        u, v = (uv[ids] * atlas.shape[0]).astype(int).T
        r, green, b = atlas[v, u].astype(float).T
        # Keep the painted shading; turn leather into graphite and steel into pearl.
        level = np.where(r > green + 12, .045 + b / 620, np.clip((green - 93) / 127, .12, 1))
        if name == 'Guard':
            level[pos[:, 1] > .007] += .32
        colors = np.column_stack((level, level, level, np.ones(len(level))))
        attrs = dict(POSITION=store(pos, 5126, 'VEC3', min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                     NORMAL=store(normals[ids], 5126, 'VEC3'),
                     COLOR_0=store((colors * 255).astype('u1'), 5121, 'VEC4', normalized=True))
        primitive = dict(attributes=attrs, indices=store(index.astype('<u2'), 5123, 'SCALAR'))
        number = len(model['meshes'])
        model['meshes'].append(dict(primitives=[primitive]))
        model['nodes'].append(dict(name=name, mesh=number))
        model['scenes'][0]['nodes'].append(number)

    model['buffers'] = [{'byteLength': len(data)}]
    header = json.dumps(model, separators=(',', ':')).encode()
    header += b' ' * (-len(header) % 4)
    with (OUT / 'ranger.glb').open('wb') as f:
        f.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(header) + len(data), len(header), b'JSON'))
        f.write(header)
        f.write(struct.pack('<I4s', len(data), b'BIN'))
        f.write(data)


def crest(pack, name, bottom, angle, accent):
    data = pack.read(next(n for n in pack.namelist() if n.endswith('/' + name + '.glb')))
    end = 20 + struct.unpack_from('<I', data, 12)[0]
    g = json.loads(data[20:end])
    layers = []
    for mesh in g['meshes']:
        if not mesh['name'].endswith(('_Body', '_Eyes', '_Hair', '_Horns', '_Tusks')):
            continue
        xyz, normals, _, faces = read_mesh(g, memoryview(data)[end + 8:], mesh)
        faces = faces[(xyz[faces, 1] > bottom).all(axis=1)]
        c, s = np.cos(angle), np.sin(angle)
        rotation = np.array([[c, 0, -s], [0, 1, 0], [s, 0, c]])
        triangles = xyz[faces] @ rotation
        lighting = (normals[faces].mean(1) @ rotation) @ [.53, .73, .44]
        if mesh['name'].endswith('_Hair'):
            lighting -= .42
        layers.append((triangles, lighting))
    tri, light = [np.concatenate(values) for values in zip(*layers)]
    xy = tri[:, :, :2]
    low, high = xy.min((0, 1)), xy.max((0, 1))
    scale = 316 / max(high - low)
    xy = (xy - (low + high) / 2) * [1, -1] * scale + [256, 209]
    ink = '#101c32'
    image = Image.new('RGBA', (512, 512))
    draw = ImageDraw.Draw(image)
    for size, color in [(1, '#fffbee'), (.95, ink), (.88, accent), (.83, ink)]:
        edge = [(256 + x * size, 244 + y * size) for x, y in
                [(0, -236), (219, -168), (181, 92), (0, 256), (-181, 92), (-219, -168)]]
        draw.polygon(edge, color)
    palette = [ink, '#415978', accent, '#fffbee']
    tones = np.digitize(light, [-.21, .15, .61])
    for i in tri[:, :, 2].mean(1).argsort():
        draw.polygon(xy[i].flatten().tolist(), palette[tones[i]])
    for y, color in [(358, '#fffbee'), (394, accent)]:
        draw.polygon([(158, y), (256, y + 36), (354, y), (256, y + 65)], color)
    return image.resize((128, 128), Image.Resampling.LANCZOS)


with ZipFile(sys.argv[1]) as outfits:
    build_gear(outfits)
with ZipFile(sys.argv[2]) as races, ZipFile(sys.argv[3]) as monsters:
    art = Image.new('RGBA', (512, 128))
    for i, spec in enumerate([(races, 'Elf_Male', 1.595, .67, '#42eece'),
                              (monsters, 'Imp', 1.36, .34, '#ff7351'),
                              (races, 'Orc_Male', 1.576, .78, '#d2ec45'),
                              (monsters, 'Puglin', .547, 1.18, '#ffba39')]):
        art.paste(crest(*spec), (128 * i, 0))
    art.quantize(128).save(OUT / 'league-print.png', optimize=True)
