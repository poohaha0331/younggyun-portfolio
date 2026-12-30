/**
 * Builds static/people/people.glb: the cartoon characters of the park, each one skinned mesh with a small skeleton.
 *   people:  walkerA/B/C, sitterA/B/C, rider (the cyclist)      moved by Person.js, BikeRider.js
 *   animals: cat, rabbit, squirrel, pigeon                       moved by ParkAnimals.js
 * Everything is made here from simple smooth surfaces: big head, big shiny eyes, small body.
 *
 * Space: +x forward, +y up, +z the character's right, ground at y = 0. Runs in a page (see build.py).
 */
import * as THREE from 'three'

const V = (x, y, z) => new THREE.Vector3(x, y, z)
const PI = Math.PI
const sm = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t) }
const L = (a, b, t) => a + (b - a) * t
const mixHex = (a, b, t) => '#' + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString()

/** All the colours in one tiny picture, 8 x 8 pixels each */
class Palette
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
        canvas.width = canvas.height = 128
        const context = canvas.getContext('2d')
        this.list.forEach((hex, i) => { context.fillStyle = hex; context.fillRect(i % 16 * 8, Math.floor(i / 16) * 8, 8, 8) })
        const texture = new THREE.CanvasTexture(canvas)
        texture.colorSpace = THREE.SRGBColorSpace
        texture.flipY = false
        texture.magFilter = texture.minFilter = THREE.NearestFilter
        texture.generateMipmaps = false
        return texture
    }
}

class Builder
{
    // bones: [ name, parent, [ x, y, z ] ]
    constructor(palette, bones)
    {
        this.palette = palette
        this.bones = bones
        this.w = { [bones[0][0]]: 1 }                            // weights of what is being made: { bone: weight } or (u, v, point) => weights
        this.uvs = null                                          // (u, v, point) => place in the picture of the faces
        this.parts = {}
        this.part('Body')
    }

    // Body: plain colours, Head: with the drawn face, Eyes: drawn eyes on small sheets
    part(name)
    {
        this.parts[name] ??= { position: [], normal: [], uv: [], joints: [], weights: [], index: [] }
        Object.assign(this, this.parts[name])
        this.current = name
    }

    // Surface f(u, v) => point, one colour or (u, v) => colour for each face. Wrapped by matrix m
    surf(f, nu, nv, hex, m = null, w = this.w)
    {
        // Lighter for phones: a quarter fewer steps each way where the shape is one colour or a picture
        if(this.detail && this.current !== 'Inside' && typeof hex === 'string')
        {
            nu = nu >= 12 ? Math.round(nu * this.detail / 4) * 4 : Math.max(6, Math.ceil(nu * this.detail / 2) * 2)
            nv = Math.max(4, Math.round(nv * this.detail))
        }
        const e = 1e-3, P = [], N = []
        for(let j = 0; j <= nv; j++)
            for(let i = 0; i <= nu; i++)
            {
                const u = i / nu, v = j / nv, vv = Math.min(1 - 2 * e, Math.max(2 * e, v))
                P.push(f(u, v))
                N.push(f(u + e, vv).sub(f(u - e, vv)).cross(f(u, vv + e).sub(f(u, vv - e))).normalize())
            }
        // Outwards: from the sign of the volume it encloses
        const center = V(0, 0, 0)
        for(const p of P) center.addScaledVector(p, 1 / P.length)
        N.forEach((n, i) => { if(! (n.lengthSq() > 0.5)) n.copy(P[i]).sub(center).normalize() })
        let volume = 0
        for(let j = 0; j < nv; j++)
            for(let i = 0; i < nu; i++)
            {
                const k = j * (nu + 1) + i, [ a, b, c, d ] = [ P[k], P[k + 1], P[k + nu + 1], P[k + nu + 2] ]
                const c1 = b.clone().sub(a).cross(c.clone().sub(a)), c2 = d.clone().sub(b).cross(c.clone().sub(b))
                const part = c1.dot(a.clone().sub(center)) + c2.dot(d.clone().sub(center))
                volume += c1.dot(N[k]) >= 0 ? part : - part
            }
        // Open shapes (this.open) have no volume: away from the middle
        if(this.open) volume = N.reduce((sum, n, i) => sum + (Number.isFinite(n.x) ? n.dot(P[i].clone().sub(center)) : 0), 0)
        if(this.current === 'Eyes' ? N.reduce((sum, n) => sum + (n.x || 0), 0) * (this.behind ? - 1 : 1) < 0 : volume < 0) N.forEach((n) => n.negate())

        const cache = new Map()
        const put = (k, color) =>
        {
            const key = `${k}${color}`
            if(cache.has(key)) return cache.get(key)
            const p = P[k].clone(), n = N[k].clone()
            if(m) { p.applyMatrix4(m); n.transformDirection(m) }
            this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.uv.push(...(this.current === 'Body' || this.current === 'Inside' ? this.palette.uv(color) : this.uvs(k % (nu + 1) / nu, Math.floor(k / (nu + 1)) / nv, p)))
            const list = Object.entries(typeof w === 'function' ? w(k % (nu + 1) / nu, Math.floor(k / (nu + 1)) / nv, p) : w).filter((x) => x[1] > 0.004).sort((x, y) => y[1] - x[1]).slice(0, 4)
            const sum = list.reduce((s, x) => s + x[1], 0)
            for(let i = 0; i < 4; i++)
            {
                const bone = list[i] ? this.bones.findIndex((x) => x[0] === list[i][0]) : 0
                if(bone < 0) throw new Error(`no bone ${list[i][0]}`)
                this.joints.push(bone); this.weights.push(list[i] ? list[i][1] / sum : 0)
            }
            const id = this.position.length / 3 - 1
            cache.set(key, id)
            return id
        }
        for(let j = 0; j < nv; j++)
            for(let i = 0; i < nu; i++)
            {
                const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1
                const color = typeof hex === 'string' ? hex : hex((i + 0.5) / nu, (j + 0.5) / nv)
                const face = P[b].clone().sub(P[a]).cross(P[c].clone().sub(P[a])).add(P[d].clone().sub(P[b]).cross(P[c].clone().sub(P[b])))
                const front = face.dot(N[a].clone().add(N[d])) >= 0
                const both = [ [ a, b, c ], [ b, d, c ], [ a, c, b ], [ b, c, d ] ]
                for(const t of this.open ? both : front ? both.slice(0, 2) : both.slice(2))
                    if(P[t[0]].distanceToSquared(P[t[1]]) > 1e-12 && P[t[1]].distanceToSquared(P[t[2]]) > 1e-12 && P[t[0]].distanceToSquared(P[t[2]]) > 1e-12)
                        this.index.push(...t.map((k) => put(k, color)))
            }
    }

    ell(c, r, hex, { rot = [ 0, 0, 0 ], seg = 16, shape = null, m = null } = {})
    {
        const M = new THREE.Matrix4().compose(V(...c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(1, 1, 1))
        if(m) M.premultiply(m)
        this.surf((u, v) =>
        {
            const a = - u * 2 * PI, q = v * PI
            const p = V(Math.sin(q) * Math.cos(a) * r[0], Math.cos(q) * r[1], Math.sin(q) * Math.sin(a) * r[2])
            return shape ? shape(p) : p
        }, seg, Math.ceil(seg * 0.65), hex, M)
    }

    // Smooth tube through points, round ends. hex and w: value or (t: 0..1 along) => value
    limb(points, radii, hex, { m = null, seg = 10, n = 0, w = null, cap = 0.18 } = {})
    {
        const curve = new THREE.CatmullRomCurve3(points.map((p) => p.isVector3 ? p : V(...p)), false, 'centripetal')
        const steps = n || points.length * 5
        const frames = curve.computeFrenetFrames(steps, false)
        const radius = (t) => { const x = Math.min(0.9999, Math.max(0, t)) * (radii.length - 1), i = Math.floor(x), k = x - i; return L(radii[i], radii[i + 1], k * k * (3 - 2 * k)) }
        const along = (v) => Math.min(1, Math.max(0, (v - cap) / (1 - 2 * cap)))
        this.surf((u, v) =>
        {
            const t = along(v)
            let shift = 0, size = 1
            if(v < cap) { const q = v / cap * PI / 2; size = Math.sin(q); shift = - Math.cos(q) }
            else if(v > 1 - cap) { const q = (1 - v) / cap * PI / 2; size = Math.sin(q); shift = Math.cos(q) }
            const x = Math.min(steps - 1e-6, t * steps), i = Math.floor(x), k = x - i, r = radius(t), a = u * 2 * PI
            const side = frames.normals[i].clone().lerp(frames.normals[i + 1], k).normalize(), other = frames.binormals[i].clone().lerp(frames.binormals[i + 1], k).normalize()
            return curve.getPointAt(t).addScaledVector(curve.getTangentAt(t), shift * r).addScaledVector(side, Math.cos(a) * r * size).addScaledVector(other, Math.sin(a) * r * size)
        }, seg, steps + 6, typeof hex === 'string' ? hex : (u, v) => hex(along(v)), m, w ? (u, v) => w(along(v)) : this.w)
    }

    // Stacked rings [ y, rx, rz ], colour or (angle: 0 = front, y) => colour
    lathe(rings, hex, { m = null, seg = 32, sub = 5 } = {})
    {
        const n = rings.length - 1
        const at = (k, t) =>
        {
            const x = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(x), f = x - i
            const [ a, b, c, d ] = [ - 1, 0, 1, 2 ].map((o) => rings[Math.min(n, Math.max(0, i + o))][k])
            return k === 0 ? L(b, c, f) : Math.max(0.0005, 0.5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f))
        }
        this.surf((u, v) => { const a = - u * 2 * PI; return V(Math.cos(a) * at(1, v), at(0, v), Math.sin(a) * at(2, v)) }, seg, n * sub,
            typeof hex === 'string' ? hex : (u, v) => { const a = - u * 2 * PI; return hex(a < - PI ? a + 2 * PI : a, at(0, v)) }, m)
    }

    build(name, materials)
    {
        const root = new THREE.Group()
        root.name = name
        const bones = {}, pivots = {}
        for(const [ bone, parent, pivot ] of this.bones)
        {
            bones[bone] = new THREE.Bone()
            bones[bone].name = bone
            pivots[bone] = V(...pivot)
            bones[bone].position.copy(pivots[bone])
            if(parent) bones[bone].position.sub(pivots[parent])
            ;(parent ? bones[parent] : root).add(bones[bone])
        }
        root.updateMatrixWorld(true)
        const skeleton = new THREE.Skeleton(this.bones.map(([ bone ]) => bones[bone]))
        for(const [ part, data ] of Object.entries(this.parts))
        {
            const geometry = new THREE.BufferGeometry()
            geometry.setAttribute('position', new THREE.Float32BufferAttribute(data.position, 3))
            geometry.setAttribute('normal', new THREE.Float32BufferAttribute(data.normal, 3))
            geometry.setAttribute('uv', new THREE.Float32BufferAttribute(data.uv, 2))
            geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(data.joints, 4))
            geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(data.weights, 4))
            geometry.setIndex(data.index)
            const mesh = new THREE.SkinnedMesh(geometry, part === 'Body' || part === 'Inside' ? materials.plain : materials.face)
            mesh.name = `${name}${part}`
            root.add(mesh)
            mesh.bind(skeleton, new THREE.Matrix4())
        }
        return root
    }
}

/* ---------------------------------------------------------------- people */

// After the user's own drawings (scripts/characters/drawing): the hair, clothes and shoes are cut out of them by clothes.py
// and laid on simple 3D shapes with the same outlines. n: place of this person in drawing.png
const PEOPLE = {
    // The boy. Longer legs and arms: they reach the pedals and the handlebar
    rider: { n: 0, skin: '#ffe9dc', hair: [ '#5f4c46', '#957c72' ], cut: 'boy', top: 'sweater', bottom: 'jogger', upper: '#f6efdf', tab: '#ffc933', long: 1.72, reach: 1.42 },
    walkerA: { n: 1, skin: '#ffe9dd', hair: [ '#4a5a8c', '#7f93c4' ], cut: 'girl', top: 'sweater', bottom: 'cargo', upper: '#ececf0', tab: '#8d8d96', rings: true },
    walkerB: { n: 2, skin: '#ffe5d3', hair: [ '#5f4c46', '#957c72' ], cut: 'beanie', top: 'tee', bottom: 'shorts', upper: '#ececf0', tab: '#8d8d96' },
    walkerC: { n: 3, skin: '#c98d66', hair: [ '#33231f', '#5a3d32' ], cut: 'bun', top: 'sweater', bottom: 'jogger', upper: '#fbf5ea', tab: '#7fc4b8', rings: true },
    sitterA: { n: 4, skin: '#ffe3cf', hair: [ '#33282b', '#5c4a4e' ], cut: 'girl', glasses: '#5a463c', top: 'sweater', bottom: 'cargo', upper: '#ececf0', tab: '#8d8d96' },
    sitterB: { n: 5, skin: '#ffe9dc', hair: [ '#b98440', '#f0c77a' ], cut: 'long', band: '#9b7cc4', top: 'sweater', bottom: 'cargo', upper: '#fdf3f4', tab: '#f19aa5' },
    sitterC: { n: 6, skin: '#fcdcc6', hair: [ '#8f8b90', '#cbc7ca' ], cut: 'boy', old: true, top: 'sweater', bottom: 'jogger', upper: '#f0e7da', tab: '#b08a68' },
}

// From the drawings to 3D: size of a pixel, middle of the picture, line of the ground
const PX = 0.0011, MID = 500, GROUND = 1521
const up = (y) => (GROUND - y) * PX
const picture = (x, y) => [ x / 2048, y / 2048 ]

// The head is made in its own size and scaled; origin = its middle
const HEAD = { x: 0.215, y: 0.262, z: 0.232, at: [ 0.005, 1.266, 0 ], scale: 0.8 }
const EYE_Y = - 0.074

// The head: round, full cheeks, soft chin. t = height, -1..1
const girth = (t) => Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t), t > 0 ? 2.1 : 2.8)), 1 / (t > 0 ? 2.05 : 2.25)) * (t < 0 ? 1 + 0.03 * sm(0, - 0.45, t) - 0.13 * sm(- 0.45, - 1, t) : 1)
const facePoint = (yaw, polar, k = 1) => { const t = Math.cos(polar), w = girth(t); return V(Math.cos(yaw) * HEAD.x * w * k, t * HEAD.y * k, Math.sin(yaw) * HEAD.z * w * k) }
// Front of the head at a height and a place sideways
const front = (y, z, lift = 0) =>
{
    const w = girth(y / HEAD.y), side = Math.min(0.999, Math.abs(z) / (HEAD.z * w))
    const p = V(HEAD.x * w * Math.sqrt(1 - side * side), y, z)
    return p.addScaledVector(V(p.x / HEAD.x ** 2, p.y / HEAD.y ** 2, p.z / HEAD.z ** 2).normalize(), lift)
}

// A row of a piece at t (0 top .. 1 bottom): [ outer x, y, inner x, y, sag ]
const rowsOf = (rows) =>
{
    const at = [ 0 ], middle = (r) => [ (r[0] + r[2]) / 2, (r[1] + r[3]) / 2 ]
    for(let i = 1; i < rows.length; i++) { const p = middle(rows[i - 1]), q = middle(rows[i]); at.push(at[i - 1] + Math.hypot(q[0] - p[0], q[1] - p[1])) }
    const total = at.at(- 1)
    return (t) =>
    {
        const d = Math.min(0.99999, Math.max(0, t)) * total
        let i = 0
        while(i < rows.length - 2 && at[i + 1] < d) i++
        const f = (d - at[i]) / (at[i + 1] - at[i])
        return [ 0, 1, 2, 3, 4 ].map((k) => L(rows[i][k] ?? 0, rows[i + 1][k] ?? 0, f))
    }
}

function person(palette, name, o, pieces)
{
    const hipY = up(1010), hipZ = 0.098, kneeY = up(1165), footY = up(1400)
    const shoulder = V(0, up(690), 0.158), wrist = V(0, up(1004), 0.226)
    const stretch = o.long ?? 1, reachOut = o.reach ?? 1
    const thigh = (hipY - kneeY) * stretch, shin = (kneeY - footY) * stretch, ankleY = hipY - thigh - shin
    // Heights of the drawing on longer legs
    const leg = (y) => y > hipY ? y : y > footY ? hipY - (hipY - y) * stretch : ankleY - (footY - y)
    const head = V(...HEAD.at)
    const bones = [ [ 'hips', null, [ 0, hipY, 0 ] ], [ 'chest', 'hips', [ 0, 0.7, 0 ] ], [ 'head', 'chest', [ 0, up(575), 0 ] ] ]
    const places = {}
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        const a = V(0, shoulder.y, s * shoulder.z), d = V(0, wrist.y - shoulder.y, s * (wrist.z - shoulder.z)), total = d.length() * reachOut
        d.normalize()
        const e = a.clone().addScaledVector(d, total / 2), h = a.clone().addScaledVector(d, total)
        places[side] = { s, a, e, h, d, total }
        bones.push([ `arm${side}`, 'chest', a.toArray() ], [ `fore${side}`, `arm${side}`, e.toArray() ], [ `hand${side}`, `fore${side}`, h.toArray() ])
        bones.push([ `thigh${side}`, 'hips', [ 0, hipY, s * hipZ ] ], [ `shin${side}`, `thigh${side}`, [ 0, hipY - thigh, s * hipZ ] ], [ `foot${side}`, `shin${side}`, [ 0, ankleY, s * hipZ ] ])
        for(const part of [ 'eye', 'lid' ]) bones.push([ `${part}${side}`, 'head', front(EYE_Y, s * 0.131, - 0.012).multiplyScalar(HEAD.scale).add(head).toArray() ])
    }
    const b = new Builder(palette, bones)
    b.detail = 0.75
    const cloth = [ 1024 + o.n % 2 * 512, Math.floor(o.n / 2) * 256 ]
    const armWeights = (k) => { const low = sm(0.36, 0.66, k), high = 0.45 * (1 - sm(- 0.16, 0.2, k)); return (side) => ({ chest: high, [`arm${side}`]: (1 - low) * (1 - high), [`fore${side}`]: low }) }
    const legWeights = (y, side) => { const low = sm(hipY - thigh + 0.07, hipY - thigh - 0.07, y), high = 0.5 * (1 - sm(hipY + 0.02, hipY - 0.12, y)); return { hips: high, [`thigh${side}`]: (1 - low) * (1 - high), [`shin${side}`]: low } }

    /* Top: the outline of the drawing, a little flatter from the side; the picture in front and, mirrored, behind */
    {
        const row = rowsOf(pieces[o.top]), sweater = o.top === 'sweater'
        b.part('Head')
        b.w = (u, v, p) => { const c = sm(0.56, 0.76, p.y); return { hips: 1 - c, chest: c } }
        const ring = (a, v) =>
        {
            // The very ends turn inwards
            const t = v < 0.06 ? 0 : v > 0.94 ? 1 : (v - 0.06) / 0.88, close = v < 0.06 ? L(0.86, 1, v / 0.06) : v > 0.94 ? L(1, 0.7, (v - 0.94) / 0.06) : 1
            const [ x0, y0, , , sag ] = row(t), half = (MID - x0) * PX * close, c = Math.cos(a), s = Math.sin(a)
            const flat = L(0.92, 0.80, sm(0, 0.12, t)) * L(1, 0.93, sm(0.6, 1, t))
            const e = Math.pow(Math.pow(Math.abs(c), 2.35) + Math.pow(Math.abs(s), 2.35), - 1 / 2.35)
            return V(c * half * flat * e, up(y0) + (v < 0.06 ? - 0.045 * (1 - v / 0.06) : v > 0.94 ? 0.012 * (v - 0.94) / 0.06 : 0) - sag * PX * (sag < 0 ? 0.4 * Math.abs(c) : c > 0 ? 0.95 * c : - 0.12 * c), s * half * e)
        }
        b.uvs = (u, v) => { const t = Math.min(1, Math.max(0, (v - 0.06) / 0.88)); return picture(cloth[0] + 3 + 250 * (0.5 - Math.sin(- u * 2 * PI) * 0.5 * L(0.86, 0.97, sm(0.1, 0.4, t))), cloth[1] + 2 + 252 * t) }
        b.surf((u, v) => ring(- u * 2 * PI, v), 40, 26, 'cloth')
        b.part('Body')
        b.uvs = null
        b.w = (u, v, p) => { const c = sm(up(600), up(560), p.y); return { chest: 1 - c, head: c } }
        // Neck: darker under the chin, wider where it goes into the opening
        b.surf((u, v) =>
        {
            const q = - u * 2 * PI, y = L(up(530), up(646), v), r = y > up(596) ? 0.05 : L(0.05, 0.094, Math.pow((up(596) - y) / (up(596) - up(646)), 1.6))
            return V(- 0.004 + Math.cos(q) * r * 0.94, y, Math.sin(q) * r)
        }, 20, 14, (u, v) => mixHex(o.skin, '#c9694f', 0.30 * (1 - sm(0.42, 0.56, v))))
        // Collar: a thick knitted band round the opening
        b.part('Head')
        b.w = { chest: 1 }
        const first = row(0), wide = (MID - first[0]) * PX - 0.004
        b.uvs = (u, v) => { const s = Math.abs((u * 4) % 2 - 1); return picture(1920 + 2 + 124 * s, 1920 + o.n * 16 + 2 + 12 * Math.abs(v * 2 - 1)) }
        b.surf((u, v) =>
        {
            const a = - u * 2 * PI, q = v * 2 * PI, c = Math.cos(a), z = Math.sin(a), e = Math.pow(Math.pow(Math.abs(c), 2.35) + Math.pow(Math.abs(z), 2.35), - 1 / 2.35)
            const out = 0.0125 * Math.cos(q) - 0.007 * Math.sin(q), y = up(first[1]) + 0.010 + 0.019 * Math.sin(q) - first[4] * PX * (c > 0 ? 0.95 * c : - 0.12 * c)
            return V(c * (wide * 0.92 * e + out), y, z * (wide * e + out))
        }, 40, 10, 'cloth')
        b.part('Body')
        b.uvs = null
    }

    /* Seat of the trousers: joins both legs under the hem of the top */
    b.part('Head')
    b.w = { hips: 1 }
    b.uvs = () => picture(cloth[0] + 384 + 74, cloth[1] + 40)
    b.surf((u, v) => { const q = u * 2 * PI, k = Math.max(0, Math.sin(v * PI)) ** 0.35; return V(Math.cos(q) * 0.098 * k, L(up(950), up(1066), v), Math.sin(q) * 0.155 * k) }, 24, 10, 'cloth')

    for(const [ side, { s, a, d, h, total } ] of Object.entries(places))
    {
        const plain = (weights) => { b.part('Body'); b.uvs = null; b.w = weights }

        /* Sleeve: round, along the drawn middle line */
        {
            const row = rowsOf(pieces[`${o.top} sleeve`]), tee = o.top === 'tee'
            const place = (px, py) =>
            {
                // Along the arm (0 shoulder .. 1 wrist) and away from it
                const p = V(0, up(py), (MID - px) * PX).sub(V(0, shoulder.y, shoulder.z)), along = V(0, wrist.y - shoulder.y, wrist.z - shoulder.z), l = along.length()
                along.normalize()
                const k = p.dot(along) / l, off = p.clone().addScaledVector(along, - p.dot(along))
                return { k, off: off.z }
            }
            b.part('Head')
            const at = (v) =>
            {
                const t = v < 0.06 ? 0 : v > 0.93 ? 1 : (v - 0.06) / 0.87, close = v < 0.06 ? v / 0.06 : v > 0.93 ? L(1, tee ? 0.8 : 0.55, (v - 0.93) / 0.07) : 1
                const r = row(t), out = place(r[0], r[1]), inn = place(r[2], r[3])
                return { out, inn, close, t }
            }
            b.w = (u, v) => { const q = at(v); return armWeights((q.out.k + q.inn.k) / 2)(side) }
            b.uvs = (u, v) => { const t = at(v).t; return picture(cloth[0] + 256 + 2 + 124 * (0.5 - 0.5 * L(0.35, 0.97, sm(0.02, 0.4, t)) * Math.cos(u * 2 * PI)), cloth[1] + 2 + 252 * Math.max(t, 0.09)) }
            b.surf((u, v) =>
            {
                const { out, inn, close } = at(v), c = Math.cos(u * 2 * PI), q = Math.sin(u * 2 * PI)      // c = 1 outside
                const k = L(inn.k, out.k, (c + 1) / 2), half = Math.abs(out.off - inn.off) / 2, m = (out.off + inn.off) / 2 * (k < 0 ? 0.6 : 0.75)
                const p = a.clone().addScaledVector(d, total * (k > 0 ? k : k / reachOut))
                const across = V(0, - d.z * s, - d.y * s)                                      // away from the body
                if(across.z * s < 0) across.negate()
                return p.addScaledVector(across, m + c * half * close).add(V(q * half * 0.94 * close, 0, 0))
            }, 20, 24, 'cloth')
            if(tee)
            {
                plain((u, v, p) => armWeights((shoulder.y - p.y) / (shoulder.y - wrist.y))(side))
                const point = (k) => a.clone().addScaledVector(d, total * k)
                b.limb([ point(0.2), point(0.6), point(1.0) ], [ 0.036, 0.036, 0.028 ], o.skin, { seg: 12, n: 12, w: (t) => armWeights(L(0.2, 1, t))(side) })
            }
        }
        // Small hand, fingers together, thumb in front
        plain({ [`hand${side}`]: 1 })
        const hand = (k, x = 0, z = 0) => h.clone().addScaledVector(d, k).add(V(x, 0, z))
        b.limb([ hand(- 0.03), hand(0.012), hand(0.042, 0.004), hand(0.062, 0.008) ], [ 0.026, 0.034, 0.031, 0.02 ], o.skin, { seg: 12, n: 9 })
        b.limb([ hand(0.0, 0.02, - s * 0.005), hand(0.022, 0.037, - s * 0.008), hand(0.04, 0.037, - s * 0.008) ], [ 0.013, 0.0135, 0.0105 ], o.skin, { seg: 8, n: 6 })

        /* Trousers: from the outside round to the back the picture goes on, so the pocket sits on the side */
        {
            const row = rowsOf(pieces[o.bottom]), long = o.bottom === 'jogger', girl = o.bottom === 'cargo' ? 13 : 0, edge = girl ? 0.10 : 0.07
            b.part('Head')
            b.w = (u, v, p) => legWeights(p.y, side)
            const t = (v) => v < 0.05 ? 0 : v > 0.95 ? 1 : (v - 0.05) / 0.9
            b.uvs = (u, v) =>
            {
                // u: 0 front, 0.25 outside, 0.5 back, 0.75 inside
                const x = u < 0.32 ? L(0.52, edge, u / 0.32) : u < 0.5 ? L(edge, 0.52, (u - 0.32) / 0.18) : u < 0.75 ? L(0.52, 1, (u - 0.5) / 0.25) : L(1, 0.52, (u - 0.75) / 0.25)
                return picture(cloth[0] + 384 + 2 + 124 * x, cloth[1] + 2 + 245 * t(v))
            }
            b.surf((u, v) =>
            {
                const r = row(t(v)), y = up((r[1] + r[3]) / 2 + girl), close = v < 0.05 ? L(0.3, 1, v / 0.05) : v > 0.95 ? L(1, long ? 0.75 : 0.84, (v - 0.95) / 0.05) : 1
                const z0 = (MID - r[0] - (girl ? - 10 : 0)) * PX, z1 = (MID - r[2] - (girl ? - 10 : 0)) * PX + 0.002, half = (z0 - z1) / 2 * close, middle = (z0 + z1) / 2, angle = u * 2 * PI
                const c = Math.cos(angle), q = Math.sin(angle), e = Math.pow(Math.pow(Math.abs(c), 2.3) + Math.pow(Math.abs(q), 2.3), - 1 / 2.3)
                return V(c * half * e * L(1.12, 1.0, t(v)), leg(y) + (v > 0.95 && ! long ? 0.02 * (v - 0.95) / 0.05 : 0), s * (middle + q * half * e))
            }, 28, 26, 'cloth')
            if(! long)
            {
                const from = up(o.bottom === 'cargo' ? 1095 : 1105)
                plain((u, v, p) => legWeights(p.y, side))
                b.limb([ V(0, leg(from), s * hipZ), V(0, leg(up(1210)), s * hipZ), V(0, leg(up(1300)), s * hipZ) ], [ 0.047, 0.047, 0.043 ], o.skin, { seg: 14, n: 14, w: (k) => legWeights(leg(L(from, up(1300), k)), side) })
                b.w = { [`shin${side}`]: 1 }
                b.limb([ V(0, leg(up(1262)), s * hipZ), V(0, leg(up(1300)), s * hipZ), V(0, leg(up(1350)), s * hipZ) ], [ 0.0485, 0.047, 0.046 ], '#fdfcfb', { seg: 16, n: 8 })
                for(const y of [ 1262, 1288, 1302, 1316 ]) b.limb([ V(0, leg(up(y - 2)), s * hipZ), V(0, leg(up(y + 4)), s * hipZ) ], [ 0.0498, 0.0498 ], y === 1262 ? '#ffffff' : '#f1eff2', { seg: 16, n: 2, cap: 0.3 })
            }
            else
            {
                plain({ [`shin${side}`]: 1 })
                b.limb([ V(0, ankleY + 0.095, s * hipZ), V(0, ankleY - 0.02, s * hipZ) ], [ 0.043, 0.044 ], o.skin, { seg: 12, n: 4 })
            }
        }

        /* Trainer: the drawn front (tongue, laces, toe) over the top, a thick wavy sole; the toes point a little outwards */
        {
            const M = new THREE.Matrix4().makeRotationY(- s * 0.16).setPosition(0, ankleY - footY, s * (hipZ + 0.004))
            const shoe = [ 1536 + o.n % 4 * 128, 1792 + Math.floor(o.n / 4) * 128 ]
            // Length: heel -0.105 .. toe 0.2
            const outline = (x) => { const k = (x + 0.108) / 0.312; return L(0.066, 0.094, sm(0.3, 0.8, k)) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * k - 1), 3.4)), 0.45) }
            const height = (x) => x < 0.0 ? L(0.205, 0.192, sm(- 0.1, 0, x)) : L(0.206, 0.070, sm(- 0.01, 0.150, x)) - 0.02 * sm(0.15, 0.2, x)
            b.w = { [`foot${side}`]: 1 }
            b.part('Head')
            b.uvs = (u, v) =>
            {
                const x = L(- 0.012, 0.203, v), across = (1 + s * - Math.cos(u * PI) * s) / 2
                return picture(shoe[0] + 3 + 122 * (1 - across), shoe[1] + 2 + 124 * Math.min(1, Math.pow(v, 0.92)))
            }
            const arch = (x, k, w = 1) => { const c = Math.cos(k * PI), q = Math.max(0, Math.sin(k * PI)); return V(x, 0.05 + (height(x) - 0.05) * Math.pow(q, 0.62), s * - c * - 1 * outline(x) * w * Math.pow(Math.abs(c), 0.12) * (x < 0.09 ? L(0.9 - 0.18 * q, 1, sm(0, 0.12, x)) : 1)) }
            b.surf((u, v) => { const x = L(- 0.012, 0.2030, v); return arch(x, 1 - u) }, 22, 20, 'cloth', M)
            plain({ [`foot${side}`]: 1 })
            b.part('Inside')
            b.open = true
            b.surf((u, v) => { const x = L(- 0.108, 0.0, v * v * 0.5 + v * 0.5); return arch(x, 1 - u) }, 18, 9, (u, v) => Math.abs(u - 0.5) < 0.12 && v < 0.5 ? o.tab : (Math.abs(u - 0.5) > 0.27 && Math.abs(u - 0.5) < 0.40 && v > 0.25) ? o.tab : o.upper, M)
            // Sides of the shoe
            for(const e of [ 0, 1 ])
                b.surf((u, v) => { const x = L(- 0.014, 0.150, v), k = u * L(0.27, 0.13, v); return arch(x, e ? 1 - k : k, 1.035).add(V(0, 0.003, 0)) }, 8, 14, (u, v) => Math.abs(u - 0.25 - v * 0.65) < 0.17 && v > 0.06 && v < 0.9 ? o.tab : o.upper, M)
            b.open = false
            b.part('Body')
            b.ell([ - 0.028, 0.196, 0 ], [ 0.052, 0.013, 0.044 ], '#e9dfd2', { m: M, seg: 14 })
            b.ell([ - 0.098, 0.195, 0 ], [ 0.010, 0.032, 0.016 ], o.tab, { m: M, seg: 10 })
            // Soles: white and wavy, black under it and up over the toe
            const layer = (y0, y1, grow, color, wave = 0) => b.surf((u, v) =>
            {
                const q = u * 2 * PI, k = (Math.cos(q) + 1) / 2, x = L(- 0.112 - grow * 0.3, 0.206 + grow * 0.4, k), w = (outline(L(- 0.1075, 0.2035, k)) + grow) * Math.sign(Math.sin(q))
                const [ t, close ] = v < 0.18 ? [ 0, Math.sin(v / 0.18 * PI / 2) ] : v > 0.82 ? [ 1, Math.sin((1 - v) / 0.18 * PI / 2) ] : [ (v - 0.18) / 0.64, 1 ]
                return V((x - 0.047) * L(0.2, 1, close) + 0.047, L(y0, y1, t) + wave * Math.sin(x * 62) * t + 0.022 * sm(0.13, 0.21, x) * t, w * close)
            }, 36, 9, color, M)
            layer(0.0, 0.016, 0.004, '#2f2d32')
            layer(0.015, 0.058, 0.007, '#fffdf9', 0.004)
            b.ell([ 0.186, 0.030, 0 ], [ 0.034, 0.028, 0.066 ], '#2f2d32', { m: M, seg: 16 })
        }
    }

    const m = new THREE.Matrix4().compose(head, new THREE.Quaternion(), V(HEAD.scale, HEAD.scale, HEAD.scale))
    b.part('Body')
    b.uvs = null
    b.w = { head: 1 }
    hair(b, o, m, pieces[`${name} hair`])

    // Face: the drawn cheeks, nose and mouth on the head, the drawn eyes on small sheets over it
    const cell = [ o.n % 4 * 256, Math.floor(o.n / 4) * 256 ], eyeCell = [ o.n % 4 * 256, 512 + Math.floor(o.n / 4) * 208 ]
    const inverse = m.clone().invert()
    b.part('Head')
    b.uvs = (u, v, p) =>
    {
        const q = p.clone().applyMatrix4(inverse), on = q.x > 0
        const x = on ? Math.min(0.98, Math.max(0.02, (q.z + 0.25) / 0.5)) : 0.02, y = on ? Math.min(0.98, Math.max(0.02, (0.20 - q.y) / 0.5)) : 0.02
        return picture(cell[0] + (1 - x) * 256, cell[1] + y * 256)
    }
    b.surf((u, v) => facePoint(- u * 2 * PI, v * PI), 40, 26, 'face', m)
    for(const s of [ - 1, 1 ])                                                                    // ears
    {
        b.part('Head')
        b.uvs = () => picture(cell[0] + 6, cell[1] + 6)
        const M = m.clone().multiply(new THREE.Matrix4().makeRotationY(s * - 0.45).setPosition(0.0, - 0.115, s * 0.248))
        b.ell([ 0, 0, 0 ], [ 0.030, 0.070, 0.056 ], 'face', { m: M, seg: 16 })
        b.part('Body')
        b.uvs = null
        b.ell([ 0.019, - 0.004, s * 0.008 ], [ 0.016, 0.046, 0.033 ], mixHex(o.skin, '#ee8c78', 0.22), { m: M, seg: 12 })
        if(o.rings)
        {
            const R = 0.024, r = 0.0065
            b.surf((u, v) => { const q = u * 2 * PI, w = v * 2 * PI, k = R + r * Math.cos(w); return V(Math.cos(q) * k * 0.5 + 0.014, - 0.086 + Math.sin(q) * k, s * 0.012 + Math.cos(q) * k * 0.8) .add(V(0, 0, r * Math.sin(w))) }, 18, 6, '#cfd0d9', M)
        }
    }
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        const w = 142 * 0.225 / 167, tall = w * 208 / 256
        b.part('Eyes')
        b.w = { [`eye${side}`]: 1 }
        // The eye is drawn for the left side (right of the picture) and mirrored for the other
        b.uvs = (u, v) => picture(eyeCell[0] + 1 + u * 254, eyeCell[1] + 1 + v * 206)
        b.surf((u, v) => front(EYE_Y + (0.5 - v) * tall + 0.012, s * (0.054 + u * w), 0.0035), 12, 10, 'eye', m)
        b.part('Body')
        b.uvs = null
        b.w = { [`lid${side}`]: 1 }
        b.limb([ [ 0.072, - 0.004 ], [ 0.10, - 0.024 ], [ 0.138, - 0.028 ], [ 0.176, - 0.008 ], [ 0.194, 0.008 ] ].map(([ z, y ]) => front(EYE_Y + y, s * z, 0.003)), [ 0.003, 0.0062, 0.0072, 0.0062, 0.0025 ], '#3a2a2a', { m, seg: 6, n: 16 })
    }
    b.part('Body')
    b.w = { head: 1 }
    if(o.old)                                                                                     // moustache
        for(const s of [ - 1, 1 ]) b.limb([ [ 0.004, - 0.150 ], [ 0.03, - 0.160 ], [ 0.062, - 0.156 ] ].map(([ z, y ]) => front(y, s * z, 0.006)), [ 0.010, 0.0135, 0.004 ], o.hair[1], { m, seg: 8, n: 8 })
    if(o.glasses)
    {
        const R = 0.079, r = 0.0062
        const rims = [ - 1, 1 ].map((s) =>
        {
            const c = front(EYE_Y + 0.003, s * 0.122, 0.022), n = V(c.x / HEAD.x ** 2, 0, c.z / HEAD.z ** 2).normalize(), y = V(0, 1, 0), z = n.clone().cross(y)
            b.surf((u, v) => { const q = u * 2 * PI, w = v * 2 * PI, k = R + r * Math.cos(w); return c.clone().addScaledVector(y, Math.sin(q) * k).addScaledVector(z, Math.cos(q) * k).addScaledVector(n, r * Math.sin(w)) }, 30, 6, o.glasses, m)
            return c
        })
        b.limb([ V(rims[0].x + 0.018, rims[0].y + 0.01, - 0.046), V(HEAD.x * 1.07, rims[0].y + 0.02, 0), V(rims[1].x + 0.018, rims[1].y + 0.01, 0.046) ], [ r, r, r ], o.glasses, { m, seg: 6 })
        for(const s of [ - 1, 1 ]) b.limb([ V(rims[1].x - 0.05, rims[1].y + 0.012, s * 0.197), V(0.06, - 0.05, s * 0.247), V(0.0, - 0.045, s * 0.252) ], [ r, r, r * 0.8 ], o.glasses, { m, seg: 6 })
    }
    return b
}

/* Hair: in front the drawn hair on a sheet bent round the head, at the sides and behind locks with a drawn strand on each */
const curve = (points) => (y) =>
{
    if(y <= points[0][0]) return points[0][1]
    for(let i = 1; i < points.length; i++) if(y <= points[i][0]) return L(points[i - 1][1], points[i][1], sm(0, 1, (y - points[i - 1][0]) / (points[i][0] - points[i - 1][0])) * 0.5 + 0.5 * (y - points[i - 1][0]) / (points[i][0] - points[i - 1][0]))
    return points.at(- 1)[1]
}
function hair(b, o, m, widths)
{
    const [ dark, base ] = o.hair
    let seed = 7 + o.n * 13
    const random = (a, c) => { seed = (seed * 16807) % 2147483647; return a + (seed / 2147483647) * (c - a) }
    const boy = o.cut === 'boy', girl = o.cut === 'girl' || o.cut === 'long', bun = o.cut === 'bun', beanie = o.cut === 'beanie'

    // How far the sheet stands out in front, and how wide the hair is, by height
    const deep = curve(bun ? [ [ - 0.35, 0.19 ], [ - 0.05, 0.228 ], [ 0.05, 0.238 ], [ 0.15, 0.225 ], [ 0.26, 0.13 ], [ 0.32, 0.03 ] ] : [ [ - 0.40, 0.13 ], [ - 0.2, 0.19 ], [ - 0.07, 0.229 ], [ 0.02, 0.241 ], [ 0.12, 0.260 ], [ 0.24, 0.260 ], [ 0.34, 0.215 ], [ 0.42, 0.115 ], [ 0.47, 0.0 ] ])
    const wide = curve(bun ? [ [ - 0.35, 0.25 ], [ 0.1, 0.262 ], [ 0.2, 0.225 ], [ 0.32, 0.1 ] ] : boy ? [ [ - 0.4, 0.30 ], [ - 0.05, 0.35 ], [ 0.1, 0.365 ], [ 0.22, 0.34 ], [ 0.34, 0.265 ], [ 0.42, 0.18 ], [ 0.50, 0.1 ] ] : beanie ? [ [ - 0.4, 0.30 ], [ - 0.02, 0.36 ], [ 0.12, 0.37 ], [ 0.24, 0.32 ], [ 0.36, 0.23 ], [ 0.43, 0.14 ], [ 0.47, 0.06 ] ] : [ [ - 0.4, 0.37 ], [ - 0.2, 0.37 ], [ - 0.05, 0.36 ], [ 0.1, 0.335 ], [ 0.22, 0.29 ], [ 0.34, 0.215 ], [ 0.42, 0.13 ], [ 0.47, 0.06 ] ])
    // Half the width of the drawn hair at a height
    const across = (y) => { const k = Math.min(45.999, Math.max(0, (0.52 - y) / 0.02)), i = Math.floor(k); return L(widths[i], widths[i + 1], k - i) }
    const sheet = (y, z) =>
    {
        const r = Math.abs(z) / (beanie && y > 0.1 ? Math.max(0.02, across(y)) : wide(y)), x = r < 1 ? deep(y) * Math.pow(1 - Math.pow(r, 2.3), 0.62) : - Math.min(0.06, 0.30 * (r - 1))
        return V(x, y, z)
    }
    const at = [ o.n % 4 * 512, 1024 + Math.floor(o.n / 4) * 512 ]
    b.part('Eyes')                                                                                // cut out, without the dark line of the 3D shapes: it has a drawn one
    b.uvs = (u, v) => picture(at[0] + 1 + u * 510, at[1] + 1 + v * 510)
    b.surf((u, v) => sheet(0.52 - v * 0.92, (0.5 - u) * 0.92), 44, 40, 'hair', m)

    // The volume of the hair behind the sheet
    const point = (yaw, polar, k = 1) =>
    {
        const y = 0.05 + 0.40 * Math.cos(polar) * (bun ? 0.66 : 1), c = Math.cos(yaw), w = bun ? 0.255 : wide(y) * 0.95, r = Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (y - 0.05) / (bun ? 0.27 : 0.41)), 2.2)))
        const neck = y < - 0.06 && ! girl ? 1 - 0.56 * sm(- 0.04, - 0.26, y) * sm(0.6, - 0.3, c) : 1
        return V(c * (c > 0 ? deep(y) * 0.93 : L(0.3, bun ? 0.25 : 0.325, sm(0, - 0.5, c)) * Math.max(0.12, r)) * k * neck, y, Math.sin(yaw) * Math.min(w, L(0.05, w, r)) * k * neck)
    }
    const fold = (yaw) => Math.atan2(Math.sin(yaw), Math.cos(yaw))
    const end = (w) => L(0.86, L(1.72, boy || beanie || bun ? 2.45 : 2.5, sm(1.5, 2.4, w)), sm(0.75, 1.3, w))
    b.part('Body')
    b.uvs = null
    b.part('Inside')
    b.uvs = null
    b.open = true
    b.surf((u, v) => { const yaw = - u * 2 * PI; return point(yaw, v * end(Math.abs(fold(yaw))) * (girl ? 1 : 0.88) + 0.001, beanie && v < 0.55 ? 0.7 : 0.90) }, 40, 18, mixHex(dark, base, 0.25), m)
    b.open = false
    b.part('Body')

    // points: [ yaw, polar, size ] or a point
    const lock = (points, width, thick, rows = 12) =>
    {
        const path = new THREE.CatmullRomCurve3(points.map((p) => p.isVector3 ? p : point(...p)), false, 'centripetal')
        const shape = (t) => Math.pow(Math.sin(Math.min(1, t * 1.9 + 0.25) * PI / 2), 0.9) * Math.pow(1 - Math.pow(t, 3), 0.85)
        const frames = Array.from({ length: rows + 1 }, (_, i) =>
        {
            const t = i / rows, p = path.getPoint(t), along = path.getTangent(t), out = V(p.x, (p.y - 0.05) * 0.6 + 0.02, p.z)
            out.addScaledVector(along, - out.dot(along)).normalize()
            return { p, out, side: along.clone().cross(out).normalize() }
        })
        const shift = random(- 0.08, 0.08), flip = random(0, 1) > 0.5
        b.part('Head')
        b.uvs = (u, v) => { const x = u <= 0.5 ? (1 - Math.cos(u * 2 * PI)) / 2 : 0.4; return picture(1536 + o.n * 72 + 2 + 68 * (flip ? 1 - x : x), 1536 + 3 + 250 * Math.min(1, Math.max(0, v + shift * Math.sin(v * PI)))) }
        b.surf((u, v) =>
        {
            const x = Math.min(rows - 1e-6, v * rows), i = Math.floor(x), k = x - i, A = frames[i], B = frames[i + 1], a = u * 2 * PI, s = Math.max(0.004, shape(v))
            return A.p.clone().lerp(B.p, k).addScaledVector(A.side.clone().lerp(B.side, k), Math.cos(a) * width * s).addScaledVector(A.out.clone().lerp(B.out, k), (Math.sin(a) - 0.35 * Math.cos(a) ** 2) * thick * s)
        }, 8, rows, 'hair', m)
        b.part('Body')
        b.uvs = null
    }

    if(bun)
    {
        for(let i = 0; i < 20; i++)
        {
            const yaw = 0.75 + (i + 0.5) / 20 * (2 * PI - 1.5), w = Math.abs(fold(yaw)), e = end(w)
            lock([ [ yaw, e, 0.93 ], [ yaw, e * 0.72, 1.02 ], [ yaw, e * 0.36, 1.03 ], [ yaw, 0.08, 1.0 ] ], 0.058, 0.017, 10)
        }
        for(let i = 0; i < 9; i++)
        {
            const q = i / 9 * 2 * PI, c = V(- 0.05, 0.365, 0)
            lock([ c.clone().add(V(Math.cos(q) * 0.05, - 0.055, Math.sin(q) * 0.05)), c.clone().add(V(Math.cos(q + 0.4) * 0.092, 0.0, Math.sin(q + 0.4) * 0.092)), c.clone().add(V(Math.cos(q + 0.9) * 0.065, 0.07, Math.sin(q + 0.9) * 0.065)), c.clone().add(V(Math.cos(q + 1.4) * 0.01, 0.088, Math.sin(q + 1.4) * 0.01)) ], 0.04, 0.02, 9)
        }
        b.ell([ - 0.05, 0.365, 0 ], [ 0.082, 0.075, 0.082 ], base, { m, seg: 14 })
        b.lathe([ [ 0.292, 0.062, 0.062 ], [ 0.302, 0.084, 0.084 ], [ 0.322, 0.082, 0.082 ], [ 0.33, 0.06, 0.06 ] ], '#ffd34f', { m: m.clone().multiply(new THREE.Matrix4().makeTranslation(- 0.05, 0, 0)), seg: 18, sub: 3 })
        return
    }

    // From the side of the sheet round the back: long locks below, shorter ones over them with ends that stand out
    const long = o.cut === 'long' ? 0.30 : 0
    for(const [ count, layer ] of beanie ? [ [ 17, 0 ] ] : [ [ 19, 0 ], [ 16, 1 ], [ 12, 2 ] ])
        for(let i = 0; i < count; i++)
        {
            const start = beanie ? 1.5 : layer ? 1.25 : 1.12, yaw = start + (i + 0.5) / count * (2 * PI - 2 * start) + random(- 0.05, 0.05), w = Math.abs(fold(yaw)), way = Math.sign(fold(yaw))
            const turn = random(- 0.16, 0.16) + way * 0.10 * (1 - sm(1.2, 2.2, w)), from = beanie ? 1.3 : 0.10
            const e = end(w) * [ random(0.96, 1.04), random(0.70, 0.80), random(0.44, 0.54) ][layer], size = [ 0.98, 1.05, 1.09 ][layer]
            if(girl && layer < 2)
            {
                // Falls past the cheeks, the ends curl outwards
                const q = point(yaw, 1.66, size), out = V(Math.cos(yaw), 0, Math.sin(yaw)), fall = (layer ? 0.17 : 0.30) * random(0.9, 1.1) + long
                lock([ [ yaw, from, 1.02 ], [ yaw, 0.8, size + 0.01 ], q, q.clone().add(V(0, - fall * 0.5, 0)).addScaledVector(out, 0.004), q.clone().add(V(0, - fall * 0.86, 0)).addScaledVector(out, - 0.02), q.clone().add(V(0, - fall, 0)).addScaledVector(out, random(0.03, 0.075)).addScaledVector(V(- out.z, 0, out.x), random(- 0.05, 0.05)) ], layer ? 0.066 : 0.074, 0.021, 15)
            }
            else lock([ [ yaw, from, beanie ? 0.93 : 1.02 ], [ yaw, Math.max(from + 0.1, e * 0.42), size + 0.015 ], [ yaw + turn * 0.4, L(Math.max(from + 0.1, e * 0.42), e, 0.62), size + 0.01 ], [ yaw + turn, e, size + (boy || beanie ? random(0.04, 0.15) : 0.03) * (layer === 0 && w > 2.2 ? 0.2 : 1) ] ], [ 0.070, 0.066, 0.062 ][layer], 0.021)
        }
    if(! beanie) b.ell([ - 0.02, 0.443, 0 ], [ 0.10, 0.022, 0.10 ], base, { m, seg: 12 })
    else
    {
        // The back of the knitted hat: its outline is that of the drawing, it starts a little in front of the edge of the drawn half
        const knit = '#454347', groove = '#38363a', ribs = 46
        const back = (u, h, k) =>
        {
            const a = L(- 0.20, PI + 0.20, u), c = Math.cos(a), q = Math.max(0, (h - 0.12) / 0.345), w = Math.max(0.004, across(Math.min(0.44, h)) * Math.sqrt(Math.max(0, 1 - Math.pow(Math.max(0, (h - 0.40) / 0.075), 2))))
            const round = Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.9)
            return V(- round * L(0.33, 0.02, Math.pow(q, 2.6)) * k, h, c * w * k)
        }
        const stripes = (u) => Math.floor(u * ribs * 2) % 2 ? knit : groove
        b.part('Inside')
        b.open = true
        b.surf((u, v) => back(u, L(0.474, 0.10, Math.pow(v, 1.3)), 1.03), ribs * 2, 16, stripes, m)
        b.surf((u, v) => { const t = v * PI; return back(u, L(0.225, 0.055, v), 1.045 + 0.05 * Math.pow(Math.sin(t), 0.5)) }, ribs * 2, 10, stripes, m)
        b.open = false
        b.part('Body')
        b.uvs = null
    }
    if(o.band)
        b.limb([ - 1.45, - 1.0, - 0.5, 0, 0.5, 1.0, 1.45 ].map((q) => { const y = 0.05 + 0.40 * Math.cos(q), p = V(0.07, y, Math.sign(q) * Math.max(0, across(y) - 0.012)); return p }), [ 0.022, 0.027, 0.029, 0.029, 0.029, 0.027, 0.022 ], o.band, { m, seg: 8, n: 26 })
}

/* ---------------------------------------------------------------- animals */

const INK = '#2e2220', PINK = '#f9ada2'
const COATS = { cat: [ '#f3aa5c', '#fff3e0', '#dd8840' ], rabbit: [ '#fdf6ec', '#ffffff', '#ecdfcf' ], squirrel: [ '#cc7842', '#feebd1', '#a85b30' ], pigeon: [ '#97abc5', '#d2deec', '#7388a6' ] }

const HEADS = { cat: [ 0.13, 0.368, 0 ], rabbit: [ 0.03, 0.395, 0 ], squirrel: [ 0.03, 0.395, 0 ], pigeon: [ 0.1, 0.32, 0 ] }
const ANIMAL_BONES = {
    cat: [
        [ 'body', null, [ - 0.12, 0.14, 0 ] ], [ 'head', 'body', [ 0.09, 0.25, 0 ] ],
        [ 'tail1', 'body', [ - 0.18, 0.19, 0 ] ], [ 'tail2', 'tail1', [ - 0.29, 0.235, 0.02 ] ], [ 'tail3', 'tail2', [ - 0.33, 0.35, 0.04 ] ],
        [ 'legFL', 'body', [ 0.05, 0.14, - 0.075 ] ], [ 'legFR', 'body', [ 0.05, 0.14, 0.075 ] ], [ 'legBL', 'body', [ - 0.14, 0.14, - 0.075 ] ], [ 'legBR', 'body', [ - 0.14, 0.14, 0.075 ] ],
    ],
    rabbit: [ [ 'body', null, [ - 0.02, 0.03, 0 ] ], [ 'head', 'body', [ 0.01, 0.28, 0 ] ], [ 'earL', 'head', [ 0.01, 0.52, - 0.06 ] ], [ 'earR', 'head', [ 0.01, 0.52, 0.06 ] ], [ 'feet', null, [ 0.05, 0, 0 ] ] ],
    squirrel: [ [ 'body', null, [ 0, 0.03, 0 ] ], [ 'head', 'body', [ 0.01, 0.28, 0 ] ], [ 'tail1', null, [ - 0.08, 0.07, 0 ] ], [ 'tail2', 'tail1', [ - 0.28, 0.24, 0 ] ], [ 'tail3', 'tail2', [ - 0.26, 0.48, 0 ] ] ],
    pigeon: [ [ 'body', null, [ 0, 0.1, 0 ] ], [ 'head', 'body', [ 0.06, 0.23, 0 ] ], [ 'wingL', 'body', [ - 0.03, 0.225, - 0.095 ] ], [ 'wingR', 'body', [ - 0.03, 0.225, 0.095 ] ], [ 'legL', null, [ 0.01, 0.1, - 0.045 ] ], [ 'legR', null, [ 0.01, 0.1, 0.045 ] ] ],
}

function animal(palette, kind)
{
    const col = COATS[kind], hc = HEADS[kind], hr = kind === 'pigeon' ? [ 0.118, 0.118, 0.118 ] : [ 0.185, 0.17, 0.2 ]
    const spread = kind === 'pigeon' ? 0.62 : 0.52, look = kind === 'pigeon' ? 0.08 : 0, size = kind === 'pigeon' ? 0.62 : 1.12
    const on = (yaw, up) => V(Math.cos(up) * Math.cos(yaw) * hr[0], Math.sin(up) * hr[1], Math.cos(up) * Math.sin(yaw) * hr[2])
    const bones = [ ...ANIMAL_BONES[kind] ]
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
        for(const part of [ 'eye', 'lid' ]) bones.push([ `${part}${side}`, 'head', on(s * spread, look).multiplyScalar(0.95).add(V(...hc)).toArray() ])
    const b = new Builder(palette, bones)

    const eyes = () =>
    {
        const disc = (yaw, up, r, hex, lift = 0) =>
        {
            const p = on(yaw, up), n = V(p.x / hr[0] ** 2, p.y / hr[1] ** 2, p.z / hr[2] ** 2).normalize()
            p.addScaledVector(n, lift).add(V(...hc))
            const y = V(0, 1, 0).addScaledVector(n, - n.y).normalize()
            b.ell([ 0, 0, 0 ], r, hex, { seg: 12, m: new THREE.Matrix4().makeBasis(n, y, n.clone().cross(y)).setPosition(p) })
        }
        for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
        {
            const E = [ 0.012 * size, 0.04 * size, 0.029 * size ]
            b.w = { [`eye${side}`]: 1 }
            disc(s * spread, look, E, INK)
            disc(s * spread - 0.05, look + 0.13, [ E[0] * 0.8, E[1] * 0.34, E[2] * 0.36 ], '#ffffff', E[0] * 0.75)
            disc(s * spread + 0.07, look - 0.13, [ E[0] * 0.7, E[1] * 0.15, E[2] * 0.17 ], '#ffffff', E[0] * 0.8)
            b.w = { [`lid${side}`]: 1 }
            const arc = [ [ - 0.15, 0.0 ], [ 0, - 0.09 ], [ 0.15, 0.0 ] ].map(([ yaw, up ]) => on(s * spread + yaw, look + up).add(V(...hc)))
            b.limb(arc, [ 0.004 * size, 0.0055 * size, 0.004 * size ], INK, { seg: 5, n: 8 })
            b.w = { head: 1 }
            disc(s * (spread + 0.38), look - 0.33, [ 0.005, 0.018 * size, 0.026 * size ], PINK)
        }
    }

    if(kind === 'pigeon')
    {
        b.w = { body: 1 }
        b.ell([ 0, 0.168, 0 ], [ 0.145, 0.115, 0.12 ], (u, v) => Math.cos(u * 2 * PI) > 0.35 && v > 0.42 ? col[1] : col[0], { seg: 22, rot: [ 0, 0, 0.15 ] })
        b.ell([ 0.075, 0.235, 0 ], [ 0.09, 0.05, 0.092 ], '#7fc0ad', { seg: 14 })
        b.ell([ - 0.162, 0.168, 0 ], [ 0.075, 0.022, 0.05 ], col[2], { rot: [ 0, 0, - 0.15 ], seg: 10 })
        b.w = { head: 1 }
        b.ell(hc, hr, col[0], { seg: 20 })
        b.limb([ [ hc[0] + hr[0] - 0.02, hc[1] - 0.008, 0 ], [ hc[0] + hr[0] + 0.035, hc[1] - 0.022, 0 ] ], [ 0.021, 0.0063 ], '#f6ac45', { seg: 8 })
        eyes()
        for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
        {
            b.w = { [`wing${side}`]: 1 }
            b.ell([ - 0.03, 0.179, s * 0.108 ], [ 0.104, 0.069, 0.03 ], col[2], { rot: [ s * 0.12, 0, 0.22 ], seg: 14 })
            b.w = { [`leg${side}`]: 1 }
            b.limb([ [ 0.01, 0.1, s * 0.045 ], [ 0.012, 0.012, s * 0.045 ] ], [ 0.011, 0.011 ], '#f39467', { seg: 6 })
            b.ell([ 0.03, 0.01, s * 0.045 ], [ 0.036, 0.011, 0.026 ], '#f39467', { seg: 8 })
        }
        return b
    }

    if(kind === 'cat')
    {
        const h = 0.178, r = [ 0.17, 0.135, 0.13 ]
        b.w = { body: 1 }
        b.ell([ - 0.05, h, 0 ], r, (u, v) =>
        {
            const front = Math.cos(u * 2 * PI)
            return v > 0.72 ? col[1] : v < 0.62 && Math.floor((front * r[0] * Math.sin(v * PI) + 1) * 21) % 3 === 0 && front < 0.55 ? col[2] : col[0]
        }, { seg: 36 })
        for(const [ x, end ] of [ [ 0.05, 'F' ], [ - 0.14, 'B' ] ])
            for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
            {
                b.w = { [`leg${end}${side}`]: 1 }
                b.limb([ [ x, 0.175, s * 0.075 ], [ x, 0.1, s * 0.075 ], [ x, 0.034, s * 0.075 ] ], [ 0.048, 0.042, 0.042 ], col[0], { seg: 10 })
                b.ell([ x + 0.0147, 0.0294, s * 0.075 ], [ 0.0567, 0.0294, 0.0462 ], col[1], { seg: 12 })
            }
        b.limb([ [ - 0.18, 0.198, 0 ], [ - 0.3, 0.228, 0.02 ], [ - 0.33, 0.358, 0.04 ], [ - 0.27, 0.458, 0.05 ] ], [ 0.036, 0.036, 0.038, 0.036 ], (t) => t > 0.78 ? col[1] : Math.floor(t * 9) % 2 ? col[2] : col[0],
            { seg: 10, n: 22, w: (t) => { const x = sm(0.2, 0.45, t), y = sm(0.55, 0.8, t); return { tail1: 1 - x, tail2: x * (1 - y), tail3: x * y } } })
    }
    else
    {
        b.w = { body: 1 }
        b.ell([ 0, 0.15, 0 ], [ 0.13, 0.155, 0.135 ], (u, v) => Math.cos(u * 2 * PI) > 0.5 && v > 0.25 ? col[1] : col[0], { seg: 26 })
        for(const s of [ - 1, 1 ])
        {
            b.w = { [kind === 'rabbit' ? 'feet' : 'body']: 1 }
            b.ell([ 0.07, 0.03, s * 0.085 ], [ 0.075, 0.03, 0.038 ], col[1], { seg: 12 })
            b.w = { body: 1 }
            b.ell([ 0, 0.075, s * 0.1 ], [ 0.075, 0.075, 0.045 ], col[0], { seg: 12 })
            b.limb([ [ 0.04, 0.205, s * 0.095 ], [ 0.11, 0.17, s * 0.075 ], [ 0.15, 0.19, s * 0.032 ] ], [ 0.036, 0.034, 0.034 ], col[0], { seg: 8 })
        }
        if(kind === 'rabbit') b.ell([ - 0.13, 0.09, 0 ], [ 0.055, 0.055, 0.055 ], '#ffffff', { seg: 12 })
        else
        {
            b.ell([ 0.175, 0.21, 0 ], [ 0.035, 0.04, 0.035 ], '#b8803f', { seg: 10 })
            b.ell([ 0.175, 0.24, 0 ], [ 0.04, 0.02, 0.04 ], '#7b4e2a', { seg: 10 })
            b.limb([ [ - 0.08, 0.07, 0 ], [ - 0.24, 0.1, 0 ], [ - 0.3, 0.32, 0 ], [ - 0.24, 0.53, 0 ], [ - 0.33, 0.6, 0 ], [ - 0.38, 0.5, 0 ] ], [ 0.05, 0.1, 0.125, 0.115, 0.08, 0.04 ], (t) => t > 0.8 ? col[1] : col[0],
                { seg: 16, n: 26, w: (t) => { const x = sm(0.18, 0.42, t), y = sm(0.48, 0.72, t); return { tail1: 1 - x, tail2: x * (1 - y), tail3: x * y } } })
        }
    }

    // Head: muzzle, nose, mouth, ears
    b.w = { head: 1 }
    b.ell(hc, hr, (u, v) =>
    {
        const q = - u * 2 * PI
        return kind === 'cat' && v < 0.3 && v > 0.08 && Math.abs(Math.sin(q)) < 0.75 && Math.cos(q) > 0 && Math.floor((Math.sin(q) + 2) * 4.5) % 2 === 0 ? col[2] : col[0]
    }, { seg: 34 })
    eyes()
    const mz = 0.062, my = hc[1] - hr[1] * 0.34, mx = hc[0] + hr[0] * 0.86, nx = mx + mz * 0.68
    b.ell([ mx, my, 0 ], [ mz * 0.7, mz * 0.62, mz * 1.05 ], col[1], { seg: 14 })
    b.ell([ nx, my + mz * 0.32, 0 ], [ 0.010, 0.010, 0.0145 ], kind === 'squirrel' ? '#6b3a26' : '#ef8580', { seg: 8 })
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        b.limb([ [ nx, my + mz * 0.05, 0 ], [ nx - 0.001, my - mz * 0.2, s * 0.013 ], [ nx - 0.008, my - mz * 0.1, s * 0.026 ] ], [ 0.0032, 0.0042, 0.0032 ], INK, { seg: 5, n: 6 })
        if(kind === 'cat')
        {
            const ear = (x) => new THREE.Matrix4().makeRotationX(s * 0.3).setPosition(hc[0] + x, hc[1] + hr[1] * 0.76, s * hr[2] * 0.58)
            b.lathe([ [ - 0.03, 0.045, 0.068 ], [ 0.03, 0.038, 0.054 ], [ 0.085, 0.018, 0.024 ], [ 0.1, 0.003, 0.003 ] ], col[0], { m: ear(- 0.01), seg: 14, sub: 3 })
            b.lathe([ [ - 0.02, 0.02, 0.044 ], [ 0.03, 0.02, 0.032 ], [ 0.07, 0.006, 0.008 ] ], PINK, { m: ear(0.022), seg: 12, sub: 3 })
        }
        if(kind === 'rabbit')
        {
            const y = hc[1] + hr[1] * 0.72
            b.w = { [`ear${side}`]: 1 }
            b.limb([ [ hc[0] - 0.02, y, s * 0.06 ], [ hc[0] - 0.03, y + 0.1485, s * 0.085 ], [ hc[0] - 0.06, y + 0.27, s * 0.1 ] ], [ 0.034, 0.054, 0.034 ], col[0], { seg: 12 })
            b.limb([ [ hc[0] + 0.01, y + 0.0594, s * 0.07 ], [ hc[0] + 0.006, y + 0.1485, s * 0.085 ], [ hc[0] - 0.028, y + 0.248, s * 0.098 ] ], [ 0.016, 0.03, 0.014 ], PINK, { seg: 8 })
            b.w = { head: 1 }
        }
        if(kind === 'squirrel')
        {
            b.ell([ hc[0] - 0.02, hc[1] + hr[1] * 0.95, s * hr[2] * 0.55 ], [ 0.03, 0.062, 0.036 ], col[2], { rot: [ s * 0.25, 0, 0 ], seg: 12 })
            b.ell([ hc[0] - 0.002, hc[1] + hr[1] * 0.94, s * hr[2] * 0.55 ], [ 0.018, 0.042, 0.022 ], PINK, { rot: [ s * 0.25, 0, 0 ], seg: 10 })
        }
    }
    return b
}

export async function buildCharacters(log = console.log, pictureUrl = './drawing.png', piecesUrl = './drawing.json')
{
    const palette = new Palette()
    const plain = new THREE.MeshStandardMaterial({ name: 'yg cartoon', roughness: 1, metalness: 0 })
    const faces = await new THREE.TextureLoader().loadAsync(pictureUrl)
    const pieces = await (await fetch(piecesUrl)).json()
    faces.colorSpace = THREE.SRGBColorSpace
    faces.flipY = false
    const face = new THREE.MeshStandardMaterial({ name: 'yg cartoon face', map: faces, roughness: 1, metalness: 0, alphaTest: 0.5 })
    const scene = new THREE.Scene()
    const all = [ ...Object.entries(PEOPLE).map(([ name, o ]) => [ name, person(palette, name, o, pieces) ]), ...Object.keys(COATS).map((kind) => [ kind, animal(palette, kind) ]) ]
    for(const [ name, builder ] of all)
    {
        scene.add(builder.build(name, { plain, face }))
        log(`${name}: ${Object.entries(builder.parts).map(([ part, data ]) => `${part} ${data.index.length / 3}`).join(', ')} triangles, ${builder.bones.length} bones`)
    }
    plain.map = palette.texture()
    log(`${palette.list.length} colours`)
    return scene
}
