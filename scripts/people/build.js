/**
 * Builds static/people/people.glb: the six people of the park, each one skinned mesh with a small skeleton.
 *
 * - heads: hair, ears and skull of the original models (people-backup / previous people.glb), turned to look straight
 *   ahead, with new eyes, brows, nose, mouth (the old ones were crooked, broken or missing) and new glasses
 * - bodies: smooth new ones in the original colours (torso, hips, legs, arms, hands, shoes)
 *
 * Space: +x forward, +y up, +z the person's right, ground at y = 0, standing, arms down.
 * Runs in a page (see build.py), exports with GLTFExporter.
 */
import * as THREE from 'three'

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const lerp = (a, b, t) => a + (b - a) * t

/** Colours of all the people, one pixel each */
export class Palette
{
    constructor() { this.list = [] }
    uv(hex)
    {
        let i = this.list.indexOf(hex)
        if(i < 0) { i = this.list.length; this.list.push(hex) }
        return [ (i % 16 + 0.5) / 16, (Math.floor(i / 16) + 0.5) / 16 ]
    }
    texture()
    {
        const canvas = document.createElement('canvas')
        canvas.width = canvas.height = 64                       // 4 x 4 pixels a colour
        const context = canvas.getContext('2d')
        this.list.forEach((hex, i) => { context.fillStyle = hex; context.fillRect(i % 16 * 4, Math.floor(i / 16) * 4, 4, 4) })
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.flipY = false
        texture.magFilter = texture.minFilter = THREE.NearestFilter
        texture.generateMipmaps = false
        return texture
    }
}

export const BONES = [
    [ 'hips', null ], [ 'chest', 'hips' ], [ 'head', 'chest' ],
    [ 'armL', 'chest' ], [ 'foreL', 'armL' ], [ 'handL', 'foreL' ],
    [ 'armR', 'chest' ], [ 'foreR', 'armR' ], [ 'handR', 'foreR' ],
    [ 'thighL', 'hips' ], [ 'shinL', 'thighL' ], [ 'footL', 'shinL' ],
    [ 'thighR', 'hips' ], [ 'shinR', 'thighR' ], [ 'footR', 'shinR' ],
]

class Builder
{
    constructor(palette) { this.palette = palette; this.position = []; this.normal = []; this.uv = []; this.joints = []; this.weights = []; this.index = [] }

    vertex(p, n, hex, weights)
    {
        this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.uv.push(...this.palette.uv(hex))
        const list = Object.entries(weights).filter((e) => e[1] > 0.004).sort((a, b) => b[1] - a[1]).slice(0, 4)
        const sum = list.reduce((s, e) => s + e[1], 0)
        for(let k = 0; k < 4; k++)
        {
            this.joints.push(list[k] ? BONES.findIndex((b) => b[0] === list[k][0]) : 0)
            this.weights.push(list[k] ? list[k][1] / sum : 0)
        }
        return this.position.length / 3 - 1
    }

    /**
     * Smooth tube through rings { y, x, z, rx, rz, w: { bone: weight }, sq } - first and last ring closed when small.
     * surface: (p) => normal, moves the point onto a common surface. weigh: (p, w) => weights by place
     * color: hex or (angle: 0 = front, + = right side; ring segment; y) => hex
     */
    loft(rings, color, { segments = 20, sub = 4, matrix = null, shape = null, surface = null, weigh = null } = {})
    {
        const fine = []
        const at = (i, key) => rings[Math.min(rings.length - 1, Math.max(0, i))][key] ?? 0
        const spline = (i, t, key) =>
        {
            const [ a, b, c, d ] = [ at(i - 1, key), at(i, key), at(i + 1, key), at(i + 2, key) ]
            const value = 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
            return key[0] === 'r' ? Math.max(0, Math.min(Math.max(b, c) * 1.06, value)) : value
        }
        for(let i = 0; i < rings.length - 1; i++)
            for(let k = 0; k < sub; k++)
            {
                const t = k / sub
                const w = {}
                for(const [ name, value ] of Object.entries(rings[i].w)) w[name] = (w[name] ?? 0) + value * (1 - t)
                for(const [ name, value ] of Object.entries(rings[i + 1].w)) w[name] = (w[name] ?? 0) + value * t
                fine.push({ y: lerp(rings[i].y, rings[i + 1].y, t), x: spline(i, t, 'x'), z: spline(i, t, 'z'), rx: spline(i, t, 'rx'), rz: spline(i, t, 'rz'), w, i })
            }
        const last = rings.at(-1)
        fine.push({ y: last.y, x: last.x ?? 0, z: last.z ?? 0, rx: last.rx, rz: last.rz, w: last.w, i: rings.length - 2 })

        const point = (r, k) =>
        {
            const ring = fine[Math.min(fine.length - 1, Math.max(0, r))]
            const angle = k / segments * Math.PI * 2
            const p = new THREE.Vector3(ring.x + Math.cos(angle) * ring.rx, ring.y, ring.z + Math.sin(angle) * ring.rz)
            if(shape) shape(p, ring, angle)
            return p
        }
        const down = fine.at(-1).y < fine[0].y
        const grid = fine.map((ring, r) => Array.from({ length: segments + 1 }, (_, k) =>
        {
            const p = point(r, k)
            const around = point(r, k + 0.5).sub(point(r, k - 0.5))
            const along = point(r + 1, k).sub(point(r - 1, k))
            let n = around.clone().cross(along).multiplyScalar(down ? - 1 : 1).negate()
            if(n.lengthSq() < 1e-12) n.set(0, (r < fine.length / 2) === down ? 1 : - 1, 0)
            n.normalize()
            if(surface) n = surface(p, n)
            if(matrix) { p.applyMatrix4(matrix); n.transformDirection(matrix) }
            return { p, n }
        }))

        const cache = new Map()
        const put = (r, k, hex) =>
        {
            const key = `${r},${k},${hex}`
            if(!cache.has(key)) cache.set(key, this.vertex(grid[r][k].p, grid[r][k].n, hex, weigh ? weigh(grid[r][k].p, fine[r].w) : fine[r].w))
            return cache.get(key)
        }
        for(let r = 0; r < fine.length - 1; r++)
            for(let k = 0; k < segments; k++)
            {
                let angle = (k + 0.5) / segments * Math.PI * 2
                if(angle > Math.PI) angle -= Math.PI * 2
                const hex = typeof color === 'string' ? color : color(angle, fine[r].i, (fine[r].y + fine[r + 1].y) / 2)
                const [ a, b, c, d ] = [ put(r, k, hex), put(r, k + 1, hex), put(r + 1, k + 1, hex), put(r + 1, k, hex) ]
                down ? this.index.push(a, b, c, a, c, d) : this.index.push(a, c, b, a, d, c)
            }
    }

    // Tube of constant radius along points, one bone
    tube(points, radius, hex, w, segments = 8)
    {
        const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)))
        this.geometry(new THREE.TubeGeometry(curve, Math.max(6, points.length * 5), radius, segments), hex, w)
        for(const p of [ points[0], points.at(-1) ])
            this.geometry(new THREE.SphereGeometry(radius, segments, 6).translate(...p), hex, w)
    }

    geometry(geometry, hex, w)
    {
        const { position, normal } = geometry.attributes
        const start = this.position.length / 3
        for(let i = 0; i < position.count; i++)
            this.vertex(new THREE.Vector3().fromBufferAttribute(position, i), new THREE.Vector3().fromBufferAttribute(normal, i).normalize(), typeof hex === 'string' ? hex : hex(i), w)
        const index = geometry.index ? [ ...geometry.index.array ] : Array.from({ length: position.count }, (_, i) => i)
        this.index.push(...index.map((i) => i + start))
    }

    build(material, pivots)
    {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joints, 4))
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4))
        geometry.setIndex(this.index)
        const root = new THREE.Group()
        const bones = {}
        for(const [ name, parent ] of BONES)
        {
            const bone = new THREE.Bone()
            bone.name = name
            bone.position.fromArray(pivots[name])
            if(parent) bone.position.sub(new THREE.Vector3().fromArray(pivots[parent]))
            ;(parent ? bones[parent] : root).add(bone)
            bones[name] = bone
        }
        root.updateMatrixWorld(true)
        const mesh = new THREE.SkinnedMesh(geometry, material)
        root.add(mesh)
        mesh.bind(new THREE.Skeleton(BONES.map(([ name ]) => bones[name])), new THREE.Matrix4())
        return { root, mesh }
    }
}

/* ------------------------------------------------------------------ heads */

// Connected pieces of the original head, with their colour
function getPieces(source)
{
    source.updateMatrixWorld(true)
    const pieces = []
    const images = new Map()
    const read = (map) =>
    {
        if(!images.has(map))
        {
            const canvas = document.createElement('canvas')
            canvas.width = map.image.width; canvas.height = map.image.height
            const context = canvas.getContext('2d'); context.drawImage(map.image, 0, 0)
            images.set(map, context.getImageData(0, 0, canvas.width, canvas.height))
        }
        return images.get(map)
    }
    source.traverse((mesh) =>
    {
        if(!mesh.isMesh) return
        const { position, normal, uv } = mesh.geometry.attributes
        const n = position.count
        const parent = Int32Array.from({ length: n }, (_, i) => i)
        const find = (i) => { while(parent[i] !== i) i = parent[i] = parent[parent[i]]; return i }
        const points = [], normals = [], same = new Map()
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld)
        for(let i = 0; i < n; i++)
        {
            const p = new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld)
            points.push(p); normals.push(new THREE.Vector3().fromBufferAttribute(normal, i).applyMatrix3(normalMatrix).normalize())
            const key = `${Math.round(p.x * 2000)},${Math.round(p.y * 2000)},${Math.round(p.z * 2000)}`
            if(same.has(key)) parent[find(i)] = find(same.get(key)); else same.set(key, i)
        }
        const index = mesh.geometry.index.array
        for(let i = 0; i < index.length; i += 3) { const a = find(index[i]); parent[find(index[i + 1])] = a; parent[find(index[i + 2])] = find(a) }
        const image = read(mesh.material.map)
        const hex = (i) =>
        {
            const x = Math.min(image.width - 1, Math.floor(((uv.getX(i) % 1) + 1) % 1 * image.width)), y = Math.min(image.height - 1, Math.floor(((uv.getY(i) % 1) + 1) % 1 * image.height))
            return '#' + [ 0, 1, 2 ].map((k) => image.data[(y * image.width + x) * 4 + k].toString(16).padStart(2, '0')).join('')
        }
        const groups = new Map()
        const local = new Map()
        for(let i = 0; i < n; i++)
        {
            const r = find(i)
            if(!groups.has(r)) groups.set(r, { hex: hex(i), points: [], normals: [], index: [], box: new THREE.Box3() })
            const g = groups.get(r)
            local.set(i, g.points.length); g.points.push(points[i]); g.normals.push(normals[i]); g.box.expandByPoint(points[i])
        }
        for(let i = 0; i < index.length; i += 3)
            groups.get(find(index[i])).index.push(local.get(index[i]), local.get(index[i + 1]), local.get(index[i + 2]))
        for(const g of groups.values()) { g.size = g.box.getSize(new THREE.Vector3()); g.center = g.box.getCenter(new THREE.Vector3()); pieces.push(g) }
    })
    return pieces
}

const EYES = [ '#37231c', '#302017' ]

export function addHead(builder, source, options, center, log)
{
    const origin = new THREE.Vector3(...center)
    let pieces = getPieces(source).filter((p) => p.box.max.y > options.headFrom && p.box.min.y > options.headAbove)
    const skin = pieces.filter((p) => p.hex === options.skin).sort((a, b) => b.points.length - a.points.length)
    const skull = skin[0]
    const c = skull.center.clone()
    const biggest = (p) => Math.max(p.size.x, p.size.y, p.size.z)

    // Which way the old face looks: from its two eyes
    const eyes = pieces.filter((p) => EYES.includes(p.hex) && biggest(p) < 0.09 && p.points.length > 25)
    log(`${options.name}: ${pieces.length} pieces, eyes ${eyes.length}, skull ${skull.size.toArray().map((v) => v.toFixed(2))}`)
    const middle = eyes[0].center.clone().add(eyes[1].center).multiplyScalar(0.5).sub(c)
    const flat = middle.clone().setY(0).normalize()
    const right = eyes[1].center.clone().sub(eyes[0].center).normalize()
    if(right.dot(flat.clone().cross(new THREE.Vector3(0, 1, 0))) < 0) right.negate()
    const forward = flat.addScaledVector(right, - flat.dot(right)).normalize()
    const up = right.clone().cross(forward)
    const turn = new THREE.Matrix4().makeBasis(forward, up, right).invert()

    for(const p of pieces)
    {
        p.points = p.points.map((v) => v.clone().sub(c).applyMatrix4(turn))
        p.normals = p.normals.map((v) => v.clone().transformDirection(turn))
        p.box = new THREE.Box3().setFromPoints(p.points); p.center = p.box.getCenter(new THREE.Vector3()); p.size = p.box.getSize(new THREE.Vector3())
    }

    // Without the old features: everything small on the front of the face, and the old glasses
    const front = (p) => p.center.x > 0.1 && Math.abs(p.center.z) < 0.17 && p.center.y > - 0.17 && p.center.y < 0.125
    const neck = (p) => p.hex === options.skin && p.center.y < - 0.16
    pieces = pieces.filter((p) => p === skull || !neck(p) && !(front(p) && biggest(p) < 0.13) && !(options.glasses && p.hex === options.glasses))

    // The scalp goes a little under the hair (it was showing through)
    for(const v of skull.points)
        v.multiplyScalar(1 - 0.06 * smooth(0.12, 0.17, v.y) - 0.05 * smooth(0.02, - 0.06, v.x) * smooth(- 0.1, 0.02, v.y))

    const geometryOf = (p) =>
    {
        const g = new THREE.BufferGeometry().setFromPoints(p.points)
        g.setAttribute('normal', new THREE.Float32BufferAttribute(p.normals.flatMap((v) => v.toArray()), 3))
        g.setIndex(p.index)
        return g
    }
    const place = (g) => g.translate(...center)
    const w = { head: 1 }
    for(const p of pieces) builder.geometry(place(geometryOf(p)), p.hex, w)

    // New face, laid on the skull
    const target = new THREE.Mesh(geometryOf(skull), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }))
    const ray = new THREE.Raycaster()
    const surface = (yaw, height, lift = 0) =>
    {
        const d = new THREE.Vector3(Math.cos(yaw), 0, Math.sin(yaw))
        ray.set(d.clone().multiplyScalar(1).setY(height), d.clone().negate())
        const hit = ray.intersectObject(target)[0]
        const p = hit ? hit.point : d.clone().multiplyScalar(0.2).setY(height)
        // Direction of the round head rather than of the (faceted) triangle
        const n = new THREE.Vector3(p.x, p.y * 0.9, p.z).normalize()
        return { p: p.clone().addScaledVector(n, lift), n }
    }
    const lay = (g, { p, n }) => place(g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), n)).translate(p.x, p.y, p.z))
    const line = (points, radius, hex) => builder.tube(points.map(([ yaw, height ]) => surface(yaw, height, radius * 0.25).p.add(origin).toArray()), radius, hex, w, 7)

    const eyeYaw = 0.37, eyeY = - 0.012
    for(const side of [ - 1, 1 ])
    {
        const spot = surface(side * eyeYaw, eyeY)
        builder.geometry(lay(new THREE.SphereGeometry(1, 16, 12).scale(0.012, 0.031, 0.0215), spot), '#33211b', w)
        const glint = surface(side * eyeYaw - 0.03, eyeY + 0.012, 0.0105)
        builder.geometry(lay(new THREE.SphereGeometry(1, 8, 6).scale(0.003, 0.0075, 0.0065), glint), '#fff7ea', w)
        line([ [ side * (eyeYaw - 0.13), eyeY + 0.062 ], [ side * (eyeYaw + 0.01), eyeY + 0.072 ], [ side * (eyeYaw + 0.14), eyeY + 0.058 ] ], 0.0062, options.brow)
        const cheek = surface(side * 0.62, - 0.075, - 0.0035)
        builder.geometry(lay(new THREE.SphereGeometry(1, 14, 8).scale(0.0065, 0.021, 0.031), cheek), options.blush, w)
    }
    builder.geometry(lay(new THREE.SphereGeometry(1, 14, 10).scale(0.02, 0.019, 0.022), surface(0, - 0.052, 0.004)), options.nose ?? options.skin, w)
    line([ [ - 0.17, - 0.098 ], [ - 0.09, - 0.112 ], [ 0, - 0.117 ], [ 0.09, - 0.112 ], [ 0.17, - 0.098 ] ], 0.0052, options.lips)

    if(options.glasses)
    {
        const frames = [ - 1, 1 ].map((side) => surface(side * (eyeYaw + 0.005), eyeY - 0.004, 0.022))
        for(const frame of frames)
            builder.geometry(lay(new THREE.TorusGeometry(0.056, 0.006, 8, 26).rotateY(Math.PI / 2), frame), options.glasses, w)
        builder.tube([ [ - 0.12, 0.004 ], [ 0, 0.01 ], [ 0.12, 0.004 ] ].map(([ yaw, y ]) => surface(yaw, y, 0.02).p.add(origin).toArray()), 0.0055, options.glasses, w)
        for(const side of [ - 1, 1 ])
            builder.tube([ surface(side * (eyeYaw + 0.29), 0.004, 0.02), surface(side * 1.0, 0.012, 0.012), surface(side * 1.5, 0.02, 0.006) ].map((s) => s.p.add(origin).toArray()), 0.005, options.glasses, w)
    }
}

/* ------------------------------------------------------------------ bodies */

export function addBody(b, o)
{
    const d = o.legDrop ?? 0                                     // longer shins for the high park bench
    const hipZ = 0.09, armZ = o.shoulders ?? 0.198
    const kneeY = 0.55, ankleY = 0.1 - d
    const pivots = { hips: [ 0, 1.0, 0 ], chest: [ 0, 1.2, 0 ], head: [ 0, 1.71, 0 ] }
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
        Object.assign(pivots, {
            [`arm${side}`]: [ 0, 1.565, s * armZ ], [`fore${side}`]: [ 0, 1.32, s * (armZ + 0.012) ], [`hand${side}`]: [ 0, 1.085, s * (armZ + 0.016) ],
            [`thigh${side}`]: [ 0, 1.0, s * hipZ ], [`shin${side}`]: [ 0, kneeY, s * hipZ ], [`foot${side}`]: [ 0, ankleY, s * hipZ ],
        })

    const H = { hips: 1 }, C = { chest: 1 }
    const mix = (t) => ({ hips: 1 - t, chest: t })
    const wide = o.build === 'broad' ? 1.05 : 1

    // Hips and thighs: made as separate tubes, then laid on one common soft surface (no crease between them)
    const hipRings = [
        { y: 1.27, rx: 0.112, rz: 0.142, w: mix(0.3) }, { y: 1.2, rx: 0.124, rz: 0.156, w: mix(0.1) }, { y: 1.1, rx: 0.135, rz: 0.173, w: H },
        { y: 1.03, rx: 0.128, rz: 0.17, w: H }, { y: 0.97, rx: 0.12, rz: 0.152, w: H }, { y: 0.915, rx: 0.108, rz: 0.12, w: H }, { y: 0.875, rx: 0.086, rz: 0.08, w: H }, { y: 0.85, rx: 0.045, rz: 0.045, w: H }, { y: 0.84, rx: 0.002, rz: 0.002, w: H },
    ]
    const thighRings = [ [ 1.06, 0.075, 0.1, 0.07 ], [ 0.99, 0.085, 0.115, 0.084 ], [ 0.9, hipZ, 0.111, 0.088 ], [ 0.76, hipZ, 0.094, 0.083 ], [ 0.635, hipZ, 0.084, 0.077 ] ].map(([ y, z, rx, rz ]) => ({ y, z, rx, rz }))
    const outside = (rings, side, p) =>
    {
        const last = rings.length - 1
        const y = Math.min(rings[0].y, Math.max(rings[last].y, p.y))
        const i = Math.max(0, Math.min(last - 1, rings.findIndex((ring) => ring.y <= y) - 1))
        const at = (key) => lerp(rings[i][key] ?? 0, rings[i + 1][key] ?? 0, Math.min(1, Math.max(0, (rings[i].y - y) / (rings[i].y - rings[i + 1].y))))
        const rx = Math.max(0.004, at('rx')), rz = Math.max(0.004, at('rz'))
        return (Math.hypot(p.x / rx, (p.z - side * at('z')) / rz) - 1) * Math.min(rx, rz) + Math.abs(p.y - y)
    }
    const soft = (a, c, k) => { const h = Math.max(k - Math.abs(a - c), 0) / k; return Math.min(a, c) - h * h * k / 4 }
    const trousers = (p) => { const hip = outside(hipRings, 0, p); return Math.min(soft(hip, outside(thighRings, - 1, p), 0.055), soft(hip, outside(thighRings, 1, p), 0.055)) }
    const slope = (p) =>
    {
        const e = 0.004, q = p.clone(), d = (key) => { q.copy(p); q[key] += e; const a = trousers(q); q[key] -= 2 * e; return (a - trousers(q)) / (2 * e) }
        return new THREE.Vector3(d('x'), d('y'), d('z'))
    }
    const surface = (p, n) =>
    {
        if(p.y < 0.74 || p.y > 1.16) return n
        const fade = smooth(0.74, 0.8, p.y) * (1 - smooth(1.1, 1.16, p.y))
        const start = p.clone()
        for(let i = 0; i < 10; i++)
        {
            const g = slope(p).setY(0)                          // sideways only: the rings stay at their height
            if(g.lengthSq() < 1e-6) break
            p.addScaledVector(g, - 0.8 * trousers(p) / g.lengthSq())
        }
        if(p.distanceTo(start) > 0.14) p.copy(start)
        p.lerpVectors(start, p, fade)
        const g = slope(p)
        g.y *= 0.25                                              // cloth: no dark fold where the hips curve in
        return n.clone().lerp(g.normalize(), fade).normalize()
    }
    const weigh = (p, w) =>
    {
        if(p.y < 0.83 || p.y > 1.1) return w
        const leg = 1 - smooth(0.83, 1.08, p.y), right = smooth(- 0.025, 0.025, p.z)
        return { hips: 1 - leg, thighL: leg * (1 - right), thighR: leg * right }
    }
    b.loft(hipRings, o.pants, { segments: 36, sub: 6, surface, weigh })

    // Torso: front opening and stripes by colour
    const torsoColor = (angle, ring, y) =>
    {
        if(ring === 0 || y < 1.165) return o.open && Math.abs(angle) < 0.3 ? o.shirt : o.trim
        if(o.open && Math.abs(angle) < lerp(0.3, 0.56, smooth(1.3, 1.62, y))) return o.shirt
        if(o.stripe && Math.floor((y - 1.13) / 0.062) % 2 === 1) return o.stripe
        return o.top
    }
    b.loft([
        { y: 1.1, rx: 0.128, rz: 0.166, w: mix(0.02) }, { y: 1.112, rx: 0.15, rz: 0.188, w: mix(0.02) }, { y: 1.165, rx: 0.151, rz: 0.188, w: mix(0.1) },
        { y: 1.26, rx: 0.144, rz: 0.18 * wide, w: mix(0.5) }, { y: 1.4, rx: 0.137, rz: 0.173 * wide, w: mix(0.95) }, { y: 1.52, rx: 0.13, rz: 0.176 * wide, w: C },
        { y: 1.6, rx: 0.112, rz: 0.158 * wide, w: C }, { y: 1.655, rx: 0.086, rz: 0.108, w: C }, { y: 1.69, rx: 0.068, rz: 0.074, w: C }, { y: 1.7, rx: 0.05, rz: 0.05, w: C },
    ], torsoColor, { segments: 36, sub: 5 })

    // Neck and collar
    b.loft([ { y: 1.64, rx: 0.056, rz: 0.058, w: C }, { y: 1.7, rx: 0.054, rz: 0.056, w: { chest: 0.6, head: 0.4 } }, { y: 1.8, x: 0.01, rx: 0.06, rz: 0.06, w: { head: 1 } } ], o.skin, { segments: 16 })
    if(o.collar)
        b.loft([ { y: 1.66, rx: 0.07, rz: 0.076, w: C }, { y: 1.675, rx: 0.083, rz: 0.089, w: C }, { y: 1.705, rx: 0.081, rz: 0.086, w: C }, { y: 1.722, rx: 0.068, rz: 0.072, w: C }, { y: 1.7, rx: 0.058, rz: 0.06, w: C } ], o.collar, { segments: 22 })
    if(o.hood)
    {
        b.tube([ [ 0.095, 1.63, - 0.085 ], [ 0.03, 1.675, - 0.112 ], [ - 0.06, 1.68, - 0.1 ], [ - 0.12, 1.655, 0 ], [ - 0.06, 1.68, 0.1 ], [ 0.03, 1.675, 0.112 ], [ 0.095, 1.63, 0.085 ] ], 0.032, o.trim, C, 10)
        b.geometry(new THREE.SphereGeometry(1, 18, 12).scale(0.06, 0.105, 0.115).rotateZ(- 0.25).translate(- 0.125, 1.585, 0), o.trim, C)
        for(const s of [ - 1, 1 ]) b.tube([ [ 0.112, 1.615, s * 0.036 ], [ 0.142, 1.55, s * 0.034 ], [ 0.147, 1.47, s * 0.036 ] ], 0.005, '#f6ead0', C, 6)
    }
    if(o.open)
        for(const s of [ - 1, 1 ])
        {
            // Edges of the jacket: collar, lapel, down to the hem
            const edge = (y, extra = 0) => { const a = lerp(0.34, 0.62, smooth(1.3, 1.62, y)); const t = smooth(1.52, 1.66, y); return [ Math.cos(a) * lerp(0.146, 0.09, t) + extra, y, s * Math.sin(a) * lerp(0.184, 0.115, t) ] }
            b.tube([ [ - 0.055, 1.69, s * 0.07 ], [ 0.03, 1.69, s * 0.088 ], edge(1.63, 0.012), edge(1.54, 0.006), edge(1.42, 0.002), edge(1.28, 0.004), edge(1.13, 0.006) ], 0.016, o.trim, C, 8)
        }
    if(o.buttons)
        for(const y of [ 1.24, 1.33, 1.42 ])
            b.geometry(new THREE.SphereGeometry(0.011, 10, 8).scale(0.6, 1, 1).translate(0.142, y, 0.085), o.buttons, mix(smooth(1.12, 1.4, y)))

    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        const T = `thigh${side}`, S = `shin${side}`, F = `foot${side}`, A = `arm${side}`, E = `fore${side}`, N = `hand${side}`

        // Leg: starts inside the hips, bends smoothly at the knee
        const hem = 0.155 - d
        const shinAt = (t) => lerp(kneeY, hem, t)
        b.loft([
            { y: 1.06, z: s * 0.075, rx: 0.108, rz: 0.075, w: { hips: 0.75, [T]: 0.25 } }, { y: 0.99, z: s * 0.087, rx: 0.121, rz: 0.09, w: { hips: 0.45, [T]: 0.55 } },
            { y: 0.9, z: s * hipZ, rx: 0.113, rz: 0.091, w: { hips: 0.1, [T]: 0.9 } }, { y: 0.76, z: s * hipZ, rx: 0.094, rz: 0.083, w: { [T]: 1 } },
            { y: 0.635, z: s * hipZ, rx: 0.084, rz: 0.077, w: { [T]: 0.85, [S]: 0.15 } }, { y: kneeY, z: s * hipZ, x: 0.004, rx: 0.082, rz: 0.075, w: { [T]: 0.5, [S]: 0.5 } },
            { y: 0.465, z: s * hipZ, rx: 0.079, rz: 0.073, w: { [T]: 0.15, [S]: 0.85 } }, { y: shinAt(0.6), z: s * hipZ, rx: 0.074, rz: 0.071, w: { [S]: 1 } },
            { y: hem + 0.055, z: s * hipZ, rx: 0.07, rz: 0.068, w: { [S]: 1 } }, { y: hem + 0.052, z: s * hipZ, rx: 0.076, rz: 0.074, w: { [S]: 1 } },
            { y: hem + 0.004, z: s * hipZ, rx: 0.076, rz: 0.074, w: { [S]: 1 } }, { y: hem, z: s * hipZ, rx: 0.066, rz: 0.064, w: { [S]: 1 } }, { y: hem + 0.03, z: s * hipZ, rx: 0.04, rz: 0.04, w: { [S]: 1 } },
        ], (angle, ring) => ring >= 8 ? o.cuff : o.pants, { segments: 24, sub: 5, surface, weigh })

        // Ankle (or sock) and shoe
        b.loft([ { y: hem + 0.06, z: s * hipZ, rx: 0.045, rz: 0.043, w: { [S]: 1 } }, { y: hem - 0.02, z: s * hipZ, rx: 0.044, rz: 0.042, w: { [S]: 0.7, [F]: 0.3 } }, { y: 0.055 - d, z: s * hipZ, rx: 0.046, rz: 0.044, w: { [F]: 1 } } ], o.sock ?? o.skin, { segments: 14 })
        const along = new THREE.Matrix4().makeBasis(new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, - 1)).setPosition(0, - d, s * hipZ)
        const W = { [F]: 1 }
        const flat = (level) => (p) => { p.x = Math.max(level, p.x) }
        b.loft([
            { y: - 0.088, x: 0.05, rx: 0.002, rz: 0.002, w: W }, { y: - 0.08, x: 0.055, rx: 0.035, rz: 0.035, w: W }, { y: - 0.04, x: 0.055, rx: 0.062, rz: 0.056, w: W }, { y: 0.03, x: 0.05, rx: 0.066, rz: 0.06, w: W },
            { y: 0.1, x: 0.038, rx: 0.056, rz: 0.067, w: W }, { y: 0.165, x: 0.032, rx: 0.046, rz: 0.066, w: W }, { y: 0.2, x: 0.03, rx: 0.03, rz: 0.045, w: W }, { y: 0.21, x: 0.03, rx: 0.002, rz: 0.002, w: W },
        ], (angle, ring) => ring >= 5 && o.toe ? o.toe : o.shoe, { segments: 20, matrix: along, shape: flat(0.02) })
        b.loft([
            { y: - 0.093, x: 0.015, rx: 0.002, rz: 0.002, w: W }, { y: - 0.09, x: 0.015, rx: 0.015, rz: 0.035, w: W }, { y: - 0.045, x: 0.015, rx: 0.015, rz: 0.06, w: W }, { y: 0.03, x: 0.015, rx: 0.015, rz: 0.062, w: W },
            { y: 0.1, x: 0.015, rx: 0.015, rz: 0.071, w: W }, { y: 0.17, x: 0.015, rx: 0.015, rz: 0.069, w: W }, { y: 0.212, x: 0.015, rx: 0.015, rz: 0.045, w: W }, { y: 0.218, x: 0.015, rx: 0.002, rz: 0.002, w: W },
        ], o.sole, { segments: 18, sub: 3, matrix: along })
        for(const x of [ 0.05, 0.085, 0.12 ])
            if(o.lace) b.tube([ [ x, 0.108 - (x - 0.05) * 0.25 - d, s * hipZ - 0.026 ], [ x + 0.004, 0.115 - (x - 0.05) * 0.25 - d, s * hipZ ], [ x, 0.108 - (x - 0.05) * 0.25 - d, s * hipZ + 0.026 ] ], 0.0045, o.lace, W, 6)

        // Arm: round shoulder, smooth elbow, cuff
        const z = (t) => s * (armZ + 0.016 * t)
        b.loft([
            { y: 1.632, z: s * (armZ - 0.02), rx: 0.002, rz: 0.002, w: { chest: 0.4, [A]: 0.6 } }, { y: 1.622, z: s * (armZ - 0.016), rx: 0.042, rz: 0.036, w: { chest: 0.35, [A]: 0.65 } }, { y: 1.585, z: s * (armZ - 0.006), rx: 0.069, rz: 0.058, w: { chest: 0.2, [A]: 0.8 } },
            { y: 1.52, z: z(0.1), rx: 0.073, rz: 0.062, w: { [A]: 1 } }, { y: 1.41, z: z(0.4), rx: 0.066, rz: 0.059, w: { [A]: 0.95, [E]: 0.05 } }, { y: 1.32, z: z(0.7), rx: 0.061, rz: 0.056, w: { [A]: 0.5, [E]: 0.5 } },
            { y: 1.23, z: z(0.9), rx: 0.057, rz: 0.053, w: { [A]: 0.05, [E]: 0.95 } }, { y: 1.15, z: z(1), rx: 0.052, rz: 0.049, w: { [E]: 1 } }, { y: 1.147, z: z(1), rx: 0.056, rz: 0.053, w: { [E]: 1 } },
            { y: 1.098, z: z(1), rx: 0.053, rz: 0.05, w: { [E]: 1 } }, { y: 1.092, z: z(1), rx: 0.04, rz: 0.037, w: { [E]: 1 } }, { y: 1.12, z: z(1), rx: 0.03, rz: 0.028, w: { [E]: 1 } },
        ], (angle, ring, y) => ring >= 7 ? o.trim : o.stripe && Math.floor((y - 1.13) / 0.062) % 2 === 1 ? o.stripe : o.top, { segments: 18 })

        // Hand: wrist, palm and four fingers held together and slightly curled, thumb in front; the palm looks at the thigh
        b.loft([
            { y: 1.13, z: z(1), rx: 0.029, rz: 0.026, w: { [E]: 1 } }, { y: 1.085, z: z(1), rx: 0.03, rz: 0.025, w: { [E]: 0.5, [N]: 0.5 } }, { y: 1.05, z: z(1), x: 0.002, rx: 0.041, rz: 0.026, w: { [N]: 1 } },
            { y: 1.01, z: z(1), x: 0.004, rx: 0.046, rz: 0.027, w: { [N]: 1 } }, { y: 0.97, z: s * (armZ + 0.008), x: 0.004, rx: 0.042, rz: 0.024, w: { [N]: 1 } }, { y: 0.935, z: s * (armZ - 0.004), x: 0.003, rx: 0.033, rz: 0.02, w: { [N]: 1 } },
            { y: 0.916, z: s * (armZ - 0.012), rx: 0.017, rz: 0.012, w: { [N]: 1 } }, { y: 0.912, z: s * (armZ - 0.013), rx: 0.002, rz: 0.002, w: { [N]: 1 } },
        ], o.skin, { segments: 18 })
        const thumb = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(s * 0.25, 0, 0.5)).setPosition(0.03, 1.045, s * (armZ + 0.006))
        b.loft([ { y: 0.02, rx: 0.002, rz: 0.002, w: { [N]: 1 } }, { y: 0.012, rx: 0.014, rz: 0.014, w: { [N]: 1 } }, { y: - 0.02, rx: 0.0165, rz: 0.0155, w: { [N]: 1 } }, { y: - 0.05, rx: 0.0145, rz: 0.0135, w: { [N]: 1 } }, { y: - 0.064, rx: 0.008, rz: 0.008, w: { [N]: 1 } }, { y: - 0.067, rx: 0.001, rz: 0.001, w: { [N]: 1 } } ], o.skin, { segments: 12, matrix: thumb })
    }
    return pivots
}

export const PEOPLE = {
    walkerA: { headFrom: 1.75, headAbove: 1.6, skin: '#eda779', blush: '#e5906c', lips: '#9b5436', brow: '#704021', top: '#53603c', trim: '#3e4b2c', collar: '#3e4b2c', pants: '#6d859b', cuff: '#879bac', shoe: '#80513a', sole: '#523a2d', lace: '#b58b68' },
    walkerB: { headFrom: 1.75, headAbove: 1.7, skin: '#f3b583', blush: '#e99a72', lips: '#a55f3f', brow: '#463226', top: '#e4d3b3', trim: '#cdbb9f', hood: true, pants: '#405570', cuff: '#90a3b5', shoe: '#ece0c7', sole: '#e0d0aa', lace: '#cdbb9f', build: 'broad', shoulders: 0.208 },
    walkerC: { headFrom: 1.75, headAbove: 1.65, skin: '#a96943', blush: '#9c5337', lips: '#6f3526', brow: '#3b2924', top: '#ad6955', trim: '#945240', open: true, shirt: '#ead8b8', pants: '#b69a71', cuff: '#a78b66', shoe: '#5b7975', sole: '#394d4b', toe: '#e0d0aa', lace: '#f1e5cc' },
    sitterA: { headFrom: 1.28, headAbove: 1.1, skin: '#e8a478', blush: '#df8d68', lips: '#9c5742', brow: '#3a2c26', glasses: '#49352b', top: '#d69d3e', stripe: '#ecca86', trim: '#c48a30', collar: '#d69d3e', pants: '#66613a', cuff: '#85805a', shoe: '#555139', sole: '#433d2c', legDrop: 0.18 },
    sitterB: { headFrom: 1.28, headAbove: 0.9, skin: '#e8a478', blush: '#df8d68', lips: '#9c5742', brow: '#c59250', top: '#9877a8', trim: '#866797', collar: '#866797', pants: '#4c484f', cuff: '#6c6068', shoe: '#9d5054', sole: '#e1cba9', lace: '#efe0c4', sock: '#d8c9b6', legDrop: 0.18 },
    sitterC: { headFrom: 1.28, headAbove: 1.18, skin: '#edaa7d', blush: '#e3916b', lips: '#945335', brow: '#706b66', top: '#355952', trim: '#294941', open: true, shirt: '#ead8b8', buttons: '#945335', pants: '#69615b', cuff: '#514a47', shoe: '#504039', sole: '#372d2a', lace: '#c9a77f', sock: '#514a47', build: 'broad', shoulders: 0.208, legDrop: 0.18 },
}

export function buildPeople(source, log = console.log)
{
    const palette = new Palette()
    const material = new THREE.MeshStandardMaterial({ name: 'yg people new', roughness: 1, metalness: 0 })
    const scene = new THREE.Scene()
    for(const [ name, options ] of Object.entries(PEOPLE))
    {
        options.name = name
        const builder = new Builder(palette)
        const pivots = addBody(builder, options)
        addHead(builder, source.children.find((child) => child.name === name), options, [ 0.012, 1.925, 0 ], log)
        const { root, mesh } = builder.build(material, pivots)
        root.name = name
        mesh.name = `${name}Body`
        scene.add(root)
        log(`${name}: ${builder.position.length / 3 | 0} points, ${builder.index.length / 3 | 0} triangles`)
    }
    material.map = palette.texture()
    log(`${palette.list.length} colours`)
    return scene
}
