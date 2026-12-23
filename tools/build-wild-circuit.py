"""Bake Wild Circuit with numpy. Pass Standard zips: Universal Base Characters, Modular Character Outfits - Fantasy."""
import json
import math
from pathlib import Path
import struct
import sys
from zipfile import ZipFile

import numpy as np


out = Path(__file__).resolve().parents[1] / 'assets' / 'kk' / 'trial' / 'gear' / 'circuit.glb'
model = dict(asset={'version': '2.0', 'copyright': 'Vyro; Silk and hood adapted from Quaternius (CC0)'},
             scenes=[{'nodes': []}], scene=0, nodes=[], meshes=[], accessors=[], bufferViews=[])
binary = bytearray()
vertices, faces, colors = [], [], []
gold, ivory, ink, ice = 'ffb74e', 'fff1d6', '16172e', '8effff'


def store(a, code, kind, **options):
    index = len(model['accessors'])
    model['bufferViews'].append(dict(buffer=0, byteOffset=len(binary), byteLength=a.nbytes))
    model['accessors'].append(dict(bufferView=index, componentType=code, type=kind, count=len(a), **options))
    binary.extend(a.tobytes())
    binary.extend(bytes(-len(binary) % 4))
    return index


def finish(name):
    pos = np.asarray(vertices, dtype='<f4') * .001
    idx = np.asarray(faces, dtype='<u2').reshape(-1, 3)
    a, b, c = pos[idx].transpose(1, 0, 2)
    normals = np.zeros_like(pos)
    for column in idx.T:
        np.add.at(normals, column, np.cross(b - a, c - a))
    normals /= np.maximum(np.linalg.norm(normals, axis=1, keepdims=True), 1e-12)
    attrs = dict(POSITION=store(pos, 5126, 'VEC3', min=pos.min(0).tolist(), max=pos.max(0).tolist()),
                 NORMAL=store(normals, 5126, 'VEC3'),
                 COLOR_0=store(np.asarray(colors, dtype='u1'), 5121, 'VEC4', normalized=True))
    primitive = dict(attributes=attrs, indices=store(idx.ravel(), 5123, 'SCALAR'))
    i = len(model['meshes'])
    model['meshes'].append(dict(primitives=[primitive]))
    model['nodes'].append(dict(name=name, mesh=i))
    model['scenes'][0]['nodes'].append(i)
    vertices.clear()
    faces.clear()
    colors.clear()


def unit(v):
    return v / np.linalg.norm(v)


def tint(hex_color):
    rgb = np.array(list(bytes.fromhex(hex_color))) / 255
    return [*np.rint(((rgb + .055) / 1.055) ** 2.4 * 255), 255]


# Section centers in mm from the eye line, +Z forward. Transport the section
# frame along each spine so curled tips keep their wide and narrow axes.
def sweep(palette, path, n=9, axis=(1, 0, 0)):
    points = np.array([p[:3] for p in path], dtype=float)
    start = len(vertices)
    u = np.array(axis, dtype=float)
    for i, (p, row) in enumerate(zip(points, path)):
        tangent = unit(points[min(i + 1, len(path) - 1)] - points[max(i - 1, 0)])
        if abs(u @ tangent) > .98:
            u = np.eye(3)[np.argmin(abs(tangent))]
        v = unit(np.cross(tangent, u))
        u = np.cross(v, tangent)
        color = tint(palette if isinstance(palette, str) else palette[i])
        for j in range(n):
            a = math.tau * j / n
            vertices.append(p + row[3] * math.cos(a) * u + row[-1] * math.sin(a) * v)
            colors.append(color)
            if i:
                k, l = start + i*n + j, start + i*n + (j + 1) % n
                faces.extend([(k-n, l-n, k), (l-n, l, k)])
    end = len(vertices) - n
    for j in range(1, n - 1):
        faces.extend([(start, start+j+1, start+j), (end, end+j, end+j+1)])


def oval(color, x, y, z, w, h, d, n=12):
    sweep(color, [(x, y+h*math.sin(a), z, w*math.cos(a), d*math.cos(a))
                  for a in np.linspace(-1.47, 1.47, 8)], n)


def hoop(color, x, y, z, rx, ry, thickness, tilt=0):
    sweep(color, [(x+rx*math.cos(a), y+ry*math.sin(a), z+tilt*math.cos(a), thickness)
                  for a in np.linspace(0, math.tau, 25)], 6, (0, 0, 1))


def module(pack, file):
    g = json.loads(pack.read(file))
    data = pack.read(file.rsplit('/', 1)[0] + '/' + g['buffers'][0]['uri'])
    prim = g['meshes'][0]['primitives'][0]

    def read(index, dtype, width):
        a = g['accessors'][index]
        view = g['bufferViews'][a['bufferView']]
        offset = view.get('byteOffset', 0) + a.get('byteOffset', 0)
        return np.frombuffer(data, dtype, a['count'] * width, offset).reshape(-1, width)

    faces.extend(read(prim['indices'], '<u2', 1).reshape(-1, 3))
    return read(prim['attributes']['POSITION'], '<f4', 3) * 1000


with ZipFile(sys.argv[1]) as pack:
    file = next(n for n in pack.namelist() if 'Rigged to Head Bone' in n and n.endswith('/Hair_Long.gltf'))
    pos = module(pack, file) - [0, 1656, -4]
    pos[:, 0] *= 1.04
    pos[:, 1] += np.maximum(-pos[:, 1] - 70, 0) * .38
    vertices.extend(pos)
    colors.extend([[int(np.clip(208 + y * .35, 90, 255))] * 3 + [255] for y in pos[:, 1]])
    finish('Cut4')

with ZipFile(sys.argv[2]) as pack:
    file = next(n for n in pack.namelist() if '/Legacy/' not in n and n.endswith('/Modular Parts/Male_Ranger_Head_Hood.gltf'))
    pos = module(pack, file) - [0, 1676, 0]
    pos[:, 0] *= 1.06
    vertices.extend(pos)
    for x, y, z in pos:
        colors.append(tint(gold if z > 115 else '594b8e' if y > 33 else '26204d'))
    finish('DuskHood')

shade, mid, light = '949494', 'd6d6d6', 'ffffff'
for i in range(10):
    a = .43 + i * .217
    y, z = 26 + 76*math.sin(a), -8 + 88*math.cos(a)
    sweep([shade, mid, light, mid], [(0, y-24, z-12, 19, 12), (0, y+19, z, 25, 23),
          (0, y+55-i*2, z-19, 17, 11), (0, y+69-i*3, z-56, 1, 2)])
    for s in [-1, 1]:
        sweep([shade, mid, light], [(s*18, y-10, z-14, 12), (s*26, y+19, z-6, 12, 18),
              (s*(32+i), y+36-i, z-41, 1)])
finish('Cut5')

for i in range(-3, 4):
    x = i*18
    sweep([shade, mid, light, mid, shade], [(x, 30, 69-abs(i)*9, 5), (x, 62, 83-abs(i)*7, 13),
          (x, 97-i*i*3, 53, 15), (x*.78, 115-i*i*2, -14, 16), (x*.42, 115, -73, 12)])
sweep(shade, [(0, 81, -48, 35), (0, 133, -88, 31), (0, 105, -151, 26),
              (0, 47, -191, 17), (0, -57, -205, 11)])
for i in range(10):
    s = (-1)**i
    y, z, r = 142-i*9-i*i*1.4, -94-i*21+i*i, 32-i*1.75
    sweep([shade, light, mid], [(-s*r*.8, y-3, z+17, r*.63), (s*4, y, z, r, r*.93),
          (s*r*.75, y-19, z-16, r*.57)])
sweep(mid, [(0, -42, -202, 12), (0, -74, -208, 23), (0, -112, -185, 2)])
finish('Cut6')

oval(mid, 0, 82, -14, 109, 89, 112)
for i in range(54):
    a, t = i*2.4, (i+.5)/54
    r = math.sqrt(1-t*t)
    x, z = r*103*math.sin(a), r*109*math.cos(a)
    y = 55 + 105*t + min(z, 0)*.49
    oval([mid, light, 'bcbcbc'][i % 3], x, y, z-15, 27+i%6, 33, 32, 7)
finish('Cut7')

for s in [-1, 1]:
    for i in range(4):
        sweep([shade, mid, light, mid, light, shade], [(s*49, 60, -47, 23), (s*84, 94, -45-i*9, 22),
              (s*(115-i*4), 130-i*13, -52-i*14, 26, 29), (s*(146-i*8), 90-i*12, -68-i*21, 25, 32),
              (s*(133-i*9), 25-i*17, -84-i*28, 16, 21), (s*(167-i*16), 7-i*31, -142-i*23, 1)])
    for i in range(3):
        sweep([shade, mid, light, mid], [(s*i*18, 85, 26, 24), (s*(18+i*19), 83, 69-i*10, 23),
              (s*(44+i*16), 44, 80-i*11, 20, 17), (s*(39+i*20), 15-i*21, 89-i*21, 1)])
finish('Cut8')

for i in range(-3, 4):
    x = i*19
    sweep([shade, mid, light, mid, shade], [(x, 49, 70-abs(x)*.31, 17), (x-10, 95, 81-abs(x)*.32, 25),
          (x+10, 129-i*i*3, 37, 28, 37), (x+26, 131-i*i*4, -32, 23, 29), (x+43, 90-i*i*3, -123, 2)])
finish('Cut9')

for style in [2, 3, 4]:
    for s in [-1, 1]:
        sweep([mid, light, mid, shade, light], [(0, -59, 92, 6), (s*16, -60, 96, 10),
              (s*35, -66, 88, 8), (s*49, -64, 83, 5), (s*56, -49, 81, 1)] if style == 2 else
              [(0, -57, 93, 4), (s*13, -60, 96, 7), (s*29, -65, 87, 6), (s*37, -72, 78, 4), (s*41, -80, 69, 1)])
        if style == 4:
            sweep([shade, mid, light, mid, light], [(s*70, -29, 17, 7), (s*61, -75, 32, 17, 23),
                  (s*34, -109, 68, 30, 28), (s*22, -138, 72, 22), (s*35, -180, 86, 2)])
    if style >= 3:
        sweep([shade, mid, light, mid], [(0, -82, 86, 10, 5), (0, -101, 82, 26, 15),
              (0, -119, 68, 29, 23), (0, -147, 79, 3)])
    finish('Beard' + str(style))


for s in [-1, 1]:
    sweep(ink, [(0, 4, 105, 19, 6), (s*32, 1, 101, 30, 8), (s*67, 7, 79, 23, 6),
          (s*85, 13, 42, 12, 6), (s*81, 8, -11, 5)], 12, (0, 1, 0))
    for y, color, width in [(18, gold, 4), (1, ice, 2), (-6, '20a4cd', 2)]:
        sweep(color, [(0, y, 112, width), (s*32, y, 109, width), (s*66, y+6, 86, width), (s*83, y+10, 53, 1)])
finish('Gear5')

for s in [-1, 1]:
    oval('292342', s*36, -3, 102, 27, 26, 8)
    hoop(gold, s*36, -3, 103, 28, 28, 3.7)
    sweep(gold, [(s*63, 3, 102, 3), (s*82, 9, 50, 3), (s*83, 10, -12, 3)])
    sweep(ivory, [(s*18, 7, 108, 1), (s*26, 14, 110, 2.5), (s*37, 17, 109, 1)])
sweep(gold, [(-9, 0, 104, 3), (0, 4, 108, 3), (9, 0, 104, 3)])
finish('Gear6')

for i, color in enumerate(['491533', '982139', 'c22434', 'f74238']):
    path = []
    for a in np.linspace(0, math.tau, 29):
        a += math.pi
        r = 116-i*8+6*math.sin(3*a+i)
        front = max(0, math.cos(a))
        fold = 16*math.sin(a+.9*i) - (51-i*8)*front**4
        path.append((r*math.sin(a), -183+16*i+fold, r*math.cos(a)-24+front*35, 28, 15))
    sweep(color, path, 8, (0, 1, 0))
for i in range(2):
    sweep(['8a1838', 'e33746', 'ff804a'], [(-65, -161, -97, 25), (-100+i*14, -207, -172, 27, 10),
          (-164+i*64, -253-i*24, -198, 2)])
finish('Gear7')

for s in [-1, 1]:
    hoop(gold, s*87, -13, 7, 17, 28, 4, -s*9)
    for i in range(4):
        sweep([gold, ivory, gold], [(s*79, -8+i*6, 8, 11), (s*(102+i*6), 7+i*18, -19, 11, 22),
              (s*(110+i*12), 21+i*32, -86, 1)])
    oval(ice, s*88, -3, 19, 10, 12, 9)
finish('Gear8')

for s in [-1, 1]:
    sweep([ink, '832646', 'ec4840', 'ff803d', gold, ivory],
          [(s*54, 40, 49, 23), (s*79, 75, 57, 26), (s*110, 95, 50, 22),
           (s*128, 121, 39, 15), (s*133, 148, 56, 8), (s*123, 167, 80, 1)], 10)
    sweep(gold, [(s*62, 53, 52, 27), (s*69, 61, 55, 29), (s*74, 68, 56, 27)])
finish('Gear9')


def lock(path, n=7):
    # Midpoint subdivision keeps the strands round through tight bends.
    knots = np.array(path, dtype=float)
    extended = np.vstack([knots[0], knots, knots[-1]])
    rows = []
    for a, b, c, d in zip(extended, extended[1:], extended[2:], extended[3:]):
        rows.extend([b, (9*(b+c)-a-d)/16])
    rows.append(knots[-1])
    sweep(['626263'] + [mid, light] * (len(path)-2) + [mid, shade], rows, n)


# Side-swept locs, leaving the ears clear for the two monitor cups.
for i in range(12):
    row, strand = divmod(i, 6)
    x = strand*19-48
    drop = math.sin(i*2.31)*14
    lock([(x, 54, -66, 11), (x-16, 97+row*15, -42, 15), (x-29, 115+row*22+drop, 5, 15),
          (x+5, 114+row*19+drop, 57, 14), (x*.59+44, 72+row*24, 95-strand*4, 13),
          (46+strand*9, 34+strand*2+row*19+drop, 91-strand*7, 10),
          (52+strand*9, 9+strand*3+row*16+drop, 93-strand*7, 6)])
for i in range(-4, 5):
    lock([(i*14, 80, -49, 14), (i*19, 42, -92+i*i*2, 17),
          (i*17, -25, -108+i*i*2, 12), (i*15, -84+i*i*3+13*math.sin(i*4), -117+i*i, 6)])
finish('Cut10')

for s in [-1, 1]:
    for i in range(4):
        lock([(s*26, 68, -26, 15), (s*64, 113, -53+i*11, 17), (s*106, 157-i*5, -68+i*14, 17),
              (s*(139-i*6), 125, -86+i*14, 16), (s*104, 83, -75+i*10, 13), (s*62, 92, -53, 9)])
        lock([(s*(7+i*13), 90, 25, 20, 14), (s*(22+i*14), 74, 80-i*9, 20, 15),
              (s*(12+i*20), 41, 91-i*9, 14, 11), (s*(8+i*21), 20-i*3, 98-i*12, 1, 2)])
        lock([(s*54, 32, -52, 23, 15), (s*(71-i*11), -29, -83-i*13, 21, 24),
              (s*(93-i*14), -92, -109-i*12, 19, 14), (s*(71-i*12), -153-i*9, -151, 2, 1)])
    lock([(s*53, 64, 29, 12), (s*78, 22, 45, 13), (s*77, -47, 56, 11), (s*60, -103, 80, 1)])
finish('Cut11')

oval(mid, 0, 83, -45, 91, 79, 87)
for i in range(31):
    a = math.tau*i/31
    r = 76+11*(i % 3)
    x, y = math.cos(a), math.sin(a)
    lock([(x*49, 77+y*32, -24, 18), (x*76, 81+y*59, -54, 23),
          (x*r, 87+y*r*.78, -99, 21), (x*r-y*26, 74+y*r+x*26, -150, 17),
          (x*(r-22)-y*33, 69+y*(r-22)+x*33, -164, 7)], 6)
for i in range(20):
    a, r = i*2.4, 14*math.sqrt(i)
    x, y = math.cos(a)*r, math.sin(a)*r
    lock([(x, 72+y, -104, 18), (x+14, 81+y, -152, 26), (x, 80+y, -182, 20),
          (x-15, 69+y, -181, 8)], 6)
for i in range(-3, 4):
    lock([(i*18, 42, 65-abs(i)*10, 6), (i*22, 79-2*i*i, 68, 18),
          (i*21, 108, 33, 21), (i*14, 129, -13, 12)])
finish('Cut12')

for s in [-1, 1]:
    for i in range(5):
        lock([(s*i*11, 84, 12, 21, 18), (s*(8+i*12), 110-i*i*2, 56-i*8, 21, 18),
              (s*(46+i*9), 71, 73-i*16, 20, 17), (s*(74+i*4), 36, 23-i*19, 19, 15),
              (s*59, -12, -84, 16, 18), (s*16, -38, -103, 9, 13)])
    lock([(s*67, 64, 52, 13), (s*82, 4, 55, 11), (s*68, -64, 65, 8), (s*82, -107, 85, 1)])
for i in range(9):
    side, y, r = (-1)**i, -19-i*22, 36-i*1.7
    lock([(side*r, y+19, -97-i*9, r*.48), (side*r*.47, y, -132-i*8, r),
          (-side*r*.8, y-25, -130-i*9, r*.61)])
lock([(0, -188, -198, 15), (0, -226, -210, 28), (0, -268, -181, 2)])
finish('Cut13')

for s in [-1, 1]:
    sweep(ink, [(s*66, 0, 0, 40), (s*89, 0, 0, 48), (s*105, 0, 0, 45)], 18)
    for x, r, tone in [(105, 44, '573494'), (114, 38, ice), (117, 34, ink), (120, 25, '302452')]:
        sweep(tone, [(s*(x-5), 0, 0, r), (s*x, 0, 0, r), (s*(x+2), 0, 0, r-3)], 20)
    for i in range(-2, 3):
        h = [8, 16, 11, 18, 7][i+2]
        sweep('ff73cb' if i % 2 else ice, [(s*123, -h, i*7, 2), (s*123, h, i*7, 2)], 6)
    sweep('47346a', [(s*85, 17, -3, 13), (s*95, 48, -43, 11),
          (s*65, 57, -111, 10), (0, 45, -139, 9)])
    sweep(ice, [(s*103, 26, 13, 3), (s*100, 54, -43, 3), (s*66, 63, -117, 3), (0, 52, -142, 3)])
finish('Gear10')

for s in [-1, 1]:
    sweep(gold, [(s*54, 41, 19, 7), (s*101, 80, 17, 5), (s*151, 128, -62, 2)])
    for x, y, z, size in [(89, 49, 47, 33), (118, 84, 14, 22), (119, 26, 12, 16)]:
        for a in np.linspace(0, math.tau, 5, endpoint=False):
            dx, dy = s*math.sin(a)*size, math.cos(a)*size
            sweep(['b51855', 'ff6198', 'ffd9ce'], [(s*x, y, z, 3, 3),
                  (s*x+dx*.7, y+dy*.7, z+5, size*.43, 8), (s*x+dx, y+dy, z+12, 6, 3)], 7, (dy, -dx, 0))
        oval(gold, s*x, y, z+11, 9, 9, 9, 8)
    for i in range(2):
        x = s*(94+i*15)
        sweep(gold, [(x, 38, 36-i*16, 2), (x, -55+i*32, 41-i*16, 2)])
        sweep([gold, 'ff3666', ivory], [(x, -46+i*32, 41-i*16, 2), (x, -70+i*32, 41-i*16, 8),
              (x, -85+i*32, 41-i*16, 1)], 6)
finish('Gear11')

for s in [-1, 1]:
    oval(gold, s*87, -8, 12, 11, 12, 10)
    hoop(gold, s*97, -44, 12, 23, 34, 3, -s*13)
    sweep(gold, [(s*91, -9, 12, 3), (s*97, -37, 12, 2)])
    for i in range(7):
        a = i*math.pi/7 - 1.36
        x, y = math.sin(a), -math.cos(a)
        r = 48+17*(i % 2)
        sweep([gold, 'ff6729', ivory], [(s*(97+20*x), -44+30*y, 12-12*x, 3),
              (s*(97+x*r*.7), -44+y*r*.7, 13-17*x, 9), (s*(97+x*r), -44+y*r, 12-24*x, 1)], 6)
    oval('ff9224', s*97, -43, 12, 10, 14, 9)
finish('Gear12')

for s in [-1, 1]:
    sweep(gold, [(0, 30, 98, 9), (s*51, 39, 83, 10), (s*88, 59, 41, 9),
          (s*78, 71, -42, 7), (0, 74, -94, 6)])
    sweep('8e431f', [(s*81, 55, 24, 7), (s*69, 35, 12, 8), (s*63, 3, -9, 4)])
    for i in range(5):
        x, y, z = 13+i*19, 34+i*6, 99-i*i*3
        sweep(['ab5425', gold, ivory], [(s*x, y, z, 5, 4), (s*(x+10), y+37, z-5, 16, 7),
              (s*(x+15+i*6), y+101-i*7, z-24, 1, 1)], 6)
    hoop(gold, s*54, 67, 83, 15, 22, 3, -s*9)
sweep([gold, ivory, gold], [(0, 18, 108, 1, 1), (0, 55, 113, 23, 9), (0, 157, 83, 1, 1)], 6)
sweep(['341463', 'a551ea', 'eee5ff'], [(0, 27, 118, 1), (0, 54, 120, 13, 8), (0, 88, 109, 1)], 6)
finish('Gear13')


def beast(name, hide, mane, mask, iris):
    bird, stag, dragon = name == 'sun-falcon', name == 'crowned-stag', name == 'jade-dragon'
    sweep([mane, hide, hide, hide, mane, mane], [(0, -134, 11, 44, 56), (0, -96, 5, 86, 105),
          (0, -35, -5, 108, 127), (0, 34, -7, 110, 130), (0, 96, -20, 86, 96), (0, 128, -15, 31, 33)], 20)
    for s in [-1, 1]:
        for i in range(3 if stag else 5):
            sweep([hide, mane, mask], [(s*65, 79-34*i, 19, 38), (s*(99-i*3), 73-i*36, -34, 32, 49),
                  (s*((147 if dragon else 114)-i*4), 76-i*56, (-176 if bird else -129)+i*10, 2)])
        if not stag:
            for j in range(3):
                sweep([mask, mask, mane], [(s*27, -81+j*12, 94, 16, 22), (s*74, -78+j*18, 74, 22, 26),
                      (s*(111+j*13), -128+j*56 if not bird else -112+j*31, -32, 1)], 10, (0, 1, 0))
        sweep(ink, [(s*12, -9, 119, 5), (s*47, -2, 110, 25, 14), (s*79, 12, 76, 18),
              (s*103, 39, 13, 3)], 12, (0, 1, 0))
        sweep([ivory, iris, iris, iris], [(s*23, -9, 125, 2), (s*40, -5, 125, 10, 4),
              (s*58, 1, 117, 11, 5), (s*76, 12, 99, 1)], 10, (0, 1, 0))
        oval(ink, s*47, -2, 126, 4 if dragon else 7, 10, 3)
        oval(ivory, s*52, 3, 129, 2, 2, 2, 6)
        sweep([mane, mask, mask, gold], [(s*8, 1, 124, 4), (s*43, 16, 118, 12, 10),
              (s*76, 39, 79, 17), (s*120, 86, -20, 1)], 10, (0, 1, 0))
        if not bird:
            for k, tone in [(0, mane), (1, 'f39578' if not dragon else gold)]:
                if stag:
                    sweep(tone, [(s*61, 54, -25+18*k, 33-14*k, 25-10*k),
                          (s*120, 71, -21+18*k, 38-14*k, 24-10*k), (s*(184-15*k), 110, -40+18*k, 2)], 10, (0, 1, 0))
                else:
                    sweep(tone, [(s*60, 52, -25+20*k, 44-17*k, 32-18*k), (s*83, 97, -32+20*k, 42-17*k, 29-18*k),
                          (s*106, 202-25*k, -42+18*k, 2)])
        if stag:
            for j in range(3):
                oval(ivory, s*(69+j*10), -32-j*5, 89-j*10, 5-j, 5-j, 5, 6)
        if stag or dragon:
            end = (s*170, 246, -86, 2) if stag else (s*112, 199, -165, 2)
            sweep(['8d4e2d', gold, gold, ivory], [(s*40, 82, 13, 22), (s*66, 156, -8, 17),
                  (s*126, 185, -51, 12), end])
            sweep([gold, ivory, ivory], [(s*99, 171, -33, 12), (s*102, 204, -16, 9), (s*89, 237, 5, 1)])
            if stag:
                sweep([gold, ivory, ivory], [(s*65, 150, -8, 13), (s*39, 180, 17, 8), (s*30, 210, 29, 2)])
        if dragon:
            sweep([gold, ivory, gold, gold, ivory, gold], [(s*42, -62, 158, 7), (s*82, -54, 156, 6),
                  (s*119, -64, 129, 5), (s*147, -58, 99, 4), (s*162, -33, 59, 3), (s*153, -7, 24, 1)])
            sweep(ivory, [(s*48, -82, 154, 10), (s*48, -108, 160, 6), (s*42, -121, 168, 1)])
    if bird or dragon:
        for i in range(-2, 3):
            sweep([hide, mane, gold], [(i*25, 75, 60, 27), (i*32, 142-abs(i)*15, -6, 26, 40),
                  (i*45, 178-abs(i)*28, -152, 1)])
    elif stag:
        sweep([hide, hide, mask, mask], [(0, 4, 94, 28, 25), (0, -41, 121, 32, 27),
              (0, -96, 147, 40, 32), (0, -138, 152, 25, 16)], 14)
        oval(ink, 0, -95, 174, 26, 15, 13)
        sweep([gold, ivory, gold], [(0, 14, 121, 1), (0, 65, 112, 16, 7), (0, 120, 54, 2)], 6)
    else:
        for i in range(3):
            sweep(ice, [(0, 44+i*19, 116-i*9, 3), (0, 57+i*19, 111-i*9, 14-i*3, 5),
                  (0, 72+i*19, 103-i*10, 2)], 6)
    if bird:
        sweep(['e57125', gold, gold, ink], [(0, -24, 88, 45, 58), (0, -35, 143, 44, 42),
              (0, -63, 176, 29, 26), (0, -110, 179, 3)])
        sweep('bd4c1f', [(0, -91, 83, 35, 26), (0, -86, 131, 31, 18), (0, -84, 171, 4)])
    elif not stag:
        width = 65 if dragon else 54
        sweep([mask, mask, hide], [(0, -90, 71, width, 43), (0, -101, 124, width-7, 27), (0, -99, 167, width-18, 15)])
        sweep(ink, [(0, -83, 95, width, 17), (0, -83, 152, width-4, 14), (0, -89, 186, width-16, 4)])
        sweep([hide, mask, mask], [(0, -43, 84, width, 56), (0, -52, 145, width, 40),
              (0, -63, 185, width-14, 26)], 14)
        if dragon:
            for s in [-1, 1]:
                oval(hide, s*25, -46, 184, 19, 13, 12)
                oval(ink, s*25, -43, 194, 10, 6, 4)
                for j in range(3):
                    sweep([mane, hide, gold], [(s*(24+j*12), -113, 80, 15), (s*(30+j*15), -148, 60, 23),
                          (s*(42+j*21), -215+j*18, 23, 2)])
        else:
            sweep(ink, [(0, -73, 188, 10, 10), (0, -53, 191, 31, 16), (0, -40, 188, 26, 12)])
            for s in [-1, 1]:
                oval('44435b', s*17, -51, 204, 6, 4, 3, 6)
    for i in range(-2, 3):
        x = i*29
        sweep([mane, hide, gold if dragon or stag else mask],
              [(x*.7, 69, -72, 32), (x, -5, -115+abs(i)*11, 27, 22),
               (x*1.35, -140+abs(i)*27, -130+abs(i)*16, 2)])
    finish(name)

    # A separate neck piece follows the chest, leaving the head free to turn.
    for i in range(16):
        a = math.tau*i/16
        x, z = math.sin(a), math.cos(a)
        length = (59 if bird else 43) + 32*abs(z)**5 + 13*(i % 2)
        sweep([mane, hide, mask if not stag else gold],
              [(65*x, -102, 74*z-16, 30), (94*x, -139, 101*z-17, 33, 24),
               (x*(142 if bird else 125), -134-length, 164*z-21, 2)], 8, (z, 0, -x))
    finish(name + '-ruff')


beast('moon-wolf', '566690', '25315a', 'dceaff', ice)
beast('sun-falcon', 'cb522a', '902040', 'fff3c6', gold)
beast('crowned-stag', '985339', '4a2636', 'fff1c9', '85ffae')
beast('jade-dragon', '19ae94', '12465b', '9dffe4', 'ffbc22')

# Pip: a broad, soft face and six external gills with a coral-to-pearl fade.
sweep(['ed648f', 'ffbdbb', 'ffe2cb', 'ffb8c9', 'fd85ab', 'ffbebe'],
      [(0, -132, 10, 50, 64), (0, -94, 12, 112, 110), (0, -38, 7, 149, 132),
       (0, 23, 0, 144, 133), (0, 93, -9, 107, 106), (0, 128, -17, 48, 51)], 24)
for s in [-1, 1]:
    for i, angle in enumerate([1.09, .38, -.45]):
        x, y = math.cos(angle), math.sin(angle)
        start = np.array([s*90, 57-i*47, -12])
        along = np.array([s*x, y, -.62])
        across = np.array([s*y, -x, 0])
        sweep(['ac205e', 'ef3568', 'ffb5ae'], [(*start, 17), (*(start+along*77), 12), (*(start+along*146), 2)])
        for j in range(6):
            p = start+along*(25+17*j)
            for side in [-1, 1]:
                flare = side * across * (32-abs(j-2)*4)
                sweep(['dc195a', 'ff557c', 'ffd4a9'], [(*p, 7), (*(p+along*13+flare*.67), 12),
                      (*(p+along*37+flare), 1)], 7)
    oval('502154', s*74, -5, 110, 28, 32, 21)
    oval('132449', s*73, -6, 117, 25, 27, 19)
    oval('28ecde', s*71, -21, 128, 15, 9, 6)
    oval(ivory, s*64, 5, 132, 8, 9, 5)
    oval(ivory, s*81, -6, 134, 3, 4, 2, 7)
    oval('ff7999', s*91, -43, 106, 20, 10, 8)
    for j, z in enumerate([120, 110, 102]):
        oval(ivory, s*(48+j*17), 37+j%2*9, z, 5, 4, 6, 7)
    oval('b2496b', s*12, -34, 137, 3, 4, 2, 6)
    sweep('82154b', [(0, -63, 132, 3), (s*21, -61, 130, 4), (s*46, -48, 127, 2)])
for i in range(5):
    sweep(['ff6996', 'ec387b', ivory], [(0, 99-i*26, -56-i*9, 20, 30),
          (0, 149-i*32, -99-i*18, 18, 33), (0, 143-i*38, -152-i*16, 2, 1)])
finish('reef-sprite')

for i in range(14):
    a = math.tau*i/14
    x, z = math.sin(a), math.cos(a)
    sweep(['268fa3', '53e6d2', 'fff4bf'], [(x*56, -120, z*63-17, 20),
          (x*107, -156, z*126-22, 38, 18), (x*133, -196-16*(i%2), z*154-18, 12, 6)], 8, (z, 0, -x))
finish('reef-sprite-ruff')

# Onyx: broken obsidian planes, an enamel nose guard and ridged spiral horns.
basalt, ash, lava = '241c36', '544662', 'ff4b16'
sweep([basalt, ash, basalt, ash, basalt], [(0, -139, 34, 49, 74), (0, -90, 8, 94, 121),
      (0, 20, -3, 126, 147), (0, 102, -12, 100, 113), (0, 141, -26, 29, 50)], 12)
for s in [-1, 1]:
    horn = []
    bands = []
    for i, a in enumerate(np.linspace(0, 1.7*math.pi, 38)):
        radius = 104-i*1.43
        x = s*(64+95*math.sin(min(1, i/17)*math.pi/2))
        y, z = 26+radius*math.cos(a), 7-radius*math.sin(a)
        horn.append((x, y, z, max(2, 51-i*1.23+(3 if i%2 else -2))))
        bands.append(ivory if i > 34 else gold if i%8 < 2 or i > 29 else 'a34b27' if i%2 else '622d36')
    sweep(bands, horn, 12)
    for i in range(4):
        sweep([ash, basalt, lava if i == 2 else ash], [(s*59, 18-i*30, 72, 26),
              (s*86, -15-i*30, 62, 32, 23), (s*(121-i*14), -63-i*30, 34, 2)])
    sweep(ink, [(s*19, -11, 134, 6), (s*56, -6, 123, 22, 10), (s*94, 19, 94, 2)], 8, (0, 1, 0))
    sweep([gold, ivory, lava], [(s*23, -17, 140, 3), (s*52, -7, 132, 13, 7),
          (s*94, 18, 96, 1)], 8, (0, 1, 0))
    oval(lava, s*54, -5, 138, 7, 10, 3)
    oval(ink, s*54, -5, 140, 3, 7, 2)
    sweep([basalt, ash, basalt], [(s*5, 3, 140, 16), (s*49, 24, 127, 24),
          (s*108, 67, 54, 8)])
    sweep([lava, gold, ivory], [(s*8, 20, 153, 4), (s*45, 44, 137, 7), (s*73, 89, 75, 2)])
    sweep([ash, basalt, ash], [(s*39, -80, 68, 39), (s*27, -116, 120, 33),
          (s*11, -187, 122, 2)])
sweep([basalt, ash, basalt, ash], [(0, 42, 108, 29, 18), (0, -30, 140, 32, 27),
      (0, -84, 157, 54, 36), (0, -129, 146, 28, 22)], 10)
sweep([lava, gold, ivory], [(0, 11, 157, 1), (0, 62, 137, 18, 6), (0, 132, 58, 2)], 6)
oval(ink, 0, -87, 182, 37, 18, 15)
hoop(gold, 0, -113, 195, 19, 21, 5)
finish('basalt-ram')

for i in range(16):
    a = math.tau*i/16
    x, z = math.sin(a), math.cos(a)
    sweep([basalt, ash, lava if i%2 else gold, basalt], [(x*54, -102, z*70-20, 26),
          (x*91, -133, z*118-16, 33, 29), (x*111, -168, z*147-17, 24, 18),
          (x*139, -190-41*(i%2), z*159-16, 4)], 6, (z, 0, -x))
finish('basalt-ram-ruff')

model['buffers'] = [{'byteLength': len(binary)}]
header = json.dumps(model, separators=(',', ':')).encode()
header += b' ' * (-len(header) % 4)
with out.open('wb') as f:
    f.write(struct.pack('<4sIII4s', b'glTF', 2, 28 + len(header) + len(binary), len(header), b'JSON'))
    f.write(header)
    f.write(struct.pack('<I4s', len(binary), b'BIN'))
    f.write(binary)
