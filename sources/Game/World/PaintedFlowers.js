// Painted flowers of the flower road and the growth path.
// Every flower head is a small bent sheet with a flower drawn on it (drawn here, no image files)
import * as THREE from 'three/webgpu'
import { attribute, color, float, hash, instanceIndex, mix, positionLocal, sin, texture, uniform, uv, vec3 } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { Game } from '../Game.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
let seed = 11
const rnd = (a = 0, b = 1) => { seed = (seed * 16807) % 2147483647; return a + seed / 2147483647 * (b - a) }
const TAU = Math.PI * 2
// Wind: slow waves that run over the field, a little trembling on top. The root stays where it is
const time = uniform(0); let clock = false
const sway = () =>
{
    const p = positionLocal, k = p.y.max(0).pow(1.5), gust = sin(time.mul(0.55).add(p.x.mul(0.10)).sub(p.z.mul(0.06))).mul(0.5).add(0.6)
    const wave = sin(time.mul(1.9).sub(p.x.mul(0.42)).add(p.z.mul(0.25))).mul(0.085).add(0.05), shiver = sin(time.mul(5.3).add(p.x.mul(2.7)).add(p.z.mul(3.1))).mul(0.014)
    return p.add(vec3(wave.mul(gust).add(shiver).mul(k), 0, sin(time.mul(1.3).add(p.x.mul(0.5))).mul(0.03).mul(k)))
}

/* ---------- drawing ---------- */
const petal = (x, l, w, o, notch = 0) =>
{
    // Along +x from 0 to l
    x.beginPath(); x.moveTo(l * 0.08, 0)
    x.bezierCurveTo(l * 0.25, - w * (o.slim ?? 0.75), l * 0.72, - w * 1.12, l * (1 - notch * 0.4), - w * (notch ? 0.5 : 0.12))
    if(notch) { x.quadraticCurveTo(l * 1.02, - w * 0.25, l * (0.97 - notch * 0.5), 0); x.quadraticCurveTo(l * 1.02, w * 0.25, l * (1 - notch * 0.4), w * 0.5) }
    else x.quadraticCurveTo(l * 1.02, 0, l, w * 0.12)
    x.bezierCurveTo(l * 0.72, w * 1.12, l * 0.25, w * (o.slim ?? 0.75), l * 0.08, 0)
    const g = x.createLinearGradient(0, 0, l, 0); g.addColorStop(0, o.base); g.addColorStop(0.45, o.mid); g.addColorStop(1, o.tip); x.fillStyle = g; x.fill()
    x.strokeStyle = o.edge; x.lineWidth = o.line ?? 2.6; x.globalAlpha = 0.62; x.stroke()
    x.globalAlpha = 0.30; x.lineWidth = 2; for(const k of o.veins ?? [ - 0.3, 0, 0.3 ]) { x.beginPath(); x.moveTo(l * 0.22, w * k * 0.4); x.quadraticCurveTo(l * 0.5, w * k * 1.5, l * 0.84, w * k * 1.1); x.stroke() }
    x.globalAlpha = 1
}
// Tulip seen from the side
const tulip = (x, R, o) =>
{
    const leaf = (w, h, turn, a, b) => { x.save(); x.translate(0, R * 0.72); x.rotate(turn); x.beginPath(); x.moveTo(0, 0); x.bezierCurveTo(- w * R, - R * 0.2, - w * R * 0.95, - h * R * 0.75, 0, - h * R); x.bezierCurveTo(w * R * 0.95, - h * R * 0.75, w * R, - R * 0.2, 0, 0); const g = x.createLinearGradient(0, 0, 0, - h * R); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fill(); x.strokeStyle = o.edge; x.globalAlpha = 0.6; x.lineWidth = 3.4; x.stroke(); x.restore() }
    leaf(0.42, 1.42, - 0.16, o.base, o.mid); leaf(0.42, 1.42, 0.16, o.base, o.mid); leaf(0.5, 1.3, - 0.36, o.base, o.tip); leaf(0.5, 1.3, 0.36, o.base, o.tip); leaf(0.5, 1.24, 0, o.mid, o.tip)
}
const bloom = (x, R, o) =>
{
    for(const [ k, [ n, len, wide, turn ] ] of o.layers.entries())
    {
        const order = Array.from({ length: n }, (_, i) => i).sort((a, b) => (a * 7 % n) - (b * 7 % n))
        for(const i of order) { x.save(); x.rotate((i + turn) / n * TAU + rnd(- 0.07, 0.07)); petal(x, R * len * rnd(0.9, 1.03), R * wide * rnd(0.9, 1.1), o, o.notch); x.restore() }
        if(k < o.layers.length - 1) { const g = x.createRadialGradient(0, 0, 0, 0, 0, R * 0.75); g.addColorStop(0, o.shade ?? 'rgba(120,50,0,.35)'); g.addColorStop(1, 'rgba(120,50,0,0)'); x.fillStyle = g; x.beginPath(); x.arc(0, 0, R * 0.75, 0, TAU); x.fill() }
    }
    if(! o.core) return
    const r = R * o.core[0], g = x.createRadialGradient(- r * 0.2, - r * 0.25, 0, 0, 0, r); g.addColorStop(0, o.core[1]); g.addColorStop(0.65, o.core[2]); g.addColorStop(1, o.core[3])
    x.fillStyle = o.shade ?? 'rgba(120,50,0,.3)'; x.beginPath(); x.arc(0, r * 0.12, r * 1.14, 0, TAU); x.fill(); x.fillStyle = g; x.beginPath(); x.arc(0, 0, r, 0, TAU); x.fill()
    for(let i = 1; i < 90; i++) { const a = i * 2.39996, d = Math.sqrt(i / 90) * r * 0.96; x.fillStyle = i % 2 ? o.core[4] : o.core[3]; x.globalAlpha = 0.75; x.beginPath(); x.arc(Math.cos(a) * d, Math.sin(a) * d, r * 0.055, 0, TAU); x.fill() } x.globalAlpha = 1
}
const paints = new Map()
const paint = (o) =>
{
    if(paints.has(o)) return paints.get(o)
    const S = 256, c = document.createElement('canvas'); c.width = c.height = S * 2; const x = c.getContext('2d', { willReadFrequently: true }); x.lineJoin = 'round'
    for(let i = 0; i < 4; i++) { x.save(); x.beginPath(); x.rect(i % 2 * S, (i >> 1) * S, S, S); x.clip(); x.translate((i % 2 + 0.5) * S, ((i >> 1) + 0.5) * S); (o.draw === 'tulip' ? tulip : bloom)(x, S * 0.475, o)
        // Winter: snow on the upper petals
        if(o.snow) { x.globalCompositeOperation = 'source-atop'; x.fillStyle = '#ffffff'; x.beginPath(); x.moveTo(- S / 2, - S / 2); x.lineTo(- S / 2, - S * 0.13); for(let k = 0; k <= 6; k++) x.quadraticCurveTo((k - 0.5) / 6 * S - S / 2, - S * (0.13 + (k % 2 ? 0.17 : 0.02) + rnd(0, 0.05)), k / 6 * S - S / 2, - S * (0.15 + rnd(0, 0.06))); x.lineTo(S / 2, - S / 2); x.fill(); x.globalCompositeOperation = 'source-over' }
        // Light from above, shade below
        x.globalCompositeOperation = 'source-atop'; const g = x.createLinearGradient(0, - S / 2, 0, S / 2); g.addColorStop(0, 'rgba(255,252,225,.34)'); g.addColorStop(0.45, 'rgba(255,240,200,0)'); g.addColorStop(1, 'rgba(120,45,30,.30)'); x.fillStyle = g; x.fillRect(- S / 2, - S / 2, S, S); x.globalCompositeOperation = 'source-over'; x.restore() }
    // The clear parts get the colour of the petals: no dark rims from far away
    const d = x.getImageData(0, 0, S * 2, S * 2), k = new THREE.Color(o.mid).getRGB({}, THREE.SRGBColorSpace)
    for(let i = 0; i < d.data.length; i += 4) if(d.data[i + 3] < 20) { d.data[i] = k.r * 255; d.data[i + 1] = k.g * 255; d.data[i + 2] = k.b * 255; d.data[i + 3] = 0 }
    const flip = new Uint8Array(d.data.length), row = S * 2 * 4; for(let y = 0; y < S * 2; y++) flip.set(d.data.subarray(y * row, (y + 1) * row), (S * 2 - 1 - y) * row)
    const t = new THREE.DataTexture(flip, S * 2, S * 2); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true
    paints.set(o, t); return t
}

/* ---------- shapes ---------- */
const tinted = (g, f) => { const p = g.attributes.position, a = new Float32Array(p.count); for(let i = 0; i < p.count; i++) a[i] = f(p.getX(i), p.getY(i), p.getZ(i)); g.setAttribute('tint', new THREE.BufferAttribute(a, 1)); return g }
const plain = (g) => { const q = g.index ? g.toNonIndexed() : g; for(const k of Object.keys(q.attributes)) if(! [ 'position', 'normal', 'uv', 'tint' ].includes(k)) q.deleteAttribute(k); return q }
const cellUv = (g, cell) => { const u = g.attributes.uv; for(let i = 0; i < u.count; i++) u.setXY(i, (u.getX(i) + cell % 2) / 2, (u.getY(i) + 1 - (cell >> 1)) / 2); return g }
const disc = (r, cup, cell) => { const g = new THREE.CircleGeometry(r, 11), p = g.attributes.position; for(let i = 0; i < p.count; i++) { const d = Math.hypot(p.getX(i), p.getY(i)) / r; p.setZ(i, d * d * r * cup) } g.computeVertexNormals(); return cellUv(tinted(g, () => 1), cell) }
const leaf = (l, w, droop) =>
{
    const g = new THREE.PlaneGeometry(1, 1, 2, 3), p = g.attributes.position, t = []
    for(let i = 0; i < p.count; i++) { const k = p.getY(i) + 0.5, s = p.getX(i) * 2, b = Math.max(0, Math.sin(Math.min(1, k * 0.94 + 0.06) * Math.PI)) ** 0.8; p.setXYZ(i, s * w * b, l * (k * 0.55 - droop * k * k) + Math.abs(s) * b * w * 0.28, l * k * 0.9); t.push(0.7 + 0.5 * k - (s === 0 ? 0.12 : 0)) }
    g.computeVertexNormals(); g.setAttribute('tint', new THREE.BufferAttribute(new Float32Array(t), 1)); return g
}
const stalk = (from, to, r) => { const c = new THREE.CatmullRomCurve3([ from, from.clone().lerp(to, 0.5).add(new THREE.Vector3((to.x - from.x) * - 0.18, 0.03, 0)), to ]); return tinted(new THREE.TubeGeometry(c, 2, r * 1.15, 3), (x, y) => 0.68 + 0.3 * y) }

const part = (list, value) => list.map((g) => { const q = plain(g); q.setAttribute('petal', new THREE.BufferAttribute(new Float32Array(q.attributes.position.count).fill(value), 1)); return q })
const whole = (green, heads) => mergeGeometries([ ...part(green, 0), ...part(heads, 1) ])

// One plant
const plant = (o) =>
{
    const green = [], heads = [], P = o.plant, root = new THREE.Vector3()
    if(P.sun)
    {
        // A tall main flower, now and then a smaller one and a bud on the side
        const list = [ [ 0, P.h * rnd(0.92, 1.1), P.r * rnd(0.86, 1.2) ] ]
        if(rnd() < 0.6) list.push([ rnd() < 0.5 ? - 1 : 1, P.h * rnd(0.66, 0.8), P.r * rnd(0.55, 0.72) ])
        list.forEach(([ side, h, s ], i) =>
        {
            const top = new THREE.Vector3(side * rnd(0.26, 0.36), h, rnd(0.02, 0.1)), g = disc(s, i ? 0.24 : 0.08, Math.floor(rnd(0, 3.99)))
            g.rotateZ(rnd(- 0.3, 0.3)); g.rotateX(- rnd(0.12, 0.5)); g.rotateY(rnd(- 0.42, 0.42)); g.translate(top.x, top.y, top.z); heads.push(g); green.push(stalk(i ? new THREE.Vector3(0, h * 0.55, 0) : root, top.clone().add(new THREE.Vector3(0, - 0.05, - 0.04)), i ? 0.018 : 0.028))
            const cup = tinted(new THREE.ConeGeometry(s * 0.45, s * 0.3, 6), () => 0.8); cup.rotateX(Math.PI / 2 + 0.3); cup.translate(top.x, top.y - 0.02, top.z - s * 0.17); green.push(cup)
        })
        for(let i = 0; i < 7; i++) { const g = leaf(rnd(0.42, 0.58), rnd(0.19, 0.26), rnd(0.35, 0.8)); g.rotateY(i * 2.4 + rnd(- 0.3, 0.3)); const h = P.h * (0.16 + 0.62 * i / 7); g.translate(0, h, 0); const t = g.attributes.tint; for(let k = 0; k < t.count; k++) t.setX(k, t.getX(k) * (0.5 + 0.62 * h / P.h)); green.push(g) }
        return whole(green, heads)
    }
    for(let i = 0; i < P.n; i++)
    {
        const a = rnd(0, TAU), out = P.n > 1 ? P.spread * Math.sqrt((i + 0.4) / P.n) : 0.03, h = P.h * rnd(0.72, 1.06), top = new THREE.Vector3(Math.cos(a) * out, h, Math.sin(a) * out), r = P.r * rnd(0.82, 1.14)
        const g = disc(r, P.cup, i % 4); g.rotateZ(rnd(- 0.5, 0.5)); g.rotateX(- rnd(P.tilt[0], P.tilt[1])); g.rotateY(rnd(- P.turn, P.turn)); g.translate(top.x, top.y, top.z); heads.push(g); green.push(stalk(root, top.clone().add(new THREE.Vector3(0, - 0.03, - 0.02)), P.stem ?? 0.016))
    }
    for(let i = 0; i < P.leaves; i++) { const g = leaf(P.leaf[0] * rnd(0.8, 1.15), P.leaf[1], rnd(0.3, 0.75)); g.rotateY(i / P.leaves * TAU + rnd(- 0.4, 0.4)); g.translate(0, P.h * (P.low ?? 0.08) + P.h * 0.5 * (i / P.leaves), 0); green.push(g) }
    return whole(green, heads)
}

/**
 * places: [ x, z, kind, size, lean ] (kind = index in the style), origin: where x = z = 0 is.
 * Each kind is one drawing and a few different plants, drawn in tiles so that what is out of sight costs nothing.
 */
export function plantFlowers(places, style, { tile = 26, variants = 3, height = 1 } = {})
{
    const game = Game.getInstance()
    if(! clock) { clock = true; game.ticker.events.on('tick', () => { time.value = game.ticker.elapsedScaled }, 10) }

    const group = new THREE.Group(), dummy = new THREE.Object3D(), tiles = new Map()
    places.forEach((p, i) => { const key = [ Math.floor(p[0] / tile), Math.floor(p[1] / tile), p[2] % style.kinds.length, i % variants ].join(); if(! tiles.has(key)) tiles.set(key, []); tiles.get(key).push(p) })
    const stem = color(style.stem), frost = float(style.frost ?? 0), made = new Map()
    const make = (n) =>
    {
        const drawing = texture(paint(style.kinds[n]), uv()), vary = hash(instanceIndex.add(7)), dapple = hash(instanceIndex.add(311)), petal = attribute('petal', 'float'), tint = attribute('tint', 'float')
        const head = mix(drawing.rgb, drawing.rgb.mul(mix(vec3(0.86, 0.80, 0.86), vec3(1.08, 1.06, 1.0), vary)), 0.9)
        const green = mix(mix(stem.mul(0.82), mix(stem, color('#9cc95a'), 0.35), dapple), color('#ffffff'), frost.mul(tint.sub(0.75).mul(2.2).clamp(0, 1)))
        const material = new MeshDefaultMaterial({ colorNode: mix(green, head, petal).mul(tint), alphaNode: mix(float(1), drawing.a, petal), hasWater: false, hasCoreShadows: false, hasLightBounce: false, side: THREE.DoubleSide, alphaTest: 0.4 })
        material.positionNode = sway()
        return { material, plants: Array.from({ length: variants }, () => plant(style.kinds[n])) }
    }
    let triangles = 0
    for(const [ key, list ] of tiles)
    {
        const [ , , n, v ] = key.split(',').map(Number)
        if(! made.has(n)) made.set(n, make(n))
        const geometry = made.get(n).plants[v], mesh = new THREE.InstancedMesh(geometry, made.get(n).material, list.length)
        list.forEach((p, i) => { dummy.position.set(p[0], 0, p[1]); dummy.rotation.set(0, p[4] * 1.4, 0); dummy.scale.set(p[3], p[3] * height, p[3]); dummy.updateMatrix(); mesh.setMatrixAt(i, dummy.matrix) })
        mesh.receiveShadow = true; mesh.computeBoundingSphere(); group.add(mesh); triangles += geometry.attributes.position.count / 3 * list.length
    }
    group.userData.triangles = Math.round(triangles)
    return group
}

/* ---------- kinds ---------- */
const sunPlant = { sun: true, h: 1.75, r: 0.36 }
const bunch = (n, h, r, more = {}) => ({ n, spread: 0.46, h, r, cup: 0.24, tilt: [ 0.12, 0.55 ], turn: 0.5, leaves: 7, leaf: [ 0.44, 0.10 ], low: 0.06, stem: 0.017, ...more })
const soft = [ 0.15, '#fff2a8', '#ffdc5a', '#eeb43a', '#fff8d0' ]
const open8 = (base, mid, tip, edge, more) => ({ base, mid, tip, edge, line: 3.4, layers: [ [ 8, 1, 0.30, 0 ] ], notch: 0.2, shade: 'rgba(120,30,70,.16)', core: soft, plant: bunch(4, 1.0, 0.215), ...more })
const open5 = (base, mid, tip, edge, more) => ({ base, mid, tip, edge, line: 3.4, layers: [ [ 5, 1, 0.44, 0 ] ], notch: 0.13, slim: 0.62, shade: 'rgba(255,255,255,.5)', core: [ 0.12, ...soft.slice(1) ], plant: bunch(5, 0.9, 0.175), ...more })
const marguerite = (base, mid, tip, edge, more) => ({ base, mid, tip, edge, line: 3, layers: [ [ 13, 1, 0.15, 0 ] ], shade: 'rgba(110,110,150,.14)', core: [ 0.23, ...soft.slice(1) ], plant: bunch(4, 0.95, 0.2), ...more })
// Many soft petals, no dark middle
const full = (base, mid, tip, edge, more) => ({ base, mid, tip, edge, line: 3, veins: [], layers: [ [ 8, 1, 0.42, 0 ], [ 7, 0.78, 0.38, 0.5 ], [ 6, 0.56, 0.32, 0.2 ], [ 4, 0.35, 0.24, 0.6 ] ], slim: 0.85, shade: 'rgba(190,90,20,.20)', plant: bunch(3, 0.95, 0.215, { cup: 0.1 }), ...more })
const cup = (base, mid, tip, edge, more) => ({ draw: 'tulip', base, mid, tip, edge, plant: bunch(5, 0.95, 0.225, { cup: 0.3, tilt: [ 0, 0.22 ], turn: 0.35, leaf: [ 0.62, 0.13 ], spread: 0.42 }), ...more })
const rape = { base: '#f0c21c', mid: '#ffdc3c', tip: '#fff08a', edge: '#d8a818', line: 3.4, layers: [ [ 4, 1, 0.5, 0 ] ], slim: 0.6, shade: 'rgba(190,140,0,.16)', core: [ 0.13, ...soft.slice(1) ], plant: bunch(8, 1.0, 0.13, { spread: 0.36 }) }
const sunny = { base: '#f5a623', mid: '#ffd64a', tip: '#fff3b8', edge: '#d1921f', layers: [ [ 15, 1, 0.17, 0 ], [ 13, 0.82, 0.15, 0.5 ] ], core: [ 0.27, '#d79a52', '#b97a3a', '#97602c', '#edc07c' ], plant: sunPlant }
const camellia = (base, mid, tip, edge) => full(base, mid, tip, edge, { snow: true, layers: [ [ 7, 1, 0.5, 0 ], [ 6, 0.74, 0.44, 0.5 ] ], shade: 'rgba(90,0,20,.24)', core: [ 0.2, ...soft.slice(1) ] })

// The last kind of every season is the guest: only a few plants of it
export const STYLES = {
    spring: { stem: '#6bb34a', kinds: [ cup('#e0568e', '#ff93b8', '#ffd0df', '#c04a7c'), marguerite('#e6ebf5', '#ffffff', '#ffffff', '#a8b2cc'), rape, open5('#8f7fe0', '#b9adf7', '#dcd6ff', '#6f60c0'), cup('#ef7a52', '#ffab86', '#ffdcc6', '#cc6443'), cup('#d8435c', '#f4707f', '#ffb3b3', '#a82f46') ] },
    summer: { stem: '#58a544', kinds: [ open8('#e0568e', '#ff9dbf', '#ffdbe7', '#c04a7c'), marguerite('#e6ebf5', '#ffffff', '#ffffff', '#a8b2cc'), full('#f3b23c', '#ffd873', '#fff0bd', '#cf9430'), open5('#8f7fe0', '#b9adf7', '#dcd6ff', '#6f60c0'), full('#f08a6a', '#ffb59a', '#ffdccb', '#cc6c50'), sunny ] },
    fall: { stem: '#7d9a45', kinds: [ open8('#d9447f', '#f583ad', '#ffc4d9', '#b13a6c'), open8('#e9dfee', '#ffffff', '#ffffff', '#b8a8c6'), full('#e8972e', '#ffc35a', '#ffe5a6', '#c07a22'), open8('#9c3f9c', '#cf7fce', '#f0bff0', '#7c2f80'), full('#c9502e', '#ef7d52', '#ffb48c', '#a33f24'), open8('#a8285a', '#d84a7c', '#f490b0', '#861f48') ] },
    winter: { stem: '#3f7d58', frost: 0.85, kinds: [ camellia('#d23a5c', '#f0708c', '#ffb0c0', '#a82c48'), marguerite('#dfe8f6', '#ffffff', '#ffffff', '#a3b2d0', { snow: true }), open5('#9fb9ea', '#c6d8fa', '#eaf2ff', '#7f98cc', { snow: true }), open5('#a594e0', '#cabdf6', '#e8e2ff', '#8172c0', { snow: true }), camellia('#e58aa4', '#ffbccb', '#ffe4ea', '#c26e86'), camellia('#b8203c', '#dc3c54', '#f8808c', '#8c182e') ] },
}
