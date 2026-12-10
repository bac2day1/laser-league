"""Shared helpers for the Opus council-hero pipeline (atlas region labelling of KayKit source meshes)."""
import bpy, numpy as np, os, json
from collections import deque

KK = r"V:\repo\kaykit-library\data\collection"
ROSTER = {r['id']: r['src'] for r in json.load(open(r"V:\repo\laser-league\tools\kaykit\roster.src.json"))}
RES = 256

_label_cache = {}

def image_of(obj):
    for m in obj.data.materials:
        if m and m.use_nodes:
            for n in m.node_tree.nodes:
                if n.type == 'TEX_IMAGE' and n.image: return n.image
    return None

def label_image(img):
    """Connected-component labelling of the gradient swatch atlas (downsampled), returns (labels, pixels, region mean colours)."""
    if img.name in _label_cache: return _label_cache[img.name]
    w, h = img.size
    px = np.array(img.pixels[:], dtype=np.float32).reshape(h, w, 4)[:, :, :3]
    sy, sx = h // RES, w // RES
    p = px[::sy, ::sx][:RES, :RES]
    lab = -np.ones((RES, RES), dtype=np.int32)
    n = 0
    for y in range(RES):
        for x in range(RES):
            if lab[y, x] >= 0: continue
            lab[y, x] = n; q = deque([(y, x)])
            while q:
                cy, cx = q.popleft()
                for ny, nx in ((cy+1, cx), (cy-1, cx), (cy, cx+1), (cy, cx-1)):
                    if 0 <= ny < RES and 0 <= nx < RES and lab[ny, nx] < 0 and np.abs(p[ny, nx] - p[cy, cx]).max() < 0.05:
                        lab[ny, nx] = n; q.append((ny, nx))
            n += 1
    means = np.zeros((n, 3)); cnt = np.zeros(n)
    np.add.at(means, lab.ravel(), p.reshape(-1, 3)); np.add.at(cnt, lab.ravel(), 1)
    means /= np.maximum(cnt, 1)[:, None]
    _label_cache[img.name] = (lab, p, means)
    return _label_cache[img.name]

def uv_px(uv):
    x = min(RES-1, max(0, int((uv[0] % 1.0) * RES))); y = min(RES-1, max(0, int((uv[1] % 1.0) * RES)))
    return y, x

def face_regions(obj):
    """Per face: region id; per loop: sampled colour. Uses image row order (Blender pixels are bottom-up, UV v bottom-up)."""
    img = image_of(obj)
    lab, p, means = label_image(img)
    me = obj.data; uvl = me.uv_layers.active.data
    freg = []; lcol = {}
    for f in me.polygons:
        cu = sum((uvl[li].uv for li in f.loop_indices), uvl[f.loop_indices[0]].uv * 0) / len(f.loop_indices)
        freg.append(int(lab[uv_px(cu)]))
        for li in f.loop_indices:
            lcol[li] = p[uv_px(uvl[li].uv)]
    return freg, lcol, means

def hexc(c):
    c = np.clip(c, 0, 1); return '#%02x%02x%02x' % tuple(int(v*255) for v in c)
