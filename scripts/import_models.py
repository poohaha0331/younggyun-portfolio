"""Turn the user's Blender exports (uploads: 01-animal-friends, 02-cyclist, 03-park-characters) into game models.

- keeps only the characters (no plinth / road / grass), bakes every part into a few meshes per moving piece,
  merged by material (few draw calls), scaled to the park and turned to face +x (the game's convention)
- colours (material colour x vertex colour) are baked, then grouped into at most ~20 plain colours per piece

Usage: python3 import_models.py <dir with 01-animal-friends.glb 02-cyclist.glb 03-park-characters.glb> <repo>
   e.g. python3 scripts/import_models.py scripts/models-src .
"""
import json, math, struct, sys, os
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))


# ------------------------------------------------------------------ reading
def load(path):
    b = open(path, 'rb').read()
    jl = struct.unpack('<I', b[12:16])[0]
    j = json.loads(b[20:20 + jl])
    o = 20 + jl; bl = struct.unpack('<I', b[o:o + 4])[0]
    return j, b[o + 8:o + 8 + bl]


def accessor(j, binbuf, i):
    a = j['accessors'][i]; bv = j['bufferViews'][a['bufferView']]
    n = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']]
    dt = {5126: np.float32, 5123: np.uint16, 5125: np.uint32, 5121: np.uint8}[a['componentType']]
    off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = bv.get('byteStride')
    if stride and stride != n * np.dtype(dt).itemsize:
        raw = np.frombuffer(binbuf, np.uint8, stride * a['count'], off).reshape(a['count'], stride)
        return raw[:, :n * np.dtype(dt).itemsize].copy().view(dt).reshape(a['count'], n)
    return np.frombuffer(binbuf, dt, a['count'] * n, off).reshape(a['count'], n).copy()


def node_matrix(n):
    if 'matrix' in n:
        return np.array(n['matrix'], float).reshape(4, 4).T
    t = n.get('translation', [0, 0, 0]); x, y, z, w = n.get('rotation', [0, 0, 0, 1]); s = n.get('scale', [1, 1, 1])
    R = np.array([[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
                  [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
                  [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]])
    M = np.eye(4); M[:3, :3] = R * np.array(s); M[:3, 3] = t
    return M


class Source:
    def __init__(self, path):
        self.j, self.bin = load(path)
        self.nodes = self.j['nodes']
        self.by_name = {n.get('name'): i for i, n in enumerate(self.nodes)}

    def image(self, index, atlas=False):
        """Texture image as linear RGB floats (fabric textures are blurred a little: we only want the average colour)."""
        if not hasattr(self, '_images'): self._images = {}
        if index not in self._images and atlas:
            from PIL import Image
            import io
            im = self.j['images'][index]; bv = self.j['bufferViews'][im['bufferView']]
            pic = Image.open(io.BytesIO(self.bin[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']])).convert('RGB')
            a = np.asarray(pic).astype(np.float64) / 255.0
            self._images[index] = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        if index not in self._images:
            from PIL import Image, ImageFilter
            import io
            im = self.j['images'][index]; bv = self.j['bufferViews'][im['bufferView']]
            data = self.bin[bv.get('byteOffset', 0):bv.get('byteOffset', 0) + bv['byteLength']]
            pic = Image.open(io.BytesIO(data)).convert('RGB')
            if pic.width > 32 or pic.height > 32:                  # small images are palettes: never blur those
                pic = pic.resize((min(pic.width, 128), min(pic.height, 128))).filter(ImageFilter.GaussianBlur(2))
            a = np.asarray(pic).astype(np.float64) / 255.0
            self._images[index] = np.where(a <= 0.04045, a / 12.92, ((a + 0.055) / 1.055) ** 2.4)
        return self._images[index]

    def parts(self, root, M=None):
        """All (node index, name, world matrix relative to the root's parent) mesh parts under root."""
        out = []
        def walk(i, P):
            n = self.nodes[i]; W = P @ node_matrix(n)
            if 'mesh' in n: out.append((i, n.get('name', ''), W))
            for c in n.get('children', []): walk(c, W)
        walk(root, np.eye(4) if M is None else M)
        return out

    def primitives(self, node_index, W):
        """(material name, colour, positions, normals, indices) of a mesh node, transformed by W."""
        mesh = self.j['meshes'][self.nodes[node_index]['mesh']]
        res = []
        for p in mesh['primitives']:
            P = accessor(self.j, self.bin, p['attributes']['POSITION']).astype(np.float64)
            N = accessor(self.j, self.bin, p['attributes']['NORMAL']).astype(np.float64) if 'NORMAL' in p['attributes'] else np.zeros_like(P)
            I = accessor(self.j, self.bin, p['indices']).ravel().astype(np.uint32) if 'indices' in p else np.arange(len(P), dtype=np.uint32)
            P = (W[:3, :3] @ P.T).T + W[:3, 3]
            Nm = np.linalg.inv(W[:3, :3]).T
            N = (Nm @ N.T).T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            if np.linalg.det(W[:3, :3]) < 0:
                I = I.reshape(-1, 3)[:, ::-1].ravel()
            mat = self.j['materials'][p['material']] if 'material' in p else {'name': 'default'}
            col = np.array(mat.get('pbrMetallicRoughness', {}).get('baseColorFactor', [0.8, 0.8, 0.8, 1])[:3], float)
            C = np.tile(col, (len(P), 1))
            tex = mat.get('pbrMetallicRoughness', {}).get('baseColorTexture')
            atlas = False
            if tex is None and mat.get('emissiveTexture') is not None:         # baked colour atlas stored as emissive
                tex = mat['emissiveTexture']; atlas = True
                C = np.tile(np.array(mat.get('emissiveFactor', [1, 1, 1]), float), (len(P), 1))
            if tex is not None:                                                 # fabric textures: sample the colour at each vertex
                tc = accessor(self.j, self.bin, p['attributes'][f"TEXCOORD_{tex.get('texCoord', 0)}"]).astype(np.float64)
                img = self.image(self.j['textures'][tex['index']]['source'], atlas)
                h, w = img.shape[:2]
                u = np.mod(tc[:, 0], 1.0); v = np.mod(tc[:, 1], 1.0)
                C = C * img[np.clip((v * h).astype(int), 0, h - 1), np.clip((u * w).astype(int), 0, w - 1)]
            if 'COLOR_0' in p['attributes']:                                    # linear vertex colours (fur patterns)
                a = self.j['accessors'][p['attributes']['COLOR_0']]
                vc = accessor(self.j, self.bin, p['attributes']['COLOR_0']).astype(np.float64)
                if a['componentType'] == 5123: vc /= 65535.0
                elif a['componentType'] == 5121: vc /= 255.0
                C = C * vc[:, :3]
            res.append((mat['name'], C, P, N, I))
        return res


# ------------------------------------------------------------------ baking
def rot_y(a):
    M = np.eye(4); c, s = math.cos(a), math.sin(a)
    M[:3, :3] = [[c, 0, s], [0, 1, 0], [-s, 0, c]]
    return M


def translate(v):
    M = np.eye(4); M[:3, 3] = v; return M


def scale(s):
    M = np.eye(4); M[:3, :3] *= s; return M


def simplify(P, N, C, I, cell, by_colour=False, colour_steps=7):
    """Vertex clustering: merge vertices closer than `cell`, drop collapsed triangles (keeps small parts intact)."""
    ext = P.max(0) - P.min(0)
    if not by_colour:
        cell = min(cell, max(ext.max(), 1e-6) / 2.5)
    if cell <= 0 or len(P) < 60:
        return P, N, C, I
    key = np.floor((P - P.min(0)) / cell).astype(np.int64)
    # keep opposite-facing sheets apart (thin shells)
    key = np.hstack([key, (N > 0.0).astype(np.int64)])
    if by_colour:                                                # never merge different colours (eyes, stripes...)
        srgb = np.where(C <= 0.0031308, C * 12.92, 1.055 * np.power(np.clip(C, 0, 1), 1 / 2.4) - 0.055)
        key = np.hstack([key, np.round(srgb * colour_steps).astype(np.int64)])
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    n = inv.max() + 1
    cnt = np.bincount(inv, minlength=n).astype(np.float64)
    Pc = np.stack([np.bincount(inv, P[:, k], n) for k in range(3)], 1) / cnt[:, None]
    Nc = np.stack([np.bincount(inv, N[:, k], n) for k in range(3)], 1)
    Nc /= np.maximum(np.linalg.norm(Nc, axis=1, keepdims=True), 1e-9)
    Cc = np.stack([np.bincount(inv, C[:, k], n) for k in range(3)], 1) / cnt[:, None]
    T = inv[I.reshape(-1, 3)]
    ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 0] != T[:, 2])
    T = T[ok]
    used = np.unique(T); remap = np.full(n, -1, np.int64); remap[used] = np.arange(len(used))
    return Pc[used], Nc[used], Cc[used], remap[T].ravel().astype(np.uint32)


class Group:
    """Parts baked into one vertex-coloured piece: geometry is expressed relative to `pivot` (in the baked frame)."""
    def __init__(self, name, cell=0.0):
        self.name = name; self.P, self.N, self.C, self.I = [], [], [], []; self.count = 0
        self.pivot = np.zeros(3); self.cell = cell

    def add(self, prims, B):
        for mname, C, P, N, I in prims:
            P = (B[:3, :3] @ P.T).T + B[:3, 3]
            Nm = np.linalg.inv(B[:3, :3]).T; N = (Nm @ N.T).T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            if np.linalg.det(B[:3, :3]) < 0: I = I.reshape(-1, 3)[:, ::-1].ravel()
            if self.cell > 0:
                P, N, C, I = simplify(P, N, C, I, self.cell)
                if len(I) == 0: continue
            self.P.append(P); self.N.append(N); self.C.append(C); self.I.append(I + self.count); self.count += len(P)

    def bounds(self):
        allp = np.vstack(self.P)
        return allp.min(0), allp.max(0)

    def points(self):
        return np.vstack(self.P)


# ------------------------------------------------------------------ writing
class Writer:
    def __init__(self):
        self.j = {'asset': {'version': '2.0', 'generator': 'young-gyun import_models.py'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'materials': [], 'accessors': [], 'bufferViews': [], 'buffers': [{'byteLength': 0}]}
        self.bin = bytearray(); self.mats = {}; self.pending = []

    def material(self, name, col=(1, 1, 1, 1)):
        if name not in self.mats:
            self.j['materials'].append({'name': name, 'pbrMetallicRoughness': {'baseColorFactor': [float(c) for c in col], 'metallicFactor': 0.0, 'roughnessFactor': 1.0}})
            self.mats[name] = len(self.j['materials']) - 1
        return self.mats[name]

    def acc(self, arr, kind, target, normalized=False):
        arr = np.ascontiguousarray(arr)
        view = {'buffer': 0, 'byteOffset': 0, 'byteLength': arr.nbytes, 'target': target}
        if arr.dtype == np.uint8 and kind == 'VEC3':                       # vertex attributes must be 4-byte aligned per element
            arr = np.ascontiguousarray(np.hstack([arr, np.zeros((len(arr), 1), np.uint8)]))
            view['byteStride'] = 4; view['byteLength'] = arr.nbytes
        while len(self.bin) % 4: self.bin.append(0)
        view['byteOffset'] = len(self.bin); self.bin += arr.tobytes()
        self.j['bufferViews'].append(view)
        ct = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123, np.dtype(np.uint8): 5121}[arr.dtype]
        a = {'bufferView': len(self.j['bufferViews']) - 1, 'componentType': ct, 'count': int(arr.shape[0]), 'type': kind}
        if normalized: a['normalized'] = True
        if kind == 'VEC3': a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        self.j['accessors'].append(a); return len(self.j['accessors']) - 1

    def group_mesh(self, g, prefix=None):
        """Reserve a mesh; it is written in save() once the shared colour palette of the file is known."""
        self.j['meshes'].append({'name': g.name, 'primitives': []})
        self.pending.append((len(self.j['meshes']) - 1, g))
        return len(self.j['meshes']) - 1

    def finish_palette(self, tag, max_colors=120, cols=16):
        """Like the game's own models: one small colour-palette texture, triangles point at their colour cell.
        Triangle colours of every piece in the file are clustered into <= max_colors colours."""
        if not self.pending: return
        from PIL import Image
        import io
        data = []
        for _, g in self.pending:
            P = np.vstack(g.P) - g.pivot; N = np.vstack(g.N); C = np.clip(np.vstack(g.C), 0, 1); I = np.concatenate(g.I)
            if g.cell > 0:                                       # second pass over the whole piece (many tiny parts)
                P, N, C, I = simplify(P, N, C, I, g.cell * 0.75, by_colour=True)
            I = I.reshape(-1, 3)
            tc = C[I].mean(1)
            srgb = np.where(tc <= 0.0031308, tc * 12.92, 1.055 * np.power(tc, 1 / 2.4) - 0.055)
            data.append((P, N, I, srgb))
        allc = np.vstack([d[3] for d in data])
        uniq, inv = np.unique(np.round(allc * 64), axis=0, return_inverse=True); inv = inv.ravel()
        weights = np.bincount(inv, minlength=len(uniq)).astype(float)
        k = min(max_colors, len(uniq))
        # farthest-point seeding (keeps small but distinct colours such as eyes, cheeks, noses), then k-means
        order = np.argsort(-weights); cent = [uniq[order[0]].astype(float)]
        dmin = ((uniq - cent[0]) ** 2).sum(1)
        while len(cent) < k:
            i = int(np.argmax(dmin * np.log1p(weights)))
            cent.append(uniq[i].astype(float)); dmin = np.minimum(dmin, ((uniq - cent[-1]) ** 2).sum(1))
        cent = np.array(cent)
        for _ in range(10):
            lab = ((uniq[:, None, :] - cent[None]) ** 2).sum(2).argmin(1)
            for c in range(k):
                m = lab == c
                if m.any(): cent[c] = (uniq[m] * weights[m, None]).sum(0) / weights[m].sum()
        lab = ((uniq[:, None, :] - cent[None]) ** 2).sum(2).argmin(1)
        rows = (k + cols - 1) // cols
        img = Image.new('RGB', (cols, rows), (255, 0, 255))
        for c in range(k):
            img.putpixel((c % cols, c // cols), tuple(int(round(v)) for v in np.clip(cent[c] / 64 * 255, 0, 255)))
        buf = io.BytesIO(); img.save(buf, 'PNG'); png = buf.getvalue()
        while len(self.bin) % 4: self.bin.append(0)
        self.j['bufferViews'].append({'buffer': 0, 'byteOffset': len(self.bin), 'byteLength': len(png)}); self.bin += png
        self.j['images'] = [{'bufferView': len(self.j['bufferViews']) - 1, 'mimeType': 'image/png', 'name': f'{tag} palette'}]
        self.j['samplers'] = [{'magFilter': 9728, 'minFilter': 9728, 'wrapS': 33071, 'wrapT': 33071}]
        self.j['textures'] = [{'sampler': 0, 'source': 0}]
        self.j['materials'].append({'name': f'{tag} palette', 'pbrMetallicRoughness': {'baseColorTexture': {'index': 0}, 'metallicFactor': 0.0, 'roughnessFactor': 1.0}})
        mat = len(self.j['materials']) - 1
        cell_uv = np.array([[(c % cols + 0.5) / cols, (c // cols + 0.5) / rows] for c in range(k)], np.float32)
        offset = 0
        for (mi, g), (P, N, I, srgb) in zip(self.pending, data):
            tl = lab[inv[offset:offset + len(I)]]; offset += len(I)
            # duplicate a vertex for every colour that uses it
            key = I.ravel().astype(np.int64) * k + np.repeat(tl, 3)
            ukey, kinv = np.unique(key, return_inverse=True)
            vi = ukey // k; vc = ukey % k
            Ii = kinv.ravel().astype(np.uint16 if len(ukey) < 65535 else np.uint32)
            self.j['meshes'][mi]['primitives'] = [{'attributes': {
                'POSITION': self.acc(P[vi].astype(np.float32), 'VEC3', 34962), 'NORMAL': self.acc(N[vi].astype(np.float32), 'VEC3', 34962),
                'TEXCOORD_0': self.acc(cell_uv[vc], 'VEC2', 34962)}, 'indices': self.acc(Ii, 'SCALAR', 34963), 'material': mat}]
        self.pending = []
        print(f'{tag}: {k} palette colours')

    def raw_mesh(self, name, prims):
        """prims: list of dicts with numpy arrays: P, N, I, optional U, material name."""
        out = []
        for p in prims:
            attrs = {'POSITION': self.acc(p['P'].astype(np.float32), 'VEC3', 34962), 'NORMAL': self.acc(p['N'].astype(np.float32), 'VEC3', 34962)}
            if 'U' in p: attrs['TEXCOORD_0'] = self.acc(p['U'].astype(np.float32), 'VEC2', 34962)
            out.append({'attributes': attrs, 'indices': self.acc(p['I'].reshape(-1, 1).astype(np.uint32), 'SCALAR', 34963), 'material': self.material(p['material'])})
        self.j['meshes'].append({'name': name, 'primitives': out})
        return len(self.j['meshes']) - 1

    def node(self, name, mesh=None, t=None, children=None, root=False):
        n = {'name': name}
        if mesh is not None: n['mesh'] = mesh
        if t is not None: n['translation'] = [float(v) for v in t]
        if children: n['children'] = children
        self.j['nodes'].append(n); i = len(self.j['nodes']) - 1
        if root: self.j['scenes'][0]['nodes'].append(i)
        return i

    def save(self, path, tag='yg'):
        self.finish_palette(tag)
        while len(self.bin) % 4: self.bin.append(0)
        self.j['buffers'][0]['byteLength'] = len(self.bin)
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(bytes(self.bin))


def centre_x(src, idx, W):
    P = np.vstack([p[2] for p in src.primitives(idx, W)])
    return P.mean(0)


# ------------------------------------------------------------------ cyclist -> vehicle
def build_vehicle(src_path, out_path):
    src = Source(src_path)
    bike_root = src.by_name['Coral step-through bicycle']; rider_root = src.by_name['Blue-jacket cyclist']
    rear = set(i for i, _, _ in src.parts(src.by_name['Rear cream wheel']))
    front_wheel = set(i for i, _, _ in src.parts(src.by_name['Front cream wheel']))
    basket = set(i for i, _, _ in src.parts(src.by_name['Large burnt-orange front basket']))
    # measure the model: wheel hubs -> scale so the wheels sit on the car physics wheels (x = +-0.9)
    rw = Group('m'); fw = Group('m')
    for i, n, W in src.parts(bike_root):
        if i in rear: rw.add(src.primitives(i, W), np.eye(4))
        if i in front_wheel: fw.add(src.primitives(i, W), np.eye(4))
    rlo, rhi = rw.bounds(); flo, fhi = fw.bounds()
    rhub, fhub = (rlo + rhi) / 2, (flo + fhi) / 2
    S = 1.8 / (fhub[0] - rhub[0])
    ground = min(rlo[1], flo[1])
    B = scale(S) @ translate([-(rhub[0] + fhub[0]) / 2, -ground, -(rhub[2] + fhub[2]) / 2])
    front_names = ('Peach fork', 'Curved wide handlebar', 'Leather handle grip', 'Small handlebar bell', 'Tall handlebar stem',
                   'Steering tube', 'Brake cable')
    frame, front, wheel = Group('bikeFrame', 0.03), Group('bikeFront', 0.028), Group('wheel', 0.02)
    for i, name, W in src.parts(bike_root):
        prims = src.primitives(i, W)
        if i in rear:
            wheel.add(prims, B); continue
        if i in front_wheel:
            continue                                                    # front wheel = a copy of the rear one (in JS)
        centre = (B[:3, :3] @ np.vstack([p[2] for p in prims]).mean(0)) + B[:3, 3]
        is_front_guard = name.startswith('Coral rounded mudguard') and centre[0] > 0.3
        if i in basket or name.startswith(front_names) or is_front_guard:
            front.add(prims, B)
        else:
            frame.add(prims, B)
    for i, name, W in src.parts(rider_root):
        frame.add(src.primitives(i, W), B)

    lo, hi = wheel.bounds(); hub = (lo + hi) / 2; radius = (hi[1] - lo[1]) / 2
    wheel.pivot = hub
    head = Group('head'); [head.add(src.primitives(i, W), B) for i, n, W in src.parts(bike_root) if n.startswith('Steering tube')]
    hlo, hhi = head.bounds(); steer = np.array([(hlo[0] + hhi[0]) / 2, 0, 0])
    front.pivot = steer

    w = Writer()
    kids = [w.node('bikeFrame', w.group_mesh(frame)),
            w.node('bikeFrontAssembly', t=steer, children=[w.node('bikeFrontParts', w.group_mesh(front))])]
    body = w.node('bikeBody', children=kids)
    w.node('chassis', t=(0, 0.9, 0), children=[body], root=True)
    cyl = w.node('wheelCylinder', children=[w.node('wheel', w.group_mesh(wheel))])
    w.node('wheelContainer', children=[cyl], root=True)
    w.save(out_path, 'yg bike')
    print('vehicle: scale %.3f wheel radius %.3f hub x %.3f steer x %.3f' % (S, radius, hub[0], steer[0]))
    return radius, abs(hub[0]), steer[0]


# ------------------------------------------------------------------ animals + park people
def build_park(animals_path, park_path, out_path, seeds_mesh):
    A = Source(animals_path); Pk = Source(park_path)
    w = Writer()
    face_x = rot_y(math.pi / 2)                                         # models face +z -> game faces +x

    def bake_root(src, root_name, s, groups_fn=None):
        """Bake a character: drop its own root transform, centre it on the ground, scale, face +x."""
        r = src.by_name[root_name]
        M = np.linalg.inv(node_matrix(src.nodes[r]))
        parts = src.parts(r, M @ np.eye(4))
        allp = np.vstack([np.vstack([p[2] for p in src.primitives(i, W)]) for i, n, W in parts])
        lo, hi = allp.min(0), allp.max(0)
        C = translate([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
        B = face_x @ scale(s) @ C
        return parts, B

    # animals
    for root, name, s in (('01 Ginger tabby', 'cat', 0.3), ('02 White rabbit', 'rabbit', 0.3), ('03 Red squirrel', 'squirrel', 0.28)):
        parts, B = bake_root(A, root, s)
        g = Group(name, 0.016)
        for i, n, W in parts: g.add(A.primitives(i, W), B)
        w.node(name, w.group_mesh(g), root=True)
    parts, B = bake_root(A, '04 Gray pigeon', 0.26)
    body, wr, wl = Group('pigeonBody', 0.013), Group('pigeonWingRight', 0.013), Group('pigeonWingLeft', 0.013)
    for i, n, W in parts:
        prims = A.primitives(i, W)
        if n.startswith('Continuous folded outer wing'):
            c = B[:3, :3] @ np.vstack([p[2] for p in prims]).mean(0) + B[:3, 3]
            (wr if c[2] > 0 else wl).add(prims, B)
        else:
            body.add(prims, B)
    for g in (wr, wl):
        lo, hi = g.bounds(); g.pivot = np.array([(lo[0] + hi[0]) / 2 + (hi[0] - lo[0]) * 0.25, hi[1], (lo[2] + hi[2]) / 2 - np.sign((lo[2] + hi[2]) / 2) * (hi[2] - lo[2]) * 0.4])
    w.node('pigeonBody', w.group_mesh(body), root=True)
    w.node('pigeonWingRight', w.group_mesh(wr), t=wr.pivot, root=True)
    w.node('pigeonWingLeft', w.group_mesh(wl), t=wl.pivot, root=True)
    w.node('seeds', w.raw_mesh('seeds', [seeds_mesh]), root=True)

    # walker: body, two legs, two arms (pivots at the hips / shoulders)
    S = 1.3
    parts, B = bake_root(Pk, '01 Walking figure · green knit', S)
    body = Group('walkerABody', 0.04); legs = {1: Group('walkerALegR', 0.04), -1: Group('walkerALegL', 0.04)}; arms = {1: Group('walkerAArmR', 0.04), -1: Group('walkerAArmL', 0.04)}
    for i, n, W in parts:
        prims = Pk.primitives(i, W)
        c = B[:3, :3] @ np.vstack([p[2] for p in prims]).mean(0) + B[:3, 3]
        side = 1 if c[2] > 0 else -1
        if n.startswith(('Walking jean leg', 'Ankle-high boot', 'Boot collar', 'Rounded shoe upper', 'Soft shoe sole')):
            legs[side].add(prims, B)
        elif n.startswith(('Relaxed green sleeve', 'Forest cuff', 'Walking hand')):
            arms[side].add(prims, B)
        else:
            body.add(prims, B)
    info = {}
    hip_y = None
    for side in (1, -1):
        lo, hi = legs[side].bounds()
        hip_y = hi[1] if hip_y is None else max(hip_y, hi[1])
    for side in (1, -1):
        lo, hi = legs[side].bounds()
        legs[side].pivot = np.array([0.0, hip_y - 0.05, (lo[2] + hi[2]) / 2])
        gl = legs[side].points()
        low = gl[gl[:, 1] < lo[1] + 0.15].mean(0)
        info[f'leg{side}'] = math.atan2(low[0] - legs[side].pivot[0], legs[side].pivot[1] - low[1])
        lo, hi = arms[side].bounds()
        arms[side].pivot = np.array([0.0, hi[1] - 0.02, (lo[2] + hi[2]) / 2 - side * 0.02])
        ga = arms[side].points()
        low = ga[ga[:, 1] < lo[1] + 0.1].mean(0)
        info[f'arm{side}'] = math.atan2(low[0] - arms[side].pivot[0], arms[side].pivot[1] - low[1])
    w.node('walkerABody', w.group_mesh(body), root=True)
    for side, tag in ((1, 'R'), (-1, 'L')):
        w.node(f'walkerALeg{tag}', w.group_mesh(legs[side]), t=legs[side].pivot, root=True)
        w.node(f'walkerAArm{tag}', w.group_mesh(arms[side]), t=arms[side].pivot, root=True)

    # sitters: origin on the seat surface under the hips, scaled so the feet reach the ground from a bench seat (0.66)
    for root, name in (('02 Seated figure · yellow stripes', 'sitterA'), ('03 Seated figure · lavender', 'sitterB')):
        parts, B0 = bake_root(Pk, root, 1.0)
        hips = [(i, n, W) for i, n, W in parts if n.startswith('Seated waist and hips')][0]
        hp = np.vstack([p[2] for p in Pk.primitives(hips[0], hips[2])])
        hp = (B0[:3, :3] @ hp.T).T + B0[:3, 3]
        seat_y = hp[:, 1].min() + 0.03
        # same body scale as the walker (a little more): their feet dangle a bit from the park's big benches
        s = min(0.66 / seat_y, walker_scale * 1.08)
        Bs = scale(s) @ translate([-hp[:, 0].mean() + 0.02, -seat_y, -hp[:, 2].mean()]) @ B0
        g = Group(name, 0.045)
        for i, n, W in parts: g.add(Pk.primitives(i, W), Bs)
        w.node(name, w.group_mesh(g), root=True)
        print(name, 'scale %.2f' % s)
    w.save(out_path, 'yg park')
    print('walker angles', {k: round(v, 3) for k, v in info.items()})
    return info


# ================================================================== version C (park-characters-C.glb: cyclist, bike, walker, two sitters)
def components(P, I):
    """Connected pieces of a primitive (vertices at the same place count as connected)."""
    key = np.round(P * 1e4).astype(np.int64)
    _, inv = np.unique(key, axis=0, return_inverse=True); inv = inv.ravel()
    T = inv[I.reshape(-1, 3)]; n = inv.max() + 1
    parent = np.arange(n)
    def find(a):
        r = a
        while parent[r] != r: r = parent[r]
        while parent[a] != r: parent[a], a = r, parent[a]
        return r
    for a, b, c in T:
        ra = find(a); parent[find(b)] = ra; parent[find(c)] = ra
    roots = np.array([find(x) for x in range(n)])
    lab = roots[inv]
    tri_lab = lab[I.reshape(-1, 3)[:, 0]]
    return lab, tri_lab


def pieces(src, root, B):
    """Every connected piece under root, baked by B: list of dicts (name, P, N, C, I local, centre, bounds)."""
    out = []
    r = src.by_name[root]
    for i, n, W in src.parts(r, np.linalg.inv(node_matrix(src.nodes[r]))):
        for mname, C, P, N, I in src.primitives(i, W):
            P = (B[:3, :3] @ P.T).T + B[:3, 3]
            Nm = np.linalg.inv(B[:3, :3]).T; N = (Nm @ N.T).T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
            lab, tl = components(P, I)
            T = I.reshape(-1, 3)
            for l in np.unique(tl):
                Tl = T[tl == l]
                used, Ti = np.unique(Tl.ravel(), return_inverse=True)
                Q = P[used]
                out.append({'name': n, 'P': Q, 'N': N[used], 'C': C[used], 'I': Ti.ravel().astype(np.uint32),
                            'centre': Q.mean(0), 'lo': Q.min(0), 'hi': Q.max(0)})
    return out


def add_piece(g, pc):
    g.add([(pc['name'], pc['C'], pc['P'], pc['N'], pc['I'])], np.eye(4))


def yaw_to_x(direction):
    """Rotation about y that turns the horizontal `direction` into +x."""
    a = math.atan2(direction[2], direction[0])
    M = np.eye(4); c, s = math.cos(a), math.sin(a)
    M[:3, :3] = [[c, 0, s], [0, 1, 0], [-s, 0, c]]
    return M


def build_vehicle_c(src_path, out_path):
    src = Source(src_path)
    bike_root, rider_root = '02 | Peach city bicycle - ivory tires and woven front basket', '01 | Cyclist - chestnut hair, indigo denim'
    # wheel hubs from the two tyres (world space: the rider already sits on the bike in the file)
    tyres = [pc for pc in pieces(src, bike_root, node_matrix(src.nodes[src.by_name[bike_root]])) if pc['name'].startswith('Warm ivory rubber') and len(pc['P']) > 500]
    tyres.sort(key=lambda pc: pc['centre'][0])
    front_hub, rear_hub = tyres[0]['centre'], tyres[1]['centre']              # the basket end is the front (-x in the file)
    radius_file = (tyres[0]['hi'][1] - tyres[0]['lo'][1]) / 2
    f = front_hub - rear_hub; f[1] = 0
    S = 1.8 / np.linalg.norm(f)
    mid = (front_hub + rear_hub) / 2
    ground = front_hub[1] - radius_file
    B = scale(S) @ yaw_to_x(f) @ translate([-mid[0], -ground, -mid[2]])
    radius = radius_file * S
    hub_y = radius

    frame, front_wheel_dummy, wheel = Group('bikeFrame', 0.03), Group('x'), Group('wheel', 0.02)
    rb = node_matrix(src.nodes[src.by_name[bike_root]]); rr = node_matrix(src.nodes[src.by_name[rider_root]])
    for pc in pieces(src, bike_root, B @ rb):
        # a piece that lies completely inside a wheel disc belongs to that wheel
        on = None
        for hx in (-0.9, 0.9):
            d = np.sqrt((pc['P'][:, 0] - hx) ** 2 + (pc['P'][:, 1] - hub_y) ** 2)
            if d.max() <= radius * 1.04 and np.abs(pc['P'][:, 2]).max() < 0.2:
                on = hx
        if on == -0.9: add_piece(wheel, pc)
        elif on == 0.9: pass                                                  # front wheel: a copy of the rear one, in JS
        else: add_piece(frame, pc)
    for pc in pieces(src, rider_root, B @ rr):
        add_piece(frame, pc)
    wheel.pivot = np.array([-0.9, hub_y, 0.0])

    w = Writer()
    kids = [w.node('bikeFrame', w.group_mesh(frame)), w.node('bikeFrontAssembly', t=(0.9, 0, 0))]
    body = w.node('bikeBody', children=kids)
    w.node('chassis', t=(0, 0.9, 0), children=[body], root=True)
    cyl = w.node('wheelCylinder', children=[w.node('wheel', w.group_mesh(wheel))])
    w.node('wheelContainer', children=[cyl], root=True)
    w.save(out_path, 'yg bike')
    print('vehicle C: scale %.3f wheel radius %.3f' % (S, radius))
    return radius


def people_c(src_path, w, sitters=True):
    src = Source(src_path)
    info = {}

    # ---- walker: face +x, split legs / arms by connected pieces
    root = '03 | Walking - copper ponytail and moss knit'
    raw = pieces(src, root, np.eye(4))
    soles = [pc for pc in raw if pc['name'].startswith('Dark brown rubber sole')]
    noses = [pc for pc in raw if pc['name'].startswith('Warm nose')]
    heads = sorted([pc for pc in raw if pc['name'].startswith('Warm porcelain')], key=lambda pc: -len(pc['P']))
    fwd = noses[0]['centre'] - heads[0]['centre']; fwd[1] = 0
    # the head is turned: the body faces the average of the hips and shoulders directions
    jeans0 = [pc for pc in raw if pc['name'].startswith('Washed blue walking jeans')]
    knit0 = sorted([pc for pc in raw if pc['name'].startswith('Moss-green ribbed knit')], key=lambda pc: -(np.prod(pc['hi'] - pc['lo'])))
    def top_centre(pc):
        P = pc['P']; return P[P[:, 1] > P[:, 1].max() - 0.08].mean(0)
    def forward_of(a, b):                       # a, b: the two sides; forward is perpendicular, on the side of fwd
        v = top_centre(b) - top_centre(a); f = np.array([v[2], 0, -v[0]])
        return f / np.linalg.norm(f) * (1 if f @ fwd > 0 else -1)
    body_fwd = forward_of(jeans0[0], jeans0[1]) + forward_of(knit0[1], knit0[2])
    print('walkerA head vs body: %.1f deg' % math.degrees(math.atan2(np.cross(fwd / np.linalg.norm(fwd), body_fwd / np.linalg.norm(body_fwd))[1], fwd @ body_fwd / np.linalg.norm(fwd) / np.linalg.norm(body_fwd))))
    fwd = body_fwd
    allp = np.vstack([pc['P'] for pc in raw]); lo, hi = allp.min(0), allp.max(0)
    S = 2.2 / (hi[1] - lo[1]); walker_scale = S
    B = scale(S) @ yaw_to_x(fwd) @ translate([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    P_ = pieces(src, root, B)
    jeans = [pc for pc in P_ if pc['name'].startswith('Washed blue walking jeans')]
    knit = sorted([pc for pc in P_ if pc['name'].startswith('Moss-green ribbed knit')], key=lambda pc: -(np.prod(pc['hi'] - pc['lo'])))
    torso, sleeves = knit[0], knit[1:]
    hip_y = max(pc['hi'][1] for pc in jeans)
    def nearest(pc, cands):
        return min(range(len(cands)), key=lambda k: np.min(np.linalg.norm(cands[k]['P'][::4, None, :] - pc['P'][None, ::4, :], axis=2)))
    body = Group('walkerABody', 0.045)
    legs = [Group('walkerALeg', 0.045) for _ in jeans]; arms = [Group('walkerAArm', 0.045) for _ in sleeves]
    for pc in P_:
        if any(pc is j_ for j_ in jeans): add_piece(legs[[id(j_) for j_ in jeans].index(id(pc))], pc); continue
        if any(pc is s_ for s_ in sleeves): add_piece(arms[[id(s_) for s_ in sleeves].index(id(pc))], pc); continue
        if pc is torso: add_piece(body, pc); continue
        if pc['hi'][1] < hip_y * 0.75 or (pc['name'].startswith(('Washed denim thread', 'Cognac leather stitching')) and pc['centre'][1] < hip_y):
            add_piece(legs[nearest(pc, jeans)], pc); continue
        if pc['centre'][1] < hip_y * 1.45 and pc['name'].startswith(('Warm porcelain', 'Moss-green cuffs')):
            k = nearest(pc, [torso] + sleeves)                               # hands and sleeve cuffs follow their sleeve
            if k > 0: add_piece(arms[k - 1], pc); continue
        add_piece(body, pc)
    def tag(g):                                                              # left / right from the lateral (z) side
        lo_, hi_ = g.bounds(); return 'R' if (lo_[2] + hi_[2]) / 2 > 0 else 'L'
    w.node('walkerABody', w.group_mesh(body), root=True)
    for kind, groups in (('Leg', legs), ('Arm', arms)):
        tags = [tag(g) for g in groups]
        if len(set(tags)) < 2:                                               # same side: split by forward position instead
            order = np.argsort([g.bounds()[0][0] for g in groups]); tags = ['L', 'R'] if order[0] == 0 else ['R', 'L']
        for g, t in zip(groups, tags):
            lo_, hi_ = g.bounds(); pts = g.points()
            top = pts[pts[:, 1] > hi_[1] - 0.12]
            g.pivot = np.array([top[:, 0].mean(), hi_[1] - (0.06 if kind == 'Leg' else 0.05), top[:, 2].mean()])
            bottom = pts[pts[:, 1] < lo_[1] + 0.12].mean(0)
            info[f'{kind.lower()}{t}'] = math.atan2(bottom[0] - g.pivot[0], g.pivot[1] - bottom[1])
            g.name = f'walkerA{kind}{t}'
            w.node(g.name, w.group_mesh(g), t=g.pivot, root=True)

    # ---- sitters: face +x, origin on the seat surface under the hips, feet on the ground from a 0.66 bench seat
    for root, name, pants in ([] if not sitters else  (('04 | Seated - brunette bob, round glasses and mustard stripes', 'sitterA', 'Olive-green trousers'),
                              ('05 | Seated - blonde curls, lilac headband and burgundy sneaker', 'sitterB', 'Slate gray seated jeans'))):
        raw = pieces(src, root, np.eye(4))
        noses = [pc for pc in raw if pc['name'].startswith('Warm nose')]
        heads = sorted([pc for pc in raw if pc['name'].startswith('Warm porcelain')], key=lambda pc: -len(pc['P']))
        fwd = noses[0]['centre'] - heads[0]['centre']; fwd[1] = 0
        R = yaw_to_x(fwd)
        tr = np.vstack([(R[:3, :3] @ pc['P'].T).T for pc in raw if pc['name'].startswith(pants)])
        allp = np.vstack([(R[:3, :3] @ pc['P'].T).T for pc in raw])
        floor = allp[:, 1].min()
        thighs = tr[tr[:, 1] > floor + (allp[:, 1].max() - floor) * 0.25]
        seat_y = thighs[:, 1].min() - floor
        back = thighs[thighs[:, 0] < np.percentile(thighs[:, 0], 15)]
        # same body scale as the walker (a little more): their feet dangle a bit from the park's big benches
        s = min(0.66 / seat_y, walker_scale * 1.08)
        Bs = scale(s) @ translate([-back[:, 0].mean() - 0.08, -floor - seat_y, -back[:, 2].mean()]) @ R
        g = Group(name, 0.05)
        for pc in pieces(src, root, Bs): add_piece(g, pc)
        w.node(name, w.group_mesh(g), root=True)
        print(name, 'scale %.2f' % s)
    print('walker C angles', {k: round(v, 3) for k, v in info.items()})
    return info


def build_park_c(animals_path, people_path, out_path, seeds_mesh):
    """Animals from the v2 file, people from version C."""
    A = Source(animals_path); w = Writer()
    face_x = rot_y(math.pi / 2)
    def bake_root(src, root_name, s):
        r = src.by_name[root_name]
        parts = src.parts(r, np.linalg.inv(node_matrix(src.nodes[r])))
        allp = np.vstack([np.vstack([p[2] for p in src.primitives(i, W)]) for i, n, W in parts])
        lo, hi = allp.min(0), allp.max(0)
        return parts, face_x @ scale(s) @ translate([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    for root, name, s in (('01 Ginger tabby', 'cat', 0.3), ('02 White rabbit', 'rabbit', 0.3), ('03 Red squirrel', 'squirrel', 0.28)):
        parts, B = bake_root(A, root, s); g = Group(name, 0.016)
        for i, n, W in parts: g.add(A.primitives(i, W), B)
        w.node(name, w.group_mesh(g), root=True)
    parts, B = bake_root(A, '04 Gray pigeon', 0.26)
    body, wr, wl = Group('pigeonBody', 0.013), Group('pigeonWingRight', 0.013), Group('pigeonWingLeft', 0.013)
    for i, n, W in parts:
        prims = A.primitives(i, W)
        if n.startswith('Continuous folded outer wing'):
            c = B[:3, :3] @ np.vstack([p[2] for p in prims]).mean(0) + B[:3, 3]
            (wr if c[2] > 0 else wl).add(prims, B)
        else:
            body.add(prims, B)
    for g in (wr, wl):
        lo, hi = g.bounds(); g.pivot = np.array([(lo[0] + hi[0]) / 2 + (hi[0] - lo[0]) * 0.25, hi[1], (lo[2] + hi[2]) / 2 - np.sign((lo[2] + hi[2]) / 2) * (hi[2] - lo[2]) * 0.4])
    w.node('pigeonBody', w.group_mesh(body), root=True)
    w.node('pigeonWingRight', w.group_mesh(wr), t=wr.pivot, root=True)
    w.node('pigeonWingLeft', w.group_mesh(wl), t=wl.pivot, root=True)
    w.node('seeds', w.raw_mesh('seeds', [seeds_mesh]), root=True)
    # the sitters and the people 06-08 now come untouched from static/people/people.glb (scripts/extract_models.py)
    info = people_c(people_path, w, sitters=False)
    seven = os.path.join(os.path.dirname(people_path), 'park-characters-C-seven.glb')
    if False and os.path.exists(seven):                                   # the three people added later (one welded mesh each)
        S7 = Source(seven)
        merged_walker(S7, '06 | Walking - ivory hoodie and indigo jeans', 'walkerB', w)
        merged_walker(S7, '07 | Walking - coral jacket and coiled bun', 'walkerC', w)
        merged_sitter(S7, '08 | Seated - silver hair and teal cardigan', 'sitterC', w)
    w.save(out_path, 'yg park')
    return info


def main_c(d, repo):
    # the cyclist now comes untouched from scripts/extract_models.py (static/vehicle/default.glb)
    import build_animals
    sm = build_animals.seeds(); P, N, U, I = sm.arrays()
    return build_park_c(os.path.join(d, '01-animal-friends.glb'), os.path.join(d, 'park-characters-C.glb'),
                        os.path.join(repo, 'static/animals/animals.glb'), {'P': P, 'N': N, 'U': U, 'I': I, 'material': 'palette'})



# ================================================================== merged characters (park-characters-C-seven.glb: one welded mesh per person)
def merged_points(src, root):
    r = src.by_name[root]
    out = []
    for i, n, W in src.parts(r, np.linalg.inv(node_matrix(src.nodes[r]))):
        out += src.primitives(i, W)
    return out


def feet_forward(P, H):
    """Horizontal facing direction from the shoes: toes point forward from the ankles."""
    low = P[P[:, 1] < P[:, 1].min() + H * 0.04]
    ankle = P[(P[:, 1] > P[:, 1].min() + H * 0.07) & (P[:, 1] < P[:, 1].min() + H * 0.11)]
    # two feet: split low points in two clusters along their main horizontal axis
    d = low[:, [0, 2]] - low[:, [0, 2]].mean(0)
    axis = np.linalg.svd(d, full_matrices=False)[2][0]
    side = d @ axis > 0
    fwd = np.zeros(3)
    for sd in (True, False):
        toes = low[side == sd]; c = toes[:, [0, 2]].mean(0)
        near = ankle[np.linalg.norm(ankle[:, [0, 2]] - c, axis=1) < H * 0.15]
        if len(near) and len(toes):
            v = toes.mean(0) - near.mean(0); v[1] = 0; fwd += v / max(np.linalg.norm(v), 1e-9)
    return fwd


def face_forward(prims, H):
    """Facing direction from the face: skin-coloured points of the head sit in front of the head centre."""
    P = np.vstack([p[2] for p in prims]); C = np.vstack([p[1] for p in prims])
    top = P[:, 1] > P[:, 1].max() - H * 0.16
    srgb = np.where(C <= 0.0031308, C * 12.92, 1.055 * np.power(np.clip(C, 0, 1), 1 / 2.4) - 0.055)
    skin = top & (srgb[:, 0] - srgb[:, 2] > 0.12) & (srgb[:, 0] > 0.45)
    if skin.sum() < 20:
        return None
    v = P[skin].mean(0) - P[top].mean(0); v[1] = 0
    return v


def simplified(prims, B, cell):
    """Bake then simplify once (keeping colours apart), before any splitting: split parts then fit exactly."""
    out = []
    for mname, C, P0, N0, I in prims:
        Pb = (B[:3, :3] @ P0.T).T + B[:3, 3]; Nb = (np.linalg.inv(B[:3, :3]).T @ N0.T).T
        Nb /= np.maximum(np.linalg.norm(Nb, axis=1, keepdims=True), 1e-9)
        Pb, Nb, C2, I2 = simplify(Pb, Nb, C, I, cell, by_colour=True, colour_steps=4)
        out.append((mname, C2, Pb, Nb, I2))
    return out


def merged_walker(src, root, name, w):
    prims = merged_points(src, root)
    P = np.vstack([p[2] for p in prims]); lo, hi = P.min(0), P.max(0); H = hi[1] - lo[1]
    fwd = face_forward(prims, H)
    if fwd is None: fwd = feet_forward(P, H)
    S = 2.2 / H
    B = scale(S) @ yaw_to_x(fwd) @ translate([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2])
    data = simplified(prims, B, 0.045)
    Pall = np.vstack([d[2] for d in data]); Hb = Pall[:, 1].max()
    hip_y = Hb * 0.5
    # feet clusters (lower legs are clearly apart)
    shin = Pall[Pall[:, 1] < Hb * 0.25]
    xs = shin[:, 0]; split = np.median(xs)
    feet = [shin[xs > split].mean(0), shin[xs <= split].mean(0)]                       # front foot, back foot
    hips = [np.array([0.0, hip_y, f[2] * 0.6]) for f in feet]
    body, legs = Group(name + 'Body'), [Group(name + 'Leg'), Group(name + 'Leg')]
    def dist_to_leg(pts, k):
        a, b = hips[k], feet[k]; ab = b - a; t = np.clip(((pts - a) @ ab) / (ab @ ab), 0, 1)
        return np.linalg.norm(pts - (a + t[:, None] * ab), axis=1)
    for mname, C, Pb, Nb, I in data:
        T = I.reshape(-1, 3); cen = Pb[T].mean(1)
        is_leg = cen[:, 1] < hip_y - Hb * 0.02
        band = cen[:, 1] < hip_y + Hb * 0.03                   # legs reach a little under the top: no gap when they swing
        which = np.where(dist_to_leg(cen, 0) < dist_to_leg(cen, 1), 0, 1)
        for g, mask in ((body, ~is_leg), (legs[0], band & (which == 0)), (legs[1], band & (which == 1))):
            Tm = T[mask]
            if not len(Tm): continue
            used, Ti = np.unique(Tm.ravel(), return_inverse=True)
            g.add([(mname, C[used], Pb[used], Nb[used], Ti.ravel().astype(np.uint32))], np.eye(4))
    w.node(name + 'Body', w.group_mesh(body), root=True)
    rests = {}
    for k, g in enumerate(legs):
        tag = 'R' if hips[k][2] > 0 else 'L'
        if k == 1 and ('R' if hips[0][2] > 0 else 'L') == tag: tag = 'L' if tag == 'R' else 'R'
        g.pivot = hips[k]
        rest = math.atan2(feet[k][0] - hips[k][0], hips[k][1] - feet[k][1])
        g.name = f'{name}Leg{tag}'
        idx = w.node(g.name, w.group_mesh(g), t=g.pivot, root=True)
        w.j['nodes'][idx]['extras'] = {'rest': float(rest)}
        rests[tag] = round(rest, 3)
    print(name, 'scale %.2f' % S, 'leg rest angles', rests)


def merged_sitter(src, root, name, w, s=1.35):
    prims = merged_points(src, root)
    P = np.vstack([p[2] for p in prims]); lo, hi = P.min(0), P.max(0); H = hi[1] - lo[1]
    fwd = face_forward(prims, H)
    R = yaw_to_x(fwd if fwd is not None else feet_forward(P, H))
    Q = (R[:3, :3] @ P.T).T; floor = Q[:, 1].min()
    mid = Q[(Q[:, 1] > floor + H * 0.2) & (Q[:, 1] < floor + H * 0.5)]
    knee_x = mid[:, 0].max()
    thighs = mid[mid[:, 0] < knee_x - H * 0.08]
    seat_y = thighs[:, 1].min() - floor
    back_x = thighs[:, 0].min()
    zc = thighs[:, 2].mean()
    Bs = scale(s) @ translate([-back_x - 0.06, -floor - seat_y, -zc]) @ R
    g = Group(name)
    for item in simplified(prims, Bs, 0.05):
        g.add([item], np.eye(4))
    w.node(name, w.group_mesh(g), root=True)
    print(name, 'seat %.2f (model units)' % seat_y)

if __name__ == '__main__':
    d, repo = sys.argv[1], sys.argv[2]
    if os.path.exists(os.path.join(d, 'park-characters-C.glb')):
        main_c(d, repo)                                    # current models (version C people + v2 animals)
    else:
        radius, hubx, steer = build_vehicle(os.path.join(d, '02-cyclist.glb'), os.path.join(repo, 'static/vehicle/default.glb'))
        import build_animals
        sm = build_animals.seeds(); P, N, U, I = sm.arrays()
        build_park(os.path.join(d, '01-animal-friends.glb'), os.path.join(d, '03-park-characters.glb'),
                   os.path.join(repo, 'static/animals/animals.glb'), {'P': P, 'N': N, 'U': U, 'I': I, 'material': 'palette'})
