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

/** All the colours in one tiny picture, 4 x 4 pixels each */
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
        canvas.width = canvas.height = 64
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

class Builder
{
    // bones: [ name, parent, [ x, y, z ] ]
    constructor(palette, bones)
    {
        this.palette = palette
        this.bones = bones
        this.w = { [bones[0][0]]: 1 }                            // weights of what is being made: { bone: weight } or (u, v, point) => weights
        this.position = []; this.normal = []; this.uv = []; this.joints = []; this.weights = []; this.index = []
    }

    // Surface f(u, v) => point, one colour or (u, v) => colour for each face. Wrapped by matrix m
    surf(f, nu, nv, hex, m = null, w = this.w)
    {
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
        let volume = 0
        for(let j = 0; j < nv; j++)
            for(let i = 0; i < nu; i++)
            {
                const k = j * (nu + 1) + i, [ a, b, c, d ] = [ P[k], P[k + 1], P[k + nu + 1], P[k + nu + 2] ]
                const c1 = b.clone().sub(a).cross(c.clone().sub(a)), c2 = d.clone().sub(b).cross(c.clone().sub(b))
                const part = c1.dot(a.clone().sub(center)) + c2.dot(d.clone().sub(center))
                volume += c1.dot(N[k]) >= 0 ? part : - part
            }
        if(volume < 0) N.forEach((n) => n.negate())

        const cache = new Map()
        const put = (k, color) =>
        {
            const key = `${k}${color}`
            if(cache.has(key)) return cache.get(key)
            const p = P[k].clone(), n = N[k].clone()
            if(m) { p.applyMatrix4(m); n.transformDirection(m) }
            this.position.push(p.x, p.y, p.z); this.normal.push(n.x, n.y, n.z); this.uv.push(...this.palette.uv(color))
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
                for(const t of front ? [ [ a, b, c ], [ b, d, c ] ] : [ [ a, c, b ], [ b, c, d ] ])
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
    limb(points, radii, hex, { m = null, seg = 10, n = 0, w = null } = {})
    {
        const curve = new THREE.CatmullRomCurve3(points.map((p) => p.isVector3 ? p : V(...p)), false, 'centripetal')
        const steps = n || points.length * 5
        const frames = curve.computeFrenetFrames(steps, false)
        const radius = (t) => { const x = Math.min(0.9999, Math.max(0, t)) * (radii.length - 1), i = Math.floor(x), k = x - i; return L(radii[i], radii[i + 1], k * k * (3 - 2 * k)) }
        const cap = 0.18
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

    build(name, material)
    {
        const geometry = new THREE.BufferGeometry()
        geometry.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3))
        geometry.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3))
        geometry.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2))
        geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(this.joints, 4))
        geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(this.weights, 4))
        geometry.setIndex(this.index)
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
        const mesh = new THREE.SkinnedMesh(geometry, material)
        mesh.name = `${name}Body`
        root.add(mesh)
        mesh.bind(new THREE.Skeleton(this.bones.map(([ bone ]) => bones[bone])), new THREE.Matrix4())
        return root
    }
}

/* ---------------------------------------------------------------- people */

const PEOPLE = {
    walkerA: { skin: '#f6c29b', hair: '#bd5a2e', top: '#5c8a56', trim: '#47703f', pants: '#6f93bd', shoe: '#8a5238', cut: 'pony', neck: 'turtle' },
    walkerB: { skin: '#fbcfa8', hair: '#523829', top: '#f3e6ca', trim: '#dfcca8', pants: '#4a6488', shoe: '#f7efe0', cut: 'short', neck: 'hood' },
    walkerC: { skin: '#b17249', hair: '#38271f', top: '#d9735c', trim: '#b95c48', pants: '#d6b88d', shoe: '#5f9490', cut: 'bun', neck: 'open', shirt: '#fdf3de' },
    sitterA: { skin: '#f9c9a2', hair: '#3f2e2a', top: '#eeb24a', stripe: '#fbe6af', trim: '#d9982f', pants: '#7d7a4c', shoe: '#6a5a44', cut: 'bob', neck: 'round', glasses: '#4a352c' },
    sitterB: { skin: '#fbd3b0', hair: '#f0c670', top: '#a886c4', trim: '#8f6cab', pants: '#5d5870', shoe: '#c4626a', cut: 'long', neck: 'round', band: '#8f6cab' },
    sitterC: { skin: '#f7c39b', hair: '#c2beb7', top: '#45796d', trim: '#356056', pants: '#7e746c', shoe: '#5f4a40', cut: 'short', neck: 'open', shirt: '#fdf3de', old: true },
    // The cyclist has longer legs and arms: they reach the pedals and the handlebar
    rider: { skin: '#fbcfa8', hair: '#5a3626', top: '#3f74b8', trim: '#2f5b96', pants: '#3f485f', shoe: '#f1ebdd', cut: 'bowl', neck: 'round', thigh: 0.4, shin: 0.4, arm: 0.215, fore: 0.215 },
}

const HEAD = [ 0.39, 0.37, 0.41 ], HAND = 0.074, SHOE = [ 0.145, 0.082, 0.098 ]
const TORSO = [ [ 0.30, 0.02, 0.02 ], [ 0.31, 0.15, 0.17 ], [ 0.36, 0.19, 0.215 ], [ 0.47, 0.185, 0.215 ], [ 0.6, 0.165, 0.2 ], [ 0.72, 0.135, 0.17 ], [ 0.79, 0.09, 0.12 ], [ 0.82, 0.03, 0.03 ] ]

function person(palette, name, o)
{
    const hipY = 0.44, hipZ = 0.095, thigh = o.thigh ?? 0.175, shin = o.shin ?? 0.17, ankleY = hipY - thigh - shin
    const arm = o.arm ?? 0.15, fore = o.fore ?? 0.15, shoulder = [ 0, 0.71, 0.155 ]
    const down = V(0, - Math.cos(0.36), Math.sin(0.36))         // the arms hang a little away from the body
    const head = V(0.02, 1.18, 0)
    const bones = [ [ 'hips', null, [ 0, 0.42, 0 ] ], [ 'chest', 'hips', [ 0, 0.5, 0 ] ], [ 'head', 'chest', [ 0, 0.83, 0 ] ] ]
    const eye = [ 0.47, - 0.13 ]
    const places = {}
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        const a = V(shoulder[0], shoulder[1], s * shoulder[2]), d = V(0, down.y, s * down.z)
        const e = a.clone().addScaledVector(d, arm), h = e.clone().addScaledVector(d, fore)
        places[side] = { s, a, e, h, d }
        bones.push([ `arm${side}`, 'chest', a.toArray() ], [ `fore${side}`, `arm${side}`, e.toArray() ], [ `hand${side}`, `fore${side}`, h.toArray() ])
        bones.push([ `thigh${side}`, 'hips', [ 0, hipY, s * hipZ ] ], [ `shin${side}`, `thigh${side}`, [ 0, hipY - thigh, s * hipZ ] ], [ `foot${side}`, `shin${side}`, [ 0, ankleY, s * hipZ ] ])
        for(const part of [ 'eye', 'lid' ]) bones.push([ `${part}${side}`, 'head', facePoint(s * eye[0], PI / 2 - eye[1], 0.95).add(head).toArray() ])
    }
    const b = new Builder(palette, bones)

    // Body
    const top = TORSO.at(- 1)[0], bottom = TORSO[0][0], tall = top - bottom
    b.w = (u, v, p) => { const c = sm(0.36, 0.58, p.y); return { hips: 1 - c, chest: c } }
    b.lathe(TORSO, (angle, y) =>
    {
        const f = (y - bottom) / tall
        if(o.neck === 'open' && Math.abs(angle) < 0.36) return o.shirt
        if(f < 0.13) return o.trim
        return o.stripe && Math.floor(f * 7) % 2 ? o.stripe : o.top
    }, { seg: 34, sub: 4 })
    b.w = { chest: 1 }
    if(o.neck === 'turtle')
        b.lathe([ [ top - 0.1 * tall, 0.075, 0.1 ], [ top - 0.05 * tall, 0.115, 0.145 ], [ top + 0.02 * tall, 0.115, 0.145 ], [ top + 0.05 * tall, 0.075, 0.1 ] ], o.trim, { seg: 24, sub: 3 })
    if(o.neck === 'hood')
    {
        const [ y, rx, rz ] = TORSO.at(- 3)
        b.limb([ [ rx * 0.95, y - 0.02 * tall, - rz * 0.5 ], [ rx * 0.1, y + 0.07 * tall, - rz * 1.02 ], [ - rx * 1.1, y + 0.04 * tall, 0 ], [ rx * 0.1, y + 0.07 * tall, rz * 1.02 ], [ rx * 0.95, y - 0.02 * tall, rz * 0.5 ] ], [ 0.03, 0.052, 0.075, 0.052, 0.03 ], o.trim)
        for(const s of [ - 1, 1 ]) b.limb([ [ rx * 1.12, y - 0.03 * tall, s * 0.045 ], [ rx * 1.32, y - 0.2 * tall, s * 0.05 ] ], [ 0.009, 0.011 ], '#fffaf0', { seg: 6 })
    }

    for(const [ side, { s, a, e, h, d } ] of Object.entries(places))
    {
        const T = `thigh${side}`, S = `shin${side}`, F = `foot${side}`, A = `arm${side}`, E = `fore${side}`, N = `hand${side}`

        // Leg, turn-up, shoe
        const hip = V(0, hipY, s * hipZ), knee = V(0, hipY - thigh, s * hipZ), ankle = V(0, ankleY, s * hipZ)
        const half = thigh / (thigh + shin), soft = o.thigh ? 0.11 : 0.2
        b.limb([ hip, knee, ankle ], [ 0.098, 0.09, 0.083 ], o.pants, { seg: 14, n: 14, w: (t) =>
        {
            const low = sm(half - soft, half + soft, t), up = 0.45 * (1 - sm(0, 0.18, t))
            return { hips: up, [T]: (1 - low) * (1 - up), [S]: low }
        } })
        b.w = { [S]: 1 }
        b.limb([ ankle.clone().add(V(0, 0.034, 0)), ankle.clone().add(V(0, - 0.004, 0)) ], [ 0.092, 0.092 ], mixHex(o.pants, '#ffffff', 0.09), { seg: 14 })
        const M = new THREE.Matrix4().makeTranslation(- 0.02, ankleY - 0.095, s * hipZ), [ sx, sy, sz ] = SHOE
        b.w = { [F]: 1 }
        b.ell([ sx * 0.32, sy * 0.95, 0 ], [ sx, sy, sz ], o.shoe, { m: M, seg: 18, shape: (p) => { p.y = Math.max(- sy * 0.72, p.y); p.y *= p.x > 0 ? 1 - 0.18 * p.x / sx : 1; return p } })
        b.ell([ sx * 0.32, sy * 0.3, 0 ], [ sx, sy * 0.34, sz * 1.03 ], '#fff6e6', { m: M, seg: 18 })

        // Arm, cuff, hand with a thumb
        const wrist = h.clone().addScaledVector(d, - 0.028)
        const bend = arm / (arm + fore)
        b.limb([ a, e, wrist ], [ 0.075, 0.068, 0.062 ], o.stripe ? (t) => Math.floor(t * 5) % 2 ? o.stripe : o.top : o.top, { seg: 12, n: 12, w: (t) =>
        {
            const low = sm(bend - 0.2, bend + 0.24, t), up = 0.2 * (1 - sm(0, 0.16, t))
            return { chest: up, [A]: (1 - low) * (1 - up), [E]: low }
        } })
        b.w = { [E]: 1 }
        b.limb([ wrist.clone().addScaledVector(d, - 0.014), wrist ], [ 0.069, 0.069 ], o.trim, { seg: 12 })
        b.w = { [N]: 1 }
        const palm = h.clone().addScaledVector(d, HAND * 0.45)
        b.ell(palm.toArray(), [ HAND, HAND * 1.08, HAND * 0.86 ], o.skin, { seg: 14 })
        b.ell(palm.clone().add(V(HAND * 0.62, HAND * 0.35, - s * HAND * 0.3)).toArray(), [ HAND * 0.42, HAND * 0.5, HAND * 0.38 ], o.skin, { seg: 8 })
    }

    b.w = { head: 1 }
    face(b, o, new THREE.Matrix4().makeTranslation(...head.toArray()), eye)
    return b
}

// The head: a soft box, a little fuller at the cheeks. yaw: 0 = front, + = right; polar: 0 = top
function facePoint(yaw, polar, k = 1)
{
    const q = Math.sin(polar), y = Math.cos(polar)
    const w = 1 + 0.07 * sm(0.1, - 0.5, y) - 0.02 * sm(- 0.5, - 1, y)
    const e = Math.pow(Math.pow(Math.abs(q), 2.35) + Math.pow(Math.abs(y), 2.35), - 1 / 2.35)
    return V(Math.cos(yaw) * q * HEAD[0] * w * e * k, y * HEAD[1] * e * k, Math.sin(yaw) * q * HEAD[2] * w * e * k)
}

function face(b, o, m, eye)
{
    const [ rx, ry, rz ] = HEAD
    const on = (yaw, up) => facePoint(yaw, PI / 2 - up)
    const normal = (yaw, up) => { const p = on(yaw, up); return V(p.x / rx / rx, p.y / ry / ry, p.z / rz / rz).normalize() }
    const disc = (yaw, up, r, hex, lift = 0) =>
    {
        const n = normal(yaw, up), p = on(yaw, up).addScaledVector(n, lift)
        const y = V(0, 1, 0).addScaledVector(n, - n.y).normalize()
        b.ell([ 0, 0, 0 ], r, hex, { m: m.clone().multiply(new THREE.Matrix4().makeBasis(n, y, n.clone().cross(y)).setPosition(p)), seg: 14 })
    }
    const line = (points, r, hex) => b.limb(points.map(([ yaw, up ]) => on(yaw, up).addScaledVector(normal(yaw, up), r * 0.2)), [ r * 0.75, r, r * 0.75 ], hex, { m, seg: 6, n: 8 })
    const dark = o.skin === PEOPLE.walkerC.skin
    const blush = dark ? '#d0775a' : '#f9a08d', lips = dark ? '#6b3026' : '#a9493c', brow = mixHex(o.hair, '#000000', 0.3), ink = '#2e2220'

    b.surf((u, v) => facePoint(- u * 2 * PI, v * PI), 32, 20, o.skin, m)
    for(const [ s, side ] of [ [ - 1, 'L' ], [ 1, 'R' ] ])
    {
        const [ y, e ] = [ s * eye[0], eye[1] ]
        b.w = { [`eye${side}`]: 1 }
        disc(y, e, [ 0.014, 0.085, 0.056 ], ink)
        disc(y, e - 0.08, [ 0.015, 0.036, 0.038 ], '#6d4330', 0.0012)
        disc(y - 0.05, e + 0.10, [ 0.010, 0.030, 0.024 ], '#ffffff', 0.012)
        disc(y + 0.055, e - 0.11, [ 0.008, 0.014, 0.012 ], '#ffffff', 0.013)
        b.w = { [`lid${side}`]: 1 }
        line([ [ y - 0.15, e - 0.02 ], [ y, e - 0.10 ], [ y + 0.15, e - 0.02 ] ], 0.0115, ink)       // the eye when it is shut
        b.w = { head: 1 }
        line([ [ y + s * 0.10, e + 0.19 ], [ y + s * 0.17, e + 0.15 ], [ y + s * 0.23, e + 0.17 ] ], 0.0075, ink)
        line([ [ y - s * 0.12, e + 0.47 ], [ y, e + 0.48 ], [ y + s * 0.13, e + 0.40 ] ], 0.010, brow)
        disc(s * 0.80, - 0.38, [ 0.008, 0.034, 0.052 ], blush)
        if(o.cut !== 'bob' && o.cut !== 'long') b.ell([ 0, - 0.06 * ry / 0.3, s * rz ], [ 0.045, 0.075, 0.0375 ], o.skin, { m, seg: 12 })
        if(o.old) line([ [ s * 0.02, - 0.313 ], [ s * 0.15, - 0.342 ], [ s * 0.27, - 0.285 ] ], 0.0234, o.hair)
    }
    disc(0, - 0.29, [ 0.015, 0.012, 0.016 ], mixHex(o.skin, blush, 0.6))
    line([ [ - 0.11, - 0.42 ], [ 0, - 0.475 ], [ 0.11, - 0.42 ] ], 0.0095, lips)

    // Hair: a shell over the head that ends at the polar angle length(|yaw|, yaw). drop: hangs straight down below the widest point
    const abs = (y) => Math.abs(Math.atan2(Math.sin(y), Math.cos(y)))
    const shell = (length, { thick = 0.13, groove = 0, waves = 0, drop = false, scallop = 0, count = 9, seg = 64, rows = 18 } = {}) => b.surf((u, v) =>
    {
        const y = - u * 2 * PI, w = abs(y)
        let end = length(w, Math.atan2(Math.sin(y), Math.cos(y)))
        if(scallop) end -= scallop * (1 - Math.pow(Math.abs(Math.sin(y * count / 2 + 0.4)), 0.7)) * (1 - sm(1.2, 1.6, w) * 0.6)
        const edge = Math.sqrt(Math.max(0, 1 - Math.pow(v, 7))), q = v * end
        const k = 1 + thick * edge * (1 + groove * Math.cos(y * waves)) - 0.03 * (1 - edge)
        if(!drop || q <= PI / 2) return facePoint(y, q, k)
        const p = facePoint(y, PI / 2, k), f = q - PI / 2, close = 1 - 0.1 * f * f
        p.y -= f * ry * 1.05; p.x *= close; p.z *= close
        return p
    }, seg, rows, o.hair, m)
    const fringe = 0.36 * PI * 1.02, size = rx / 0.36
    const lock = (points, radii) => b.limb(points.map(([ y, q, k ]) => facePoint(y, q, k)), radii.map((r) => r * size), o.hair, { m, seg: 8 })

    if(o.cut === 'short')
    {
        shell((w, y) => L(fringe + 0.10 * Math.sin(y * 2.2 + 0.6), L(1.55, 2.15, sm(1.7, 2.6, w)), sm(0.75, 1.25, w)), { scallop: 0.16, count: 8, groove: 0.18, waves: 8 })
        b.ell([ rx * 0.25, ry * 1.07, 0.05 * rz ], [ rx * 0.42, ry * 0.2, rz * 0.4 ], o.hair, { m, rot: [ 0.25, 0, 0.25 ] })
    }
    if(o.cut === 'bowl')
    {
        shell((w) => L(fringe + 0.10, L(1.72, 1.98, sm(1.6, 2.5, w)), sm(0.72, 1.3, w)), { thick: 0.20, groove: 0.018, waves: 26, seg: 78 })
        lock([ [ 0, 0.02, 1.17 ], [ 0.5, 0.10, 1.29 ], [ 1.2, 0.2, 1.30 ] ], [ 0.025, 0.022, 0.008 ])
    }
    if(o.cut === 'pony')
    {
        shell((w, y) => L(fringe + 0.16 * Math.sin(y + 0.9), L(1.62, 2.1, sm(1.7, 2.6, w)), sm(0.8, 1.3, w)), { scallop: 0.09, count: 6, groove: 0.05, waves: 6 })
        b.limb([ [ - rx * 0.5, ry * 1.0, 0 ], [ - rx * 0.80, ry * 1.32, 0 ], [ - rx * 1.28, ry * 1.18, 0 ], [ - rx * 1.52, ry * 0.55, 0 ], [ - rx * 1.45, - ry * 0.1, 0 ] ], [ 0.065, 0.115, 0.135, 0.10, 0.018 ].map((r) => r * size), o.hair, { m, seg: 12 })
        b.ell([ - rx * 0.56, ry * 1.1, 0 ], [ rx * 0.24, ry * 0.09, rz * 0.24 ], '#ffd27a', { m, rot: [ 0, 0, 0.6 ] })
        for(const s of [ - 1, 1 ]) b.limb([ [ rx * 0.42, ry * 0.25, s * rz * 0.98 ], [ rx * 0.42, - ry * 0.1, s * rz * 1.06 ], [ rx * 0.36, - ry * 0.42, s * rz * 0.99 ] ], [ 0.054, 0.054, 0.013 ], o.hair, { m })
    }
    if(o.cut === 'bun')
    {
        shell((w) => L(fringe * 0.86, L(1.6, 2.1, sm(1.7, 2.6, w)), sm(0.7, 1.4, w)), { groove: 0.12, waves: 14, thick: 0.11 })
        b.ell([ - rx * 0.25, ry * 1.22, 0 ], [ rx * 0.46, ry * 0.4, rz * 0.42 ], o.hair, { m })
        b.ell([ - rx * 0.22, ry * 1.0, 0 ], [ rx * 0.42, ry * 0.12, rz * 0.4 ], '#ffd27a', { m, rot: [ 0, 0, 0.18 ] })
        for(const s of [ - 1, 1 ]) b.limb([ [ rx * 0.5, ry * 0.3, s * rz * 0.92 ], [ rx * 0.5, - ry * 0.05, s * rz * 1.04 ], [ rx * 0.42, - ry * 0.4, s * rz * 0.97 ] ], [ 0.033, 0.038, 0.011 ], o.hair, { m })
    }
    if(o.cut === 'bob')
        shell((w) => L(fringe + 0.02, 2.3, sm(0.72, 0.98, w)), { drop: true, scallop: 0.07, count: 10, thick: 0.14, seg: 78 })
    if(o.cut === 'long')
    {
        shell((w, y) => L(fringe - 0.05 + 0.22 * Math.sin(- y + 0.4), 2.95, sm(0.75, 1.02, w)), { drop: true, thick: 0.14, groove: 0.12, waves: 9, seg: 78, rows: 22 })
        b.limb([ - 1.35, - 0.7, 0, 0.7, 1.35 ].map((q) => facePoint(PI / 2 * Math.sign(q), Math.abs(q), 1.17).add(V(rx * 0.12, 0, 0))), [ 0.03, 0.039, 0.039, 0.039, 0.03 ], o.band, { m, seg: 8, n: 22 })
    }
    if(o.glasses)
    {
        const R = 0.118, r = 0.0125, e = - 0.12
        const rims = [ - 1, 1 ].map((s) =>
        {
            const n = normal(s * eye[0], e), p = on(s * eye[0], e).addScaledVector(n, 0.03)
            const y = V(0, 1, 0).addScaledVector(n, - n.y).normalize(), z = n.clone().cross(y)
            b.surf((u, v) =>
            {
                const q = u * 2 * PI, w = v * 2 * PI, d = R + r * Math.cos(w)
                return p.clone().addScaledVector(y, Math.sin(q) * d).addScaledVector(z, Math.cos(q) * d).addScaledVector(n, r * Math.sin(w))
            }, 26, 6, o.glasses, m)
            return p
        })
        b.limb([ rims[0].clone().add(V(0.012, 0.01, R * 0.95)), V(rx * 1.06, rims[0].y + 0.02, 0), rims[1].clone().add(V(0.012, 0.01, - R * 0.95)) ], [ r, r, r ], o.glasses, { m, seg: 6 })
    }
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

export function buildCharacters(log = console.log)
{
    const palette = new Palette()
    const material = new THREE.MeshStandardMaterial({ name: 'yg cartoon', roughness: 1, metalness: 0 })
    const scene = new THREE.Scene()
    const all = [ ...Object.entries(PEOPLE).map(([ name, o ]) => [ name, person(palette, name, o) ]), ...Object.keys(COATS).map((kind) => [ kind, animal(palette, kind) ]) ]
    for(const [ name, builder ] of all)
    {
        scene.add(builder.build(name, material))
        log(`${name}: ${builder.position.length / 3} points, ${builder.index.length / 3} triangles, ${builder.bones.length} bones`)
    }
    material.map = palette.texture()
    log(`${palette.list.length} colours`)
    return scene
}
