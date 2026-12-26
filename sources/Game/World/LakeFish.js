import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'

// Koi in the lake: they swim under the surface and now and then one jumps out with a splash.
// Not in winter (Options > Season): the lake is too cold, they stay at the bottom.

const LAKE = { x: 0, z: - 15 }
const SWIM = { min: 7.5, max: 16 }           // distance from the lake centre (the duck floats in the middle)
const COUNT = 7
const ACTIVE_DISTANCE = 65

const COLOURS = [
    [ '#ff7a2f', '#f6efe4' ],              // orange and white koi
    [ '#f6efe4', '#ff5a36' ],              // white koi with red spots
    [ '#ffc23d', '#ff8a2f' ],              // golden koi
    [ '#ff6a3a', '#2b2530' ],              // orange and black koi
]

export class LakeFish
{
    constructor()
    {
        this.game = Game.getInstance()

        this.waterLevel = this.game.water?.surfaceElevation ?? - 0.3
        this.group = new THREE.Group()
        this.game.scene.add(this.group)

        this.setFish()
        this.setSplashes()

        this.jumpTimer = 3

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 9)
    }

    createFishMesh(colours)
    {
        const group = new THREE.Group()

        const material = (name, value) => new THREE.MeshStandardMaterial({ name, color: new THREE.Color(value) })
        const main = material(`yg fish ${colours[0]}`, colours[0])
        const spot = material(`yg fish ${colours[1]}`, colours[1])

        // Body (faces +x)
        const body = new THREE.Mesh(new THREE.SphereGeometry(1, 12, 8), main)
        body.scale.set(0.36, 0.11, 0.13)
        group.add(body)

        // Spots on the back
        for(const [ x, s ] of [ [ 0.1, 0.12 ], [ - 0.12, 0.09 ] ])
        {
            const patch = new THREE.Mesh(new THREE.SphereGeometry(1, 8, 6), spot)
            patch.scale.set(s, 0.07, 0.09)
            patch.position.set(x, 0.05, 0)
            group.add(patch)
        }

        // Tail (a flattened cone, it wags)
        const tail = new THREE.Mesh(new THREE.ConeGeometry(0.12, 0.22, 6), main)
        tail.rotation.z = - Math.PI * 0.5                      // tip towards the body, wide end at the back
        tail.scale.set(1, 1, 0.25)                              // flat, upright tail fin
        const tailPivot = new THREE.Group()
        tailPivot.position.x = - 0.28
        tail.position.x = - 0.12
        tailPivot.add(tail)
        group.add(tailPivot)

        // Side fins
        for(const side of [ - 1, 1 ])
        {
            const fin = new THREE.Mesh(new THREE.SphereGeometry(1, 6, 4), main)
            fin.scale.set(0.07, 0.015, 0.07)
            fin.position.set(0.08, - 0.03, side * 0.13)
            group.add(fin)
        }

        this.game.materials.updateObject(group)
        group.traverse((child) => { if(child.isMesh) { child.castShadow = false; child.receiveShadow = false } })

        return { group, tailPivot }
    }

    setFish()
    {
        this.fish = []

        for(let i = 0; i < COUNT; i++)
        {
            const { group, tailPivot } = this.createFishMesh(COLOURS[i % COLOURS.length])
            const scale = 0.9 + Math.random() * 0.5
            group.scale.setScalar(scale)
            this.group.add(group)

            this.fish.push({
                mesh: group,
                tail: tailPivot,
                angle: Math.random() * Math.PI * 2,
                radius: SWIM.min + Math.random() * (SWIM.max - SWIM.min),
                targetRadius: SWIM.min + Math.random() * (SWIM.max - SWIM.min),
                direction: Math.random() < 0.5 ? - 1 : 1,
                speed: 0.7 + Math.random() * 0.6,
                depth: 0.22 + Math.random() * 0.2,
                phase: Math.random() * 10,
                jump: null,
            })
        }
    }

    setSplashes()
    {
        this.splashes = []
        const geometry = new THREE.RingGeometry(0.93, 1, 32)          // a thin ring
        geometry.rotateX(- Math.PI * 0.5)

        for(let i = 0; i < 4; i++)
        {
            const material = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color('#ffffff'), transparent: true, opacity: 0, depthWrite: false })
            const mesh = new THREE.Mesh(geometry, material)
            mesh.visible = false
            this.group.add(mesh)
            this.splashes.push({ mesh, time: 1 })
        }
    }

    splash(x, z)
    {
        const splash = this.splashes.find((item) => item.time >= 1) ?? this.splashes[0]
        splash.time = 0
        splash.mesh.position.set(x, this.waterLevel + 0.03, z)
        splash.mesh.visible = true
    }

    startJump(fish)
    {
        const x = LAKE.x + Math.cos(fish.angle) * fish.radius
        const z = LAKE.z + Math.sin(fish.angle) * fish.radius
        const tangent = new THREE.Vector2(- Math.sin(fish.angle) * fish.direction, Math.cos(fish.angle) * fish.direction)
        fish.jump = {
            time: 0,
            duration: 0.9 + Math.random() * 0.3,
            height: 0.9 + Math.random() * 0.6,
            start: new THREE.Vector2(x, z),
            end: new THREE.Vector2(x + tangent.x * 2.4, z + tangent.y * 2.4),
        }
        this.splash(x, z)
    }

    update()
    {
        const delta = Math.min(this.game.ticker.delta, 1 / 20)
        const bike = this.game.physicalVehicle?.position
        const near = !bike || Math.hypot(bike.x - LAKE.x, bike.z - LAKE.z) < ACTIVE_DISTANCE
        const season = this.game.seasons?.season
        this.group.visible = near && season !== 'winter'
        if(!this.group.visible)
            return

        const time = this.game.ticker.elapsed

        // Now and then one fish jumps
        this.jumpTimer -= delta
        if(this.jumpTimer <= 0)
        {
            this.jumpTimer = 3.5 + Math.random() * 6
            const candidates = this.fish.filter((fish) => !fish.jump)
            if(candidates.length)
                this.startJump(candidates[Math.floor(Math.random() * candidates.length)])
        }

        for(const fish of this.fish)
        {
            fish.tail.rotation.y = Math.sin(time * 9 * fish.speed + fish.phase) * 0.45

            if(fish.jump)
            {
                const jump = fish.jump
                jump.time += delta
                const progress = Math.min(1, jump.time / jump.duration)
                const x = THREE.MathUtils.lerp(jump.start.x, jump.end.x, progress)
                const z = THREE.MathUtils.lerp(jump.start.y, jump.end.y, progress)
                const y = this.waterLevel - fish.depth + (4 * progress * (1 - progress)) * (jump.height + fish.depth)
                fish.mesh.position.set(x, y, z)
                fish.mesh.rotation.set(0, Math.atan2(- (jump.end.y - jump.start.y), jump.end.x - jump.start.x), 0, 'YZX')
                fish.mesh.rotation.z = (0.5 - progress) * 1.6          // nose up, then nose down

                if(progress >= 1)
                {
                    this.splash(x, z)
                    // back on its circle where it landed
                    fish.angle = Math.atan2(z - LAKE.z, x - LAKE.x)
                    fish.radius = THREE.MathUtils.clamp(Math.hypot(x - LAKE.x, z - LAKE.z), SWIM.min, SWIM.max)
                    fish.jump = null
                }
                continue
            }

            // Swim around the lake, slowly changing lanes
            if(Math.random() < delta * 0.15)
                fish.targetRadius = SWIM.min + Math.random() * (SWIM.max - SWIM.min)
            if(Math.random() < delta * 0.02)
                fish.direction *= - 1
            fish.radius += (fish.targetRadius - fish.radius) * Math.min(1, delta * 0.3)
            fish.angle += fish.direction * fish.speed * delta / fish.radius

            const x = LAKE.x + Math.cos(fish.angle) * fish.radius
            const z = LAKE.z + Math.sin(fish.angle) * fish.radius
            const y = this.waterLevel - fish.depth + Math.sin(time * 1.3 + fish.phase) * 0.04
            fish.mesh.position.set(x, y, z)

            const tangentX = - Math.sin(fish.angle) * fish.direction
            const tangentZ = Math.cos(fish.angle) * fish.direction
            fish.mesh.rotation.set(0, Math.atan2(- tangentZ, tangentX), 0)
        }

        // Splash rings: grow and fade
        for(const splash of this.splashes)
        {
            if(splash.time >= 1)
                continue
            splash.time = Math.min(1, splash.time + delta * 1.1)
            const size = 0.3 + splash.time * 1.4
            splash.mesh.scale.set(size, 1, size)
            splash.mesh.material.opacity = (1 - splash.time) * 0.8
            if(splash.time >= 1)
                splash.mesh.visible = false
        }
    }
}
