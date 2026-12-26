"""Replace the floating 'BRUNO SIMON' title letters in areas.glb with a new name.

Reads the glb, builds extruded flat-shaded letter meshes from a TTF font, and
writes them into the existing letter nodes (keeps the node names, rotation,
mass and cuboid collider children, so the game code keeps working).
"""
import json, struct, sys
import numpy as np
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from scipy.spatial import Delaunay

NAME = sys.argv[1] if len(sys.argv) > 1 else 'YOUNG GYUN'
SRC = sys.argv[2] if len(sys.argv) > 2 else 'static/areas/areas.glb'
DST = sys.argv[3] if len(sys.argv) > 3 else SRC
FONT = '/usr/share/fonts/truetype/google-fonts/ofl/archivoblack/ArchivoBlack-Regular.ttf'
CAP_HEIGHT = 1.447      # same height as the original letters
DEPTH = 0.46
CURVE_STEPS = 5         # low poly curves, like the original
MAX_EDGE = 0.045        # boundary subdivision (in em units) so Delaunay follows the outline

# ---------------- glb io ----------------
raw = open(SRC, 'rb').read()
jlen = struct.unpack('<I', raw[12:16])[0]
gltf = json.loads(raw[20:20 + jlen])
bin_hdr = 20 + jlen
blen = struct.unpack('<I', raw[bin_hdr:bin_hdr + 4])[0]
binary = bytearray(raw[bin_hdr + 8:bin_hdr + 8 + blen])

nodes = gltf['nodes']
letter_ids = sorted([i for i, n in enumerate(nodes) if n.get('name', '').startswith('refLettersPhysicalDynamic')],
                    key=lambda i: nodes[i]['name'])
# Reading order: .019 is the first letter (B), .010 the last (N)
letter_ids = list(reversed(letter_ids))
pos = np.array([nodes[i]['translation'] for i in letter_ids])
start, end = pos[0], pos[-1]
direction = (end - start); direction[1] = 0; direction /= np.linalg.norm(direction)
middle = (start + end) / 2
uv_value = None

def accessor_array(index):
    a = gltf['accessors'][index]; bv = gltf['bufferViews'][a['bufferView']]
    dtype = {5126: np.float32, 5123: np.uint16, 5125: np.uint32}[a['componentType']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3}[a['type']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    return np.frombuffer(bytes(binary[off:off + a['count'] * n * np.dtype(dtype).itemsize]), dtype=dtype).reshape(-1, n)

first_mesh = gltf['meshes'][nodes[letter_ids[0]]['mesh']]
uv_value = accessor_array(first_mesh['primitives'][0]['attributes']['TEXCOORD_0'])[0].copy()
material_index = first_mesh['primitives'][0]['material']

def add_view(data, target):
    global binary
    while len(binary) % 4: binary.append(0)
    off = len(binary); binary += data
    gltf['bufferViews'].append({'buffer': 0, 'byteOffset': off, 'byteLength': len(data), 'target': target})
    return len(gltf['bufferViews']) - 1

def add_accessor(arr, kind, target):
    arr = np.ascontiguousarray(arr)
    view = add_view(arr.tobytes(), target)
    comp = 5126 if arr.dtype == np.float32 else 5125
    acc = {'bufferView': view, 'componentType': comp, 'count': int(arr.shape[0]), 'type': kind}
    if kind == 'VEC3' and comp == 5126:
        acc['min'] = arr.min(0).tolist(); acc['max'] = arr.max(0).tolist()
    gltf['accessors'].append(acc)
    return len(gltf['accessors']) - 1

# ---------------- glyph geometry ----------------
font = TTFont(FONT)
glyphset = font.getGlyphSet(); cmap = font.getBestCmap()
cap = font['OS/2'].sCapHeight or 700
scale = CAP_HEIGHT / cap

def quad(p0, p1, p2, steps):
    t = np.linspace(0, 1, steps + 1)[1:, None]
    return (1 - t) ** 2 * p0 + 2 * (1 - t) * t * p1 + t ** 2 * p2

def contours_for(ch):
    pen = DecomposingRecordingPen(glyphset)
    glyphset[cmap[ord(ch)]].draw(pen)
    contours, cur = [], []
    for op, args in pen.value:
        if op == 'moveTo':
            cur = [np.array(args[0], float)]
        elif op == 'lineTo':
            cur.append(np.array(args[0], float))
        elif op == 'qCurveTo':
            pts = [np.array(p, float) for p in args if p is not None]
            on = pts[-1]
            # implied on-curve points between consecutive off-curve points
            offs = pts[:-1]
            p0 = cur[-1]
            for k, c in enumerate(offs):
                nxt = (c + offs[k + 1]) / 2 if k + 1 < len(offs) else on
                cur += list(quad(p0, c, nxt, CURVE_STEPS)); p0 = nxt
        elif op == 'curveTo':
            p0 = cur[-1]; c1, c2, p3 = [np.array(p, float) for p in args]
            t = np.linspace(0, 1, CURVE_STEPS + 1)[1:, None]
            cur += list((1 - t) ** 3 * p0 + 3 * (1 - t) ** 2 * t * c1 + 3 * (1 - t) * t ** 2 * c2 + t ** 3 * p3)
        elif op in ('closePath', 'endPath'):
            if len(cur) > 2:
                if np.allclose(cur[0], cur[-1]): cur = cur[:-1]
                contours.append(np.array(cur))
            cur = []
    return contours

def subdivide(c, max_len):
    out = []
    for i in range(len(c)):
        a, b = c[i], c[(i + 1) % len(c)]
        n = max(1, int(np.ceil(np.linalg.norm(b - a) / max_len)))
        for k in range(n): out.append(a + (b - a) * k / n)
    return np.array(out)

def inside(points, contours):
    """Even-odd rule point-in-glyph test."""
    res = np.zeros(len(points), bool)
    x, y = points[:, 0], points[:, 1]
    for c in contours:
        a = c; b = np.roll(c, -1, axis=0)
        for (x1, y1), (x2, y2) in zip(a, b):
            cond = ((y1 > y) != (y2 > y)) & (x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1)
            res ^= cond
    return res

X_SCALE = 1.0
def letter_mesh(ch):
    contours = [c * scale * np.array([X_SCALE, 1.0]) for c in contours_for(ch)]
    allp = np.vstack(contours)
    lo, hi = allp.min(0), allp.max(0); centre = (lo + hi) / 2
    contours = [c - centre for c in contours]
    dense = [subdivide(c, MAX_EDGE * CAP_HEIGHT) for c in contours]
    pts = np.vstack(dense)
    tri = Delaunay(pts)
    cent = pts[tri.simplices].mean(1)
    faces = tri.simplices[inside(cent, contours)]
    P, Nn, I = [], [], []
    hz = DEPTH / 2
    def add_tri(a, b, c, n):
        base = len(P); P.extend([a, b, c]); Nn.extend([n, n, n]); I.extend([base, base + 1, base + 2])
    for f in faces:
        a, b, c = pts[f]
        # orient counter-clockwise for the front
        if (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]) < 0: b, c = c, b
        add_tri([*a, hz], [*b, hz], [*c, hz], [0, 0, 1])
        add_tri([*a, -hz], [*c, -hz], [*b, -hz], [0, 0, -1])
    for c in contours:
        area = 0.5 * np.sum(c[:, 0] * np.roll(c[:, 1], -1) - np.roll(c[:, 0], -1) * c[:, 1])
        for i in range(len(c)):
            a, b = c[i], c[(i + 1) % len(c)]
            if area < 0: a, b = b, a      # make every wall face outward from the solid
            e = b - a; L = np.linalg.norm(e)
            if L < 1e-9: continue
            n = [e[1] / L, -e[0] / L, 0]
            # wall normal must point away from the filled area
            probe = (a + b) / 2 + np.array(n[:2]) * 1e-3
            if inside(probe[None], contours)[0]:
                n = [-n[0], -n[1], 0]; a, b = b, a
            p1, p2, p3, p4 = [*a, hz], [*b, hz], [*b, -hz], [*a, -hz]
            add_tri(p1, p4, p3, n); add_tri(p1, p3, p2, n)
    width = hi[0] - lo[0]; height = hi[1] - lo[1]
    adv = font['hmtx'][cmap[ord(ch)]][0] * scale
    return np.array(P, np.float32), np.array(Nn, np.float32), np.array(I, np.uint32), width, height, adv

# ---------------- layout ----------------
glyphs = [c for c in NAME.upper()]
letters = [(c, letter_mesh(c)) for c in glyphs if c != ' ']
if len(letters) > len(letter_ids):
    sys.exit(f'{len(letters)} letters, but only {len(letter_ids)} letter slots in the scene')

space = font['hmtx'][cmap[ord(' ')]][0] * scale * 1.6
gap = 0.18
# fit the name inside the original title length (first to last letter + one letter width)
target = float(np.linalg.norm(end - start)) + 1.3
natural = sum(m[3] for _, m in letters) + gap * (len(letters) - 1) + space * NAME.strip().count(' ')
if natural > target:
    X_SCALE = (target - gap * (len(letters) - 1) - space * NAME.strip().count(' ')) / sum(m[3] for _, m in letters)
    letters = [(c, letter_mesh(c)) for c in glyphs if c != ' ']
    print('x scale', round(X_SCALE, 3))
centres, cursor = [], 0.0
li = 0
for c in glyphs:
    if c == ' ':
        cursor += space; continue
    w = letters[li][1][3]
    centres.append(cursor + w / 2); cursor += w + gap; li += 1
total = cursor - gap
centres = [x - total / 2 for x in centres]

parent_of = {c: i for i, n in enumerate(nodes) for c in n.get('children', [])}
for slot, node_id in enumerate(letter_ids):
    node = nodes[node_id]
    if slot >= len(letters):
        # unused slot: take it out of the scene
        p = parent_of[node_id]; nodes[p]['children'].remove(node_id)
        continue
    ch, (P, Nn, I, w, h, adv) = letters[slot]
    uv = np.tile(uv_value, (len(P), 1)).astype(np.float32)
    mesh = {'name': f'letter_{ch}', 'primitives': [{
        'attributes': {
            'POSITION': add_accessor(P, 'VEC3', 34962),
            'NORMAL': add_accessor(Nn, 'VEC3', 34962),
            'TEXCOORD_0': add_accessor(uv, 'VEC2', 34962),
        },
        'indices': add_accessor(I.reshape(-1, 1), 'SCALAR', 34963),
        'material': material_index}]}
    gltf['meshes'].append(mesh)
    node['mesh'] = len(gltf['meshes']) - 1
    x = middle + direction * centres[slot]
    node['translation'] = [float(x[0]), float(start[1]), float(x[2])]
    for c in node.get('children', []):
        if nodes[c].get('name', '').startswith('cuboid'):
            nodes[c]['scale'] = [float(w), float(h), DEPTH]
            nodes[c].pop('translation', None)
    print(f'{node["name"]} -> {ch}  verts={len(P)} width={w:.2f}')

# ---------------- write ----------------
while len(binary) % 4: binary.append(0)
gltf['buffers'][0]['byteLength'] = len(binary)
js = json.dumps(gltf, separators=(',', ':')).encode()
while len(js) % 4: js += b' '
out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(binary))
out += struct.pack('<II', len(js), 0x4E4F534A) + js
out += struct.pack('<II', len(binary), 0x004E4942) + bytes(binary)
open(DST, 'wb').write(out)
print('written', DST, len(out))
