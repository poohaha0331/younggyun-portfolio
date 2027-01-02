import * as THREE from 'three/webgpu'
import { color, texture, uv } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { Game } from '../Game.js'
import { Inputs } from '../Inputs/Inputs.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import flowerRoad from '../../data/flowerRoad.js'
import { Kit } from './Kit.js'
import { plantFlowers, STYLES } from './PaintedFlowers.js'

/**
 * Flower road: a winding road through a flower field, from the lake to the growth path.
 * The flowers follow the season. At the end of the road the petals carry the rider away (GrowthPath.js).
 */
export class FlowerRoad
{
    constructor()
    {
        this.game = Game.getInstance()
        this.light = this.game.quality.level > 0 || this.game.inputs.mode === Inputs.MODE_TOUCH      // phones and tablets: fewer flowers
        this.fields = new Map()

        this.setRoad()
        this.setPlaces()
        this.setFence()
        this.setWindmill()
        this.setSign()
        this.setButterflies()
        this.setGate()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setRoad()
    {
        this.curve = new THREE.CatmullRomCurve3(flowerRoad.way.map(([ x, z ]) => new THREE.Vector3(x, 0, z)), false, 'centripetal')
        const points = this.curve.getSpacedPoints(90)

        // Distance to the middle of the road; the road is wider where it leaves the lake
        this.distance = (x, z) =>
        {
            let closest = Infinity
            for(const point of points)
            {
                const distance = (point.x - x) ** 2 + (point.z - z) ** 2
                if(distance < closest)
                    closest = distance
            }
            return Math.sqrt(closest)
        }
        this.extra = (x) => 1.6 * (1 - THREE.MathUtils.smoothstep(Math.abs(x - 47), 4, 14))
    }

    // Bunches of one kind with green between them. The kinds change slowly over the field, so that the eye can rest
    setPlaces()
    {
        let seed = 7
        const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647 }
        const [ millX, millZ ] = flowerRoad.windmill, [ signX, signZ ] = flowerRoad.sign
        const isFree = (x, z) => Math.hypot(x - millX, z - millZ) > 3 && Math.hypot(x, z + 15) > 41.5 && ! (Math.abs(x - 47) < 1 && Math.abs(Math.abs(z + 15) - 7.6) < 1) && ! (Math.abs(x - signX) < 2.2 && z > signZ - 0.6 && z < signZ + 3)
        const wave = (x, z) => Math.sin(x * 0.11 + z * 0.05) + Math.sin(z * 0.17 - x * 0.06 + 2) * 0.9 + Math.sin(x * 0.31 + z * 0.27) * 0.3

        this.places = []
        const cell = 4, grid = new Map(), key = (x, z) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`
        const isTaken = (x, z, size) =>
        {
            for(let i = - 1; i <= 1; i++) for(let j = - 1; j <= 1; j++)
                for(const other of grid.get(key(x + i * cell, z + j * cell)) ?? [])
                    if(Math.hypot(other[0] - x, other[1] - z) < (other[2] + size) / 2)
                        return true
            return false
        }

        const bunches = (min, max, gap, plants, radius, tries) =>
        {
            for(let t = 0; t < tries; t++)
            {
                const x = 41 + random() * 57, z = - 45 + random() * 71
                const near = min < 7, grow = near ? 0.85 + random() * 0.35 : 0.55 + random() * 0.75, size = gap * grow
                if(! isFree(x, z) || isTaken(x, z, size))
                    continue
                const distance = this.distance(x, z) - this.extra(x)
                if(distance < min || distance > max)
                    continue

                const cellKey = key(x, z)
                if(! grid.has(cellKey))
                    grid.set(cellKey, [])
                grid.get(cellKey).push([ x, z, size ])

                // In front of the road (towards the camera) lower, without tall guests
                const isFront = this.distance(x, z - 1.5) < this.distance(x, z)
                const w = wave(x, z) + (random() - 0.5) * (distance < 10 ? 1.3 : 0.55)
                const isGuest = ! (isFront && distance < 11) && distance > 7 && random() < 0.05
                const kind = isGuest ? 5 : w > 1 ? 2 : w > 0.35 ? 0 : w > - 0.25 ? 1 : w > - 0.9 ? 3 : 4
                const count = isGuest ? 3 : Math.max(3, Math.round(plants * grow * grow))
                const scale = isFront && distance < 9 ? 0.82 : 1

                for(let i = 0; i < count; i++)
                {
                    const angle = i * 2.39996 + x, spread = radius * (isGuest ? 0.5 : grow) * Math.sqrt((i + 0.15) / count)
                    const px = x + Math.cos(angle) * spread, pz = z + Math.sin(angle) * spread * 0.8
                    if(this.distance(px, pz) - this.extra(px) < 3.5 || ! isFree(px, pz))
                        continue
                    this.places.push([ px, pz, kind, scale * (1.08 - 0.2 * spread / (radius * grow)) * (0.92 + random() * 0.16), (random() - 0.5) * 0.4 ])
                }
            }
        }
        bunches(3.9, 7.8, 1.75, 6, 0.95, 9000)
        if(this.light)
            bunches(7.8, 60, 3.4, 9, 1.8, 7000)
        else
            bunches(7.8, 60, 2.9, 13, 1.75, 12000)
    }

    setSeason(season)
    {
        if(this.season === season)
            return
        this.season = season

        if(! this.fields.has(season))
        {
            // Winter: taller, to look out of the snow
            const field = plantFlowers(this.places, STYLES[season], { height: season === 'winter' ? 1.35 : 1 })
            this.fields.set(season, field)
            this.game.scene.add(field)
        }
        for(const [ name, field ] of this.fields)
            field.visible = name === season

        this.butterflies.visible = season !== 'winter'
    }

    setFence()
    {
        const kit = new Kit(), steps = 60, length = this.curve.getLength() / steps
        const post = new THREE.CylinderGeometry(0.06, 0.07, 0.62, 6), rail = new THREE.BoxGeometry(length, 0.07, 0.05)
        const colliders = []
        for(let i = 16; i < 58; i++)
            for(const side of [ - 1, 1 ])
            {
                if(i % 6 === 0)
                    continue
                const at = this.curve.getPointAt(i / steps), to = this.curve.getTangentAt(i / steps), offset = (3.15 + this.extra(at.x)) * side
                const x = at.x - to.z * offset, z = at.z + to.x * offset, yaw = Math.atan2(- to.z, to.x), within = Kit.at(x, z, yaw)
                kit.add(post, '#b07a4a', 0, 0.31, 0, { within })
                if(i % 6 !== 5)
                {
                    kit.add(rail, '#b07a4a', length / 2, 0.47, 0, { within })
                    colliders.push({ shape: 'cuboid', parameters: [ length / 2, 0.3, 0.05 ], position: new THREE.Vector3(x + to.x * length / 2, 0.3, z + to.z * length / 2), quaternion: new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), category: 'object' })
                }
            }
        this.game.scene.add(kit.build())
        this.game.objects.add(null, { type: 'fixed', friction: 0, colliders })
    }

    setWindmill()
    {
        const [ x, z ] = flowerRoad.windmill, kit = new Kit(), within = Kit.at(x, z)
        kit.add(new THREE.CylinderGeometry(1.25, 1.75, 5, 10), '#fff4df', 0, 2.5, 0, { within })
        kit.add(new THREE.CylinderGeometry(1.79, 1.85, 0.5, 10), '#b9a58c', 0, 0.25, 0, { within })
        kit.add(new THREE.ConeGeometry(1.65, 1.5, 10), '#d9593f', 0, 5.7, 0, { within })
        kit.add(new RoundedBoxGeometry(0.95, 1.6, 0.2, 3, 0.09), '#7d5232', 0, 0.95, 1.6, { within })
        kit.add(new THREE.BoxGeometry(0.6, 0.6, 0.12), '#7fb8d8', 0, 3.2, 1.45, { within })
        this.game.scene.add(kit.build())

        const sails = new Kit()
        sails.add(new THREE.SphereGeometry(0.26, 12, 8), '#7d5232')
        for(let i = 0; i < 4; i++)
        {
            const arm = new THREE.Matrix4().makeRotationZ(i * Math.PI / 2)
            sails.add(new THREE.BoxGeometry(0.13, 3.2, 0.1), '#7d5232', 0, 1.6, 0, { within: arm })
            sails.add(new THREE.BoxGeometry(0.8, 2.3, 0.05), '#fff4df', 0.42, 1.95, 0, { within: arm })
            for(let j = 0; j < 4; j++)
                sails.add(new THREE.BoxGeometry(0.8, 0.06, 0.08), '#7d5232', 0.42, 0.95 + j * 0.66, 0.02, { within: arm })
        }
        this.sails = sails.build()
        this.sails.position.set(x, 4.75, z + 1.75)
        this.game.scene.add(this.sails)

        this.game.objects.add(null, { type: 'fixed', friction: 0.2, colliders: [ { shape: 'cylinder', parameters: [ 2.5, 1.7 ], position: new THREE.Vector3(x, 2.5, z), category: 'object' } ] })
    }

    setSign()
    {
        const [ x, z ] = flowerRoad.sign, kit = new Kit()
        kit.add(new THREE.CylinderGeometry(0.1, 0.12, 2.7, 10), '#7d5232', x, 1.35, z - 0.1)
        this.game.scene.add(kit.build())
        this.game.objects.add(null, { type: 'fixed', friction: 0.2, colliders: [ { shape: 'cylinder', parameters: [ 1.35, 0.15 ], position: new THREE.Vector3(x, 1.35, z - 0.1), category: 'object' } ] })

        const canvas = document.createElement('canvas'), context = canvas.getContext('2d')
        canvas.width = 760; canvas.height = 230
        const draw = () =>
        {
            context.clearRect(0, 0, 760, 230)
            context.fillStyle = '#d95a3c'
            context.beginPath(); context.moveTo(8, 8); context.lineTo(640, 8); context.lineTo(752, 115); context.lineTo(640, 222); context.lineTo(8, 222); context.fill()
            context.fillStyle = '#ffffff'; context.textAlign = 'center'; context.textBaseline = 'middle'
            context.font = '800 108px "Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
            context.fillText('성장 산책길', 335, 120)
        }
        draw()
        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 4
        document.fonts?.load('800 108px "Pretendard"', '성장 산책길').then(() => { draw(); map.needsUpdate = true }).catch(() => {})

        const board = new THREE.Mesh(new THREE.PlaneGeometry(3.3, 1), new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb, alphaNode: texture(map, uv()).a, alphaTest: 0.5, hasWater: false, hasCoreShadows: false, hasLightBounce: false }))
        board.position.set(x + 0.35, 2.3, z + 0.04)
        board.castShadow = true
        this.game.scene.add(board)
    }

    setButterflies()
    {
        this.butterflies = new THREE.Group()
        this.game.scene.add(this.butterflies)
        const shape = new THREE.Shape()
        shape.moveTo(0, 0.03); shape.bezierCurveTo(0.05, 0.22, 0.26, 0.27, 0.27, 0.14); shape.bezierCurveTo(0.27, 0.05, 0.16, 0.01, 0.12, 0); shape.bezierCurveTo(0.22, - 0.03, 0.2, - 0.17, 0.1, - 0.16); shape.bezierCurveTo(0.04, - 0.15, 0.01, - 0.07, 0, - 0.03)
        const wing = new THREE.ShapeGeometry(shape, 5), body = new THREE.CapsuleGeometry(0.018, 0.16, 2, 5)
        const dark = new MeshDefaultMaterial({ colorNode: color('#4a3b33'), hasWater: false, hasLightBounce: false })
        const materials = [ '#ffffff', '#ffd84a', '#8fc7ff' ].map((hex) => new MeshDefaultMaterial({ colorNode: color(hex), hasWater: false, hasLightBounce: false, hasCoreShadows: false, side: THREE.DoubleSide }))
        for(let i = 0; i < (this.light ? 7 : 12); i++)
        {
            const butterfly = new THREE.Group(), wings = [ 1, - 1 ].map((side) => { const mesh = new THREE.Mesh(wing, materials[i % 3]); mesh.scale.x = side; butterfly.add(mesh); return mesh })
            butterfly.add(new THREE.Mesh(body, dark))
            butterfly.scale.setScalar(1.15)
            const u = 0.3 + (i * 0.618 % 1) * 0.6, at = this.curve.getPointAt(u), side = i % 3 === 0 ? 1 : - 1
            butterfly.userData = { wings, x: at.x, z: at.z + side * (5 + i % 4), phase: i * 1.7 }
            this.butterflies.add(butterfly)
        }
    }

    setGate()
    {
        const { x, z, radius } = flowerRoad.gate
        this.zone = this.game.zones.create('cylinder', new THREE.Vector3(x, 0, z), radius)
        this.zone.events.on('enter', () =>
        {
            this.game.world.growthPath.enter()
        })
    }

    update()
    {
        const position = this.game.view.focusPoint.smoothedPosition
        if(Math.hypot(position.x - 68, position.z + 8) > 80)
            return

        const time = this.game.ticker.elapsedScaled
        this.sails.rotation.z = time * 0.35
        if(! this.butterflies.visible)
            return
        for(const butterfly of this.butterflies.children)
        {
            const { wings, x, z, phase } = butterfly.userData, t = time * 0.5 + phase
            butterfly.position.set(x + Math.sin(t) * 2.2, 1.9 + Math.sin(t * 2.3) * 0.35, z + Math.cos(t * 0.8) * 1.4)
            butterfly.rotation.set(- 0.9, 0, Math.sin(t * 0.7) * 1.4)
            const flap = 0.35 + Math.sin(time * 11 + phase * 3) * 0.75
            wings[0].rotation.y = - flap
            wings[1].rotation.y = flap
        }
    }
}
