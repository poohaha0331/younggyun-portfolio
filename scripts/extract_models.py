"""Copy characters out of the user's GLB files *as they are*: same meshes, materials, textures, skeletons, animations.

The only changes (needed by the game):
- each character is cut out of its scene and wrapped in one node that turns / scales / places it
  (faces +x, feet on y = 0; seated people: origin on the seat surface; the bicycle: hubs on the physics wheels)
- material names get a 'yg <tag> ' prefix (the game shares materials by name across files)
- a material whose colour only lives in the emissive slot gets it copied to the base colour slot (the game reads that one)

Usage: python3 extract_models.py <models-src dir> <repo>
"""
import json, math, os, struct, sys
import numpy as np

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from import_models import Source, node_matrix, scale, translate, yaw_to_x, rot_y


def parents(src):
    return {c: k for k, n in enumerate(src.nodes) for c in n.get('children', [])}


def world(src, i, par=None):
    par = par or parents(src)
    chain = []; k = i
    while k is not None: chain.append(k); k = par.get(k)
    M = np.eye(4)
    for k in reversed(chain): M = M @ node_matrix(src.nodes[k])
    return M


def subtree_points(src, root):
    """World positions of every mesh vertex under root (skinned meshes: bind pose)."""
    par = parents(src); pts = []
    def walk(i):
        n = src.nodes[i]
        if 'mesh' in n:
            for p in src.primitives(i, world(src, i, par)): pts.append(p[2])
        for c in n.get('children', []): walk(c)
    walk(root)
    return np.vstack(pts)


class Extract:
    def __init__(self):
        self.j = {'asset': {'version': '2.0', 'generator': 'young-gyun extract_models.py'}, 'scene': 0, 'scenes': [{'nodes': []}],
                  'nodes': [], 'meshes': [], 'materials': [], 'textures': [], 'images': [], 'samplers': [], 'accessors': [],
                  'bufferViews': [], 'buffers': [{'byteLength': 0}], 'skins': [], 'animations': []}
        self.bin = bytearray()

    def node(self, name, matrix=None, children=None, root=False, extras=None):
        n = {'name': name}
        if matrix is not None and not np.allclose(matrix, np.eye(4)): n['matrix'] = [float(v) for v in np.asarray(matrix).T.ravel()]
        if children: n['children'] = children
        if extras: n['extras'] = extras
        self.j['nodes'].append(n); i = len(self.j['nodes']) - 1
        if root: self.j['scenes'][0]['nodes'].append(i)
        return i

    def copy(self, src, root, tag, rename=True):
        """Copy the subtree of `root` (node index in src) with everything it uses. Returns the new index of root."""
        S = src.j; maps = {k: {} for k in ('node', 'mesh', 'mat', 'tex', 'img', 'smp', 'acc', 'bv', 'skin')}
        # 1. nodes (placeholders first so children can be remapped)
        order = []
        def walk(i):
            order.append(i)
            for c in S['nodes'][i].get('children', []): walk(c)
        walk(root)
        for i in order:
            self.j['nodes'].append(None); maps['node'][i] = len(self.j['nodes']) - 1

        def bv(i):
            if i not in maps['bv']:
                v = S['bufferViews'][i]; data = src.bin[v.get('byteOffset', 0):v.get('byteOffset', 0) + v['byteLength']]
                while len(self.bin) % 4: self.bin.append(0)
                nv = {k: val for k, val in v.items() if k not in ('buffer', 'byteOffset')}
                nv['buffer'] = 0; nv['byteOffset'] = len(self.bin); self.bin += data
                self.j['bufferViews'].append(nv); maps['bv'][i] = len(self.j['bufferViews']) - 1
            return maps['bv'][i]
        def acc(i):
            if i not in maps['acc']:
                a = dict(S['accessors'][i])
                if 'bufferView' in a: a['bufferView'] = bv(a['bufferView'])
                if 'sparse' in a: raise RuntimeError('sparse accessors not supported')
                self.j['accessors'].append(a); maps['acc'][i] = len(self.j['accessors']) - 1
            return maps['acc'][i]
        def img(i):
            if i not in maps['img']:
                im = dict(S['images'][i])
                if 'bufferView' in im: im['bufferView'] = bv(im['bufferView'])
                self.j['images'].append(im); maps['img'][i] = len(self.j['images']) - 1
            return maps['img'][i]
        def smp(i):
            if i not in maps['smp']:
                self.j['samplers'].append(dict(S['samplers'][i])); maps['smp'][i] = len(self.j['samplers']) - 1
            return maps['smp'][i]
        def tex(i):
            if i not in maps['tex']:
                t = dict(S['textures'][i])
                if 'source' in t: t['source'] = img(t['source'])
                if 'sampler' in t: t['sampler'] = smp(t['sampler'])
                self.j['textures'].append(t); maps['tex'][i] = len(self.j['textures']) - 1
            return maps['tex'][i]
        def remap_texinfo(d):
            d = dict(d); d['index'] = tex(d['index']); return d
        def mat(i):
            if i not in maps['mat']:
                m = json.loads(json.dumps(S['materials'][i]))
                pbr = m.setdefault('pbrMetallicRoughness', {})
                for key in ('baseColorTexture', 'metallicRoughnessTexture'):
                    if key in pbr: pbr[key] = remap_texinfo(pbr[key])
                for key in ('normalTexture', 'occlusionTexture', 'emissiveTexture'):
                    if key in m: m[key] = remap_texinfo(m[key])
                if 'baseColorTexture' not in pbr and 'emissiveTexture' in m:          # colour only in the emissive slot
                    pbr['baseColorTexture'] = dict(m['emissiveTexture']); pbr['baseColorFactor'] = [1, 1, 1, 1]
                if rename: m['name'] = f"yg {tag} {m.get('name', 'material')}"
                self.j['materials'].append(m); maps['mat'][i] = len(self.j['materials']) - 1
            return maps['mat'][i]
        def mesh(i):
            if i not in maps['mesh']:
                m = json.loads(json.dumps(S['meshes'][i]))
                for p in m['primitives']:
                    p['attributes'] = {k: acc(v) for k, v in p['attributes'].items()}
                    if 'indices' in p: p['indices'] = acc(p['indices'])
                    if 'material' in p: p['material'] = mat(p['material'])
                    if 'targets' in p: p['targets'] = [{k: acc(v) for k, v in t.items()} for t in p['targets']]
                self.j['meshes'].append(m); maps['mesh'][i] = len(self.j['meshes']) - 1
            return maps['mesh'][i]
        def skin(i):
            if i not in maps['skin']:
                s = dict(S['skins'][i])
                s['joints'] = [maps['node'][k] for k in s['joints']]
                if 'skeleton' in s: s['skeleton'] = maps['node'][s['skeleton']]
                if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = acc(s['inverseBindMatrices'])
                self.j['skins'].append(s); maps['skin'][i] = len(self.j['skins']) - 1
            return maps['skin'][i]
        for i in order:
            n = json.loads(json.dumps(S['nodes'][i]))
            if 'children' in n: n['children'] = [maps['node'][c] for c in n['children']]
            if 'mesh' in n: n['mesh'] = mesh(n['mesh'])
            if 'skin' in n: n['skin'] = skin(n['skin'])
            n.pop('camera', None)
            self.j['nodes'][maps['node'][i]] = n
        # animations that drive these nodes
        for a in S.get('animations', []):
            chans = [c for c in a['channels'] if c['target'].get('node') in maps['node']]
            if not chans: continue
            smap = {}; samplers = []; channels = []
            for c in chans:
                si = c['sampler']
                if si not in smap:
                    sm = dict(a['samplers'][si]); sm['input'] = acc(sm['input']); sm['output'] = acc(sm['output'])
                    samplers.append(sm); smap[si] = len(samplers) - 1
                channels.append({'sampler': smap[si], 'target': {'node': maps['node'][c['target']['node']], 'path': c['target']['path']}})
            self.j['animations'].append({'name': a.get('name', 'animation'), 'samplers': samplers, 'channels': channels})
        return maps['node'][root]

    def save(self, path):
        for k in ('skins', 'animations', 'textures', 'images', 'samplers'):
            if not self.j[k]: del self.j[k]
        while len(self.bin) % 4: self.bin.append(0)
        self.j['buffers'][0]['byteLength'] = len(self.bin)
        js = json.dumps(self.j, separators=(',', ':')).encode()
        while len(js) % 4: js += b' '
        with open(path, 'wb') as f:
            f.write(struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(self.bin)))
            f.write(struct.pack('<II', len(js), 0x4E4F534A)); f.write(js)
            f.write(struct.pack('<II', len(self.bin), 0x004E4942)); f.write(bytes(self.bin))
        print(os.path.basename(path), '%.2f MB' % (os.path.getsize(path) / 1e6))


# ------------------------------------------------------------------ transforms
def standing_transform(src, root, height=2.2, face=None):
    """Feet on the ground, centred, scaled to `height`, facing +x (face = horizontal facing in the file)."""
    P = subtree_points(src, root)
    R = yaw_to_x(face) if face is not None else np.eye(4)
    Q = (R[:3, :3] @ P.T).T
    lo, hi = Q.min(0), Q.max(0); s = height / (hi[1] - lo[1])
    return scale(s) @ translate([-(lo[0] + hi[0]) / 2, -lo[1], -(lo[2] + hi[2]) / 2]) @ R, s


def seated_transform(src, root, face, s=1.35):
    """Origin on the seat surface under the hips, facing +x."""
    P = subtree_points(src, root); H = P[:, 1].max() - P[:, 1].min()
    R = yaw_to_x(face); Q = (R[:3, :3] @ P.T).T; floor = Q[:, 1].min()
    mid = Q[(Q[:, 1] > floor + H * 0.2) & (Q[:, 1] < floor + H * 0.5)]
    knee_x = mid[:, 0].max()
    thighs = mid[mid[:, 0] < knee_x - H * 0.08]
    seat_y = thighs[:, 1].min() - floor
    return scale(s) @ translate([-thighs[:, 0].min() - 0.06, -floor - seat_y, -thighs[:, 2].mean()]) @ R


def face_direction(src, face_node):
    """From a Face node: eyes (dark small parts) relative to the face centre."""
    W = world(src, face_node); prims = src.primitives(face_node, W)
    big = max(prims, key=lambda p: len(p[2])); c = big[2].mean(0)
    eyes = [p for p in prims if 'iris' in p[0].lower()]
    v = np.vstack([p[2] for p in eyes]).mean(0) - c; v[1] = 0
    return v


def body_direction_from_legs(src, tag):
    """Walking direction of the body: the stride axis (feet), signed by where the eyes look."""
    eye = face_direction(src, src.by_name[f'{tag}.Face'])
    l = world(src, src.by_name[f'{tag}.L.Shoe'])[:3, 3]; r = world(src, src.by_name[f'{tag}.R.Shoe'])[:3, 3]
    stride = r - l; stride[1] = 0
    return stride if stride @ eye > 0 else -stride


def limb_rest(src, upper, end):
    """Angle of a limb (upper -> end joint) around the lateral axis, in the upper node's parent frame (radians, + = forward x)."""
    a = node_matrix(src.nodes[src.by_name[upper]])[:3, 3]
    # end position in the parent frame of `upper`
    M = node_matrix(src.nodes[src.by_name[upper]])
    par = parents(src); chain = []; k = src.by_name[end]
    while k != src.by_name[upper]: chain.append(k); k = par[k]
    for k in reversed(chain): M = M @ node_matrix(src.nodes[k])
    b = M[:3, 3]
    return math.atan2(b[0] - a[0], a[1] - b[1])


# ------------------------------------------------------------------ build
def build_vehicle(src_dir, out):
    src = Source(os.path.join(src_dir, 'park-C-seven-cycling.glb'))
    root = src.by_name['C_Ride_Assembly']
    fw = world(src, src.by_name['Bike_FrontWheel'])[:3, 3]; rw = world(src, src.by_name['Bike_RearWheel'])[:3, 3]
    wheel_pts = subtree_points(src, src.by_name['Bike_RearWheel'])
    radius = (wheel_pts[:, 1].max() - wheel_pts[:, 1].min()) / 2
    f = fw - rw; f[1] = 0
    S = 1.8 / np.linalg.norm(f)
    mid = (fw + rw) / 2
    B = scale(S) @ yaw_to_x(f) @ translate([-mid[0], -(rw[1] - radius), -mid[2]])
    e = Extract()
    ride = e.copy(src, root, 'ride')
    place = e.node('rideAssembly', matrix=B @ world(src, root) @ np.linalg.inv(node_matrix(src.nodes[root])), children=[ride],
                   extras={'wheelRadius': float(radius * S), 'gearRatio': 2.5})
    body = e.node('bikeBody', children=[place])
    e.node('chassis', matrix=translate([0, 0.9, 0]), children=[body], root=True)
    e.node('wheelContainer', children=[e.node('wheelCylinder')], root=True)            # the game expects it: left empty
    basket_to_steer(src, e)
    scalp_to_hair(e)
    optimize(e, 'ride', moving_names=('rideAssembly', 'Bike_Steer', 'Bike_FrontWheel', 'Bike_RearWheel'))
    repack(e, out, 'ride')
    print('  bike scale %.3f, wheel radius %.3f' % (S, radius * S))


def basket_to_steer(src, e):
    """The basket rim and bottom band are modelled in the frame mesh: they did not turn with the handlebars.
    Their pieces (basket materials) move to a new mesh node under Bike_Steer, at the same place."""
    J = e.j; nodes = J['nodes']
    k_frame = next(n for n, nd in enumerate(nodes) if nd.get('name') == 'Bike_Frame_Saddle_Rack_Mesh')
    k_steer = next(n for n, nd in enumerate(nodes) if nd.get('name') == 'Bike_Steer')
    mesh = J['meshes'][nodes[k_frame]['mesh']]
    basket = [p for p in mesh['primitives'] if 'basket' in J['materials'][p['material']]['name'].lower()]
    if not basket: return
    mesh['primitives'] = [p for p in mesh['primitives'] if p not in basket]
    J['meshes'].append({'name': 'Bike_Basket_Rim', 'primitives': basket})
    M = np.linalg.inv(world(src, src.by_name['Bike_Steer'])) @ world(src, src.by_name['Bike_Frame_Saddle_Rack_Mesh'])
    nodes.append({'name': 'Bike_Basket_Rim_Mesh', 'mesh': len(J['meshes']) - 1, 'matrix': [float(v) for v in M.T.ravel()]})
    nodes[k_steer].setdefault('children', []).append(len(nodes) - 1)
    print('  basket rim: %d pieces moved from the frame to the handlebars' % len(basket))


def scalp_to_hair(e):
    """The rider's head skin shows through the gaps between the hair locks (it looked like a bald patch).
    The skin triangles above the eyes or behind the head get the hair material: any gap now shows hair."""
    from import_models import accessor
    J = e.j
    k = next(n for n, nd in enumerate(J['nodes']) if nd.get('name') == 'C_Rider_Body')
    mesh = J['meshes'][J['nodes'][k]['mesh']]
    name = lambda prim: J['materials'][prim['material']]['name']
    pos = lambda prim: accessor(J, bytes(e.bin), prim['attributes']['POSITION']).astype(np.float64)
    prims = {name(p).split(' ', 2)[2]: p for p in mesh['primitives']}
    hair = np.vstack([pos(prims[m]) for m in ('Chestnut side swept locks', 'Chestnut brown hair', 'Chestnut strands', 'Chestnut grooves')])
    iris = pos(prims['Deep umber iris']).mean(0)
    eye_y = iris[1]
    centre = np.array([hair[:, 0].mean(), eye_y + 0.02, hair[:, 2].mean()])
    forward = iris - centre; forward[1] = 0; forward /= np.linalg.norm(forward)
    hair_material = prims['Chestnut brown hair']['material']
    added = []
    for m in ('Warm porcelain', 'Rider peach skin'):
        prim = prims[m]; V = pos(prim)
        I = accessor(J, bytes(e.bin), prim['indices']).ravel().astype(np.uint32).reshape(-1, 3)
        C = V[I].mean(1); front = (C - centre) @ forward
        scalp = (C[:, 1] > eye_y + 0.035) | ((front < 0.005) & (C[:, 1] > eye_y - 0.03))
        if not scalp.any(): continue
        def index_accessor(tris):
            arr = np.ascontiguousarray(tris.ravel().astype(np.uint32))
            while len(e.bin) % 4: e.bin.append(0)
            J['bufferViews'].append({'buffer': 0, 'byteOffset': len(e.bin), 'byteLength': arr.nbytes, 'target': 34963}); e.bin += arr.tobytes()
            J['accessors'].append({'bufferView': len(J['bufferViews']) - 1, 'componentType': 5125, 'count': int(arr.size), 'type': 'SCALAR'})
            return len(J['accessors']) - 1
        prim['indices'] = index_accessor(I[~scalp])
        new = {k2: v for k2, v in prim.items() if k2 not in ('indices', 'material')}
        new['indices'] = index_accessor(I[scalp]); new['material'] = hair_material
        added.append(new)
        print('  scalp: %d %s triangles now hair' % (scalp.sum(), m))
    mesh['primitives'] += added


def build_people(src_dir, out):
    e = Extract()
    C = Source(os.path.join(src_dir, 'park-characters-C.glb'))
    Y = Source(os.path.join(src_dir, 'park-C-seven-cycling.glb'))
    # sitters from the C file (their own fabric textures)
    for root_name, name in (('04 | Seated - brunette bob, round glasses and mustard stripes', 'sitterA'),
                            ('05 | Seated - blonde curls, lilac headband and burgundy sneaker', 'sitterB')):
        r = C.by_name[root_name]
        pants, shoes = SITTER_PARTS[name]
        def pts(prefix):
            return np.vstack([np.vstack([p[2] for p in C.primitives(i, world(C, i))]) for i, n, W in C.parts(r) if n.startswith(prefix)])
        T = pts(pants); lo_, hi_ = T[:, 1].min(), T[:, 1].max()
        thighs = T[T[:, 1] > lo_ + (hi_ - lo_) * 0.7]
        face = pts(shoes).mean(0) - thighs.mean(0); face[1] = 0          # the body faces where the feet are (the head may be turned)
        M = seated_transform(C, r, face)
        e.node(name, matrix=M @ world(C, r) @ np.linalg.inv(node_matrix(C.nodes[r])), children=[e.copy(C, r, 'C')], root=True)
    # walkers 03 / 06 / 07: the user's walking file (each has its own in-place walk clip, forward = local -Z)
    W = Source(os.path.join(src_dir, 'park-C-seven-walk.glb'))
    for root_name, name in (('03 | Walking - copper ponytail and moss knit', 'walkerA'),
                            ('06 | Walking - ivory hoodie and indigo jeans', 'walkerB'),
                            ('07 | Walking - coral jacket and coiled bun', 'walkerC')):
        r = W.by_name[root_name]; info = W.nodes[r].get('extras', {})
        face = world(W, r)[:3, :3] @ np.array([0.0, 0.0, -1.0]); face[1] = 0
        M, s = standing_transform(W, r, 2.2, face)
        e.node(name, matrix=M @ world(W, r) @ np.linalg.inv(node_matrix(W.nodes[r])), children=[e.copy(W, r, 'W')], root=True,
               extras={'walkClip': info.get('WalkClip'), 'walkSpeed': float(info.get('WalkingSpeedMetersPerSecond', 0.9)) * s,
                       'walkLoop': float(info.get('WalkLoopSeconds', 1.12))})
        print(' ', name, 'scale %.2f' % s, 'speed %.2f m/s' % (0.9 * s), info.get('WalkClip'))
        snap_shoes(W, r, e)
    e.j['animations'] = [a for a in e.j['animations'] if a['name'] != 'Walk']        # the group clip (all three at once): not needed
    r = Y.by_name['08 | Seated - silver hair and teal cardigan']
    M = seated_transform(Y, r, body_axis(Y, r, body_direction_from_legs_seated(Y, 'C08')))
    e.node('sitterC', matrix=M @ world(Y, r) @ np.linalg.inv(node_matrix(Y.nodes[r])), children=[e.copy(Y, r, 'Y')], root=True)
    optimize(e, 'people', moving_names=('.L.UpperLeg', '.L.LowerLeg', '.R.UpperLeg', '.R.LowerLeg', '.L.UpperArm', '.L.LowerArm', '.R.UpperArm', '.R.LowerArm'))
    repack(e, out, 'people')


def snap_shoes(src, root, e):
    """Some shoes are modelled a little to the side of their ankle (06 / 07: the right shoe sits under the left leg).
    The shoe mesh is moved sideways (only) so it sits under its ankle pivot; the walk clip is not touched."""
    Rinv = np.linalg.inv(world(src, root))
    tag = [n for n in src.by_name if n.endswith('.L.Shoe') and src.by_name[n] in _subtree(src, root)][0].split('.')[0]
    for side in 'LR':
        name = f'{tag}.{side}.Shoe'; i = src.by_name[name]; Wm = world(src, i)
        P = np.vstack([p[2] for p in src.primitives(i, Wm)]); Q = (Rinv[:3, :3] @ P.T).T + Rinv[:3, 3]
        pivot = (Rinv @ Wm)[:3, 3]
        dx = pivot[0] - Q[:, 0].mean()                     # sideways = the character's local x (its forward is -z)
        if abs(dx) < 0.03: continue
        local = np.linalg.inv((Rinv @ Wm)[:3, :3]) @ np.array([dx, 0.0, 0.0])
        k = next(n for n, nd in enumerate(e.j['nodes']) if nd and nd.get('name') == name)
        mesh = e.j['nodes'][k].pop('mesh')
        e.j['nodes'].append({'name': f'{name}.Snapped', 'mesh': mesh, 'translation': [float(v) for v in local]})
        e.j['nodes'][k].setdefault('children', []).append(len(e.j['nodes']) - 1)
        print('   ', name, 'moved %.2f sideways' % dx)


def _subtree(src, root):
    out = []; stack = [root]
    while stack:
        i = stack.pop(); out.append(i); stack += src.nodes[i].get('children', [])
    return set(out)


SITTER_PARTS = {'sitterA': ('Olive-green trousers', 'Olive leather flats'), 'sitterB': ('Slate gray seated jeans', 'Burgundy canvas sneakers')}


def body_axis(src, root, hint):
    """The character's own front axis (its root's local x), turned to the side `hint` points to.
    The jointed models are built facing their local +x / -x; the head may be turned and the feet apart."""
    x = world(src, root)[:3, 0].copy(); x[1] = 0
    return x if x @ hint > 0 else -x


def body_direction_from_legs_seated(src, tag):
    """Seated: the knees point forward (lower legs hang in front of the hips)."""
    hip = world(src, src.by_name[f'{tag}.Bottom'])[:3, 3]
    knees = (world(src, src.by_name[f'{tag}.L.LowerLeg'])[:3, 3] + world(src, src.by_name[f'{tag}.R.LowerLeg'])[:3, 3]) / 2
    v = knees - hip; v[1] = 0
    return v



# ================================================================== step 1 of the lag work: fewer draws, same look
def _mat4(n):
    return node_matrix(n)


def optimize(e, tag, moving_names=(), keep_textures=True):
    """Merge the meshes of every rigid group into few primitives:
    - a group is a node that moves on its own (animated, named in moving_names, a skinned mesh, a scene root)
      plus all mesh nodes under it that do not move on their own
    - plain-colour materials of a group become ONE primitive using a tiny palette texture (exact colours)
    - textured materials are kept, merged per material
    The look does not change; the number of draws (and of shaders) drops a lot."""
    from import_models import accessor
    from PIL import Image
    import io
    J = e.j; nodes = J['nodes']; BIN = e.bin
    par = {c: k for k, n in enumerate(nodes) for c in n.get('children', [])}
    names = {i: n.get('name', '') for i, n in enumerate(nodes)}
    moving = set(J['scenes'][0]['nodes'])
    for a in J.get('animations', []):
        for c in a['channels']: moving.add(c['target']['node'])
    for i, n in enumerate(nodes):
        if any(names[i] == m or names[i].endswith(m) for m in moving_names): moving.add(i)
        if 'skin' in n: moving.add(i)
    for s in J.get('skins', []): moving.update(s['joints'])
    def wm(i):
        chain = []; k = i
        while k is not None: chain.append(k); k = par.get(k)
        M = np.eye(4)
        for k in reversed(chain): M = M @ _mat4(nodes[k])
        return M
    def group_of(i):
        if 'skin' in nodes[i]: return i
        k = i
        while k not in moving: k = par[k]
        return k
    groups = {}
    for i, n in enumerate(nodes):
        if 'mesh' in n: groups.setdefault(group_of(i), []).append(i)

    # palette of plain colours used in the file
    def is_textured(m): return 'baseColorTexture' in m.get('pbrMetallicRoughness', {})
    colours = []
    def colour_index(m):
        c = m.get('pbrMetallicRoughness', {}).get('baseColorFactor', [1, 1, 1, 1])[:3]
        srgb = tuple(int(round(255 * (12.92 * v if v <= 0.0031308 else 1.055 * v ** (1 / 2.4) - 0.055))) for v in np.clip(c, 0, 1))
        if srgb not in colours: colours.append(srgb)
        return colours.index(srgb)
    plan = []                                              # (group root, list of (node, prim))
    for g, members in groups.items():
        plan.append((g, [(i, p) for i in members for p in J['meshes'][nodes[i]['mesh']]['primitives']]))
        for i, p in plan[-1][1]:
            m = J['materials'][p['material']]
            if not is_textured(m): colour_index(m)
    cols = 16; rows = max(1, (len(colours) + cols - 1) // cols)
    img = Image.new('RGB', (cols, rows), (255, 0, 255))
    for k, c in enumerate(colours): img.putpixel((k % cols, k // cols), c)
    buf = io.BytesIO(); img.save(buf, 'PNG'); png = buf.getvalue()

    new_bin = bytearray(BIN)
    def add_view(data):
        while len(new_bin) % 4: new_bin.append(0)
        J['bufferViews'].append({'buffer': 0, 'byteOffset': len(new_bin), 'byteLength': len(data)}); new_bin.extend(data)
        return len(J['bufferViews']) - 1
    def add_acc(arr, kind, target=None, normalized=False):
        arr = np.ascontiguousarray(arr)
        v = add_view(arr.tobytes())
        if target: J['bufferViews'][v]['target'] = target
        ct = {np.dtype(np.float32): 5126, np.dtype(np.uint32): 5125, np.dtype(np.uint16): 5123, np.dtype(np.uint8): 5121}[arr.dtype]
        a = {'bufferView': v, 'componentType': ct, 'count': int(arr.shape[0]), 'type': kind}
        if kind == 'VEC3': a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        if normalized: a['normalized'] = True
        J['accessors'].append(a); return len(J['accessors']) - 1
    J.setdefault('images', []).append({'bufferView': add_view(png), 'mimeType': 'image/png', 'name': f'{tag} palette'})
    J.setdefault('samplers', []).append({'magFilter': 9728, 'minFilter': 9728, 'wrapS': 33071, 'wrapT': 33071})
    J.setdefault('textures', []).append({'sampler': len(J['samplers']) - 1, 'source': len(J['images']) - 1})
    J['materials'].append({'name': f'yg {tag} palette', 'doubleSided': True,
                           'pbrMetallicRoughness': {'baseColorTexture': {'index': len(J['textures']) - 1}, 'metallicFactor': 0.0, 'roughnessFactor': 1.0}})
    palette_mat = len(J['materials']) - 1
    def read(i): return accessor(J, BIN, i)

    draws_before = sum(len(J['meshes'][nodes[i]['mesh']]['primitives']) for ms in groups.values() for i in ms)
    draws_after = 0
    for g, items in plan:
        skinned = 'skin' in nodes[g]
        Wg_inv = np.linalg.inv(wm(g)) if not skinned else None
        buckets = {}                                       # key: 'palette' or material index
        for i, p in items:
            m = J['materials'][p['material']]
            P = read(p['attributes']['POSITION']).astype(np.float64)
            N = read(p['attributes']['NORMAL']).astype(np.float64) if 'NORMAL' in p['attributes'] else np.zeros_like(P)
            I = read(p['indices']).ravel().astype(np.uint32) if 'indices' in p else np.arange(len(P), dtype=np.uint32)
            if not skinned and i != g:                     # into the group root's frame
                T = Wg_inv @ wm(i)
                P = (T[:3, :3] @ P.T).T + T[:3, 3]
                N = (np.linalg.inv(T[:3, :3]).T @ N.T).T; N /= np.maximum(np.linalg.norm(N, axis=1, keepdims=True), 1e-9)
                if np.linalg.det(T[:3, :3]) < 0: I = I.reshape(-1, 3)[:, ::-1].ravel()
            extra = {}
            if skinned:
                extra['JOINTS_0'] = read(p['attributes']['JOINTS_0']); extra['WEIGHTS_0'] = read(p['attributes']['WEIGHTS_0'])
            if is_textured(m) and keep_textures:
                key = p['material']; tc = m['pbrMetallicRoughness']['baseColorTexture'].get('texCoord', 0)
                extra['TEXCOORD_0'] = read(p['attributes'][f'TEXCOORD_{tc}']).astype(np.float32)
            else:
                key = 'palette'; k = colour_index(m)
                extra['TEXCOORD_0'] = np.tile(np.array([(k % cols + 0.5) / cols, (k // cols + 0.5) / rows], np.float32), (len(P), 1))
            b = buckets.setdefault(key, {'P': [], 'N': [], 'I': [], 'X': {}, 'n': 0})
            b['P'].append(P); b['N'].append(N); b['I'].append(I + b['n']); b['n'] += len(P)
            for k2, v in extra.items(): b['X'].setdefault(k2, []).append(v)
        prims = []
        for key, b in buckets.items():
            attrs = {'POSITION': add_acc(np.vstack(b['P']).astype(np.float32), 'VEC3', 34962),
                     'NORMAL': add_acc(np.vstack(b['N']).astype(np.float32), 'VEC3', 34962),
                     'TEXCOORD_0': add_acc(np.vstack(b['X']['TEXCOORD_0']).astype(np.float32), 'VEC2', 34962)}
            if skinned:
                jt = np.vstack(b['X']['JOINTS_0']); wt = np.vstack(b['X']['WEIGHTS_0']).astype(np.float32)
                if wt.max() > 1.5: wt = wt / (255.0 if wt.max() <= 255 else 65535.0)
                attrs['JOINTS_0'] = add_acc(jt.astype(np.uint16), 'VEC4', 34962); attrs['WEIGHTS_0'] = add_acc(wt, 'VEC4', 34962)
            I = np.concatenate(b['I']); I = I.astype(np.uint16) if b['n'] < 65535 else I.astype(np.uint32)
            prims.append({'attributes': attrs, 'indices': add_acc(I, 'SCALAR', 34963), 'material': palette_mat if key == 'palette' else key})
        draws_after += len(prims)
        for i, _ in items: nodes[i].pop('mesh', None)
        J['meshes'].append({'name': f'{names[g]} merged', 'primitives': prims})
        nodes[g]['mesh'] = len(J['meshes']) - 1
    e.bin = new_bin
    print(f'  {tag}: draws {draws_before} -> {draws_after}, palette colours {len(colours)}')


def repack(e, path, tag):
    """Write e, then copy it again keeping only what is still used (drops the unmerged meshes)."""
    tmp = path + '.tmp.glb'; e.save(tmp)
    src = Source(tmp); out = Extract()
    for r in src.j['scenes'][0]['nodes']:
        out.j['scenes'][0]['nodes'].append(out.copy(src, r, tag, rename=False))
    out.save(path); os.remove(tmp)


if __name__ == '__main__':
    d, repo = sys.argv[1], sys.argv[2]
    os.makedirs(os.path.join(repo, 'static/people'), exist_ok=True)
    if '--people-only' not in sys.argv:
        build_vehicle(d, os.path.join(repo, 'static/vehicle/default.glb'))
    if '--vehicle-only' not in sys.argv:
        build_people(d, os.path.join(repo, 'static/people/people.glb'))
