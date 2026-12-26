import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'

// Park people: three walkers strolling around the lake path (they step aside when the bike comes, glance at it,
// and stop now and then to look at the lake),
// and three people sitting on benches (they follow their bench if it gets pushed).
// Models come from static/people/people.glb (the user's Blender models, copied by scripts/extract_models.py; walkers play their own walk clip)

const RING = { x: 0, z: - 15, radius: 31, walkable: 1.5 }   // lake path: centre radius 31, paved from 28.7 to 33.3 (scripts/build_map.py)
const BENCH_SEAT = { y: - 0.1, z: - 0.1 }                  // bench local seat point (before the bench scale)
const ACTIVE_DISTANCE = 50                                  // farther than this from the bike: hidden, no animation (performance)

const shortestAngle = (from, to) =>
{
    let delta = (to - from) % (Math.PI * 2)
    if(delta > Math.PI) delta -= Math.PI * 2
    if(delta < - Math.PI) delta += Math.PI * 2
    return delta
}

const WORLD_UP = new THREE.Vector3(0, 1, 0)
const random = (min, max) => min + Math.random() * (max - min)

export class ParkPeople
{
    constructor(models, world)
    {
        this.game = Game.getInstance()
        this.models = models
        this.world = world                  // game.world is not assigned yet while the world is being built

        this.bikePosition = new THREE.Vector3()
        this.parentQuaternion = new THREE.Quaternion()
        this.headTurn = new THREE.Quaternion()
        this.clipQuaternion = new THREE.Quaternion()
        this.clipVector = new THREE.Vector3()
        this.axis = new THREE.Vector3()

        this.setWalkers()
        this.setSitters()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 9)
    }

    setWalkers()
    {
        this.walkers = []
        const clips = this.game.resources.peopleModel?.animations ?? []

        // The user's walkers come with their own walk clip (in place, facing +x here); the game only moves them along the path
        const create = (name, angle, direction, pace, lane) =>
        {
            const model = this.models[name]
            if(!model)
                return
            const info = model.userData ?? {}

            const walker = {}
            walker.group = new THREE.Group()
            walker.body = model.clone()
            walker.group.add(walker.body)

            // Walk clip: named in the model (extras), or found from the character tag (C03 / C06 / C07)
            let clip = clips.find((item) => item.name === info.walkClip)
            if(!clip)
            {
                let tag = null
                walker.body.traverse((child) => { const match = !tag && child.name.match(/^(C\d\d)Bottom$/); if(match) tag = match[1] })
                clip = tag ? clips.find((item) => item.name === `Walk_${tag}`) : null
            }
            if(!clip)
                console.warn(`ParkPeople: no walk clip for ${name}`, info, clips.map((item) => item.name))

            // The clip is played by hand: each track drives the node of the same name in this walker
            walker.tracks = []
            walker.time = 0
            walker.duration = 1
            if(clip)
            {
                const nodes = {}
                walker.body.traverse((child) => { nodes[child.name] = child })
                for(const track of clip.tracks)
                {
                    const dot = track.name.lastIndexOf('.')
                    const node = nodes[track.name.slice(0, dot)]
                    const property = track.name.slice(dot + 1)
                    if(!node || (property !== 'quaternion' && property !== 'position' && property !== 'scale'))
                        continue
                    walker.tracks.push({ node, property, interpolant: track.createInterpolant(), standing: this.getStandingValue(track, property) })
                }
                if(walker.tracks.length === 0)
                    console.warn(`ParkPeople: walk clip ${clip.name} matches no node of ${name}`, clip.tracks.map((track) => track.name))
                walker.duration = clip.duration
                walker.time = Math.random() * clip.duration          // not all in step
            }

            // pace: a little faster / slower than the clip; the clip plays at the same rate, so the feet don't slide
            walker.pace = pace
            walker.speed = (info.walkSpeed ?? 1.1) * pace
            walker.angle = angle
            walker.direction = direction
            walker.lane = lane
            walker.dodge = 0
            walker.yaw = null

            // Strolling: walk for a while, stop and look at the lake (or around), walk again
            walker.state = 'walk'
            walker.timer = random(6, 24)
            walker.move = 1                                          // 1 = walking, 0 = standing still (smoothed)
            walker.stopTurn = 0
            walker.headYaw = 0
            walker.head = null
            walker.body.traverse((child) => { if(!walker.head && child.name.match(/HeadPivot$/)) walker.head = child })
            walker.headRest = walker.head ? walker.head.quaternion.clone() : null

            this.game.scene.add(walker.group)
            this.walkers.push(walker)
        }

        // Around the lake path, spread out, not all in the same direction
        create('walkerA', 1.1, 1, 1.05, 0.7)
        create('walkerB', 3.7, - 1, 0.95, - 0.7)
        create('walkerC', 5.4, 1, 1, 0.7)
    }

    // Average pose of the walk clip: legs under the body, arms down = standing
    getStandingValue(track, property)
    {
        const size = track.getValueSize()
        const count = track.times.length
        const values = track.values
        const result = new Array(size).fill(0)
        for(let i = 0; i < count; i++)
        {
            let sign = 1
            if(property === 'quaternion')
            {
                let dot = 0
                for(let k = 0; k < 4; k++) dot += values[k] * values[i * 4 + k]
                sign = dot < 0 ? - 1 : 1
            }
            for(let k = 0; k < size; k++)
                result[k] += values[i * size + k] * sign / count
        }
        return property === 'quaternion' ? new THREE.Quaternion(...result).normalize() : new THREE.Vector3(...result)
    }

    updateStroll(walker, delta, bikeDistance)
    {
        walker.timer -= delta
        if(walker.state === 'walk')
        {
            if(walker.timer <= 0 && bikeDistance > 7)
            {
                walker.state = 'stop'
                walker.timer = random(5, 10)
                walker.stopTurn = Math.random() < 0.75 ? random(0.75, 1) : random(0, 0.3)       // mostly towards the lake
            }
        }
        else if(walker.timer <= 0 || bikeDistance < 4)               // the bike is too close: move on
        {
            walker.state = 'walk'
            walker.timer = random(14, 32)
        }
        walker.move += ((walker.state === 'walk' ? 1 : 0) - walker.move) * Math.min(1, delta * 3.5)
        if(walker.state === 'stop' && walker.move < 0.01)
            walker.move = 0
    }

    // Turn the head towards the bike when it passes, otherwise look ahead (or slowly around while standing)
    updateHead(walker, delta, x, z, bikeDistance)
    {
        if(!walker.head)
            return

        let target = 0
        if(bikeDistance < 9)
        {
            const toBike = Math.atan2(- (this.bikePosition.z - z), this.bikePosition.x - x)
            const angle = shortestAngle(walker.yaw, toBike)
            if(Math.abs(angle) < 2.1)                                // not when it is right behind
                target = THREE.MathUtils.clamp(angle, - 0.95, 0.95)
        }
        else if(walker.state === 'stop')
        {
            target = Math.sin(walker.timer * 0.9) * 0.4
        }
        walker.headYaw += (target - walker.headYaw) * Math.min(1, delta * 4)

        // Rotation around the world's up axis, written in the head's parent space
        const parent = walker.head.parent
        parent.updateWorldMatrix(true, false)
        parent.getWorldQuaternion(this.parentQuaternion)
        this.axis.copy(WORLD_UP).applyQuaternion(this.parentQuaternion.invert())
        this.headTurn.setFromAxisAngle(this.axis.normalize(), walker.headYaw)
        walker.head.quaternion.premultiply(this.headTurn)
    }

    setSitters()
    {
        this.sitters = []

        const benches = this.world?.benches?.objects ?? []
        const findBench = (x, z) =>
        {
            let best = null
            let bestDistance = Infinity
            for(const bench of benches)
            {
                const object3D = bench.visual?.object3D
                if(!object3D)
                    continue
                const distance = Math.hypot(object3D.position.x - x, object3D.position.z - z)
                if(distance < bestDistance)
                {
                    best = object3D
                    bestDistance = distance
                }
            }
            return bestDistance < 4 ? best : null
        }

        const create = (name, benchX, benchZ, seatX) =>
        {
            const bench = findBench(benchX, benchZ)
            if(!bench)
                return

            // The model keeps its own transform (turned / scaled onto its seat point); the group follows the bench
            const mesh = new THREE.Group()
            mesh.add(this.models[name].clone())
            this.game.scene.add(mesh)
            this.sitters.push({ mesh, bench, seatX })
        }

        // Two friends on the same bench: one reading, one on her phone
        create('sitterA', 19.3, 4.3, - 0.5)
        create('sitterB', 19.3, 4.3, 0.5)

        // Someone resting alone on the west bench
        if(this.models.sitterC)
            create('sitterC', - 27.2, - 12.6, 0)

        this.sitterOffset = new THREE.Vector3()
        this.sitterTurn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), - Math.PI * 0.5)
    }

    updateWalkers(delta)
    {
        for(const walker of this.walkers)
        {
            // Step aside when the bike comes close: to the edge of the path, never onto the grass or the benches
            const bikeRadius = Math.hypot(this.bikePosition.x - RING.x, this.bikePosition.z - RING.z)
            const currentRadius = RING.radius + walker.lane + walker.dodge
            const x0 = RING.x + Math.cos(walker.angle) * currentRadius
            const z0 = RING.z + Math.sin(walker.angle) * currentRadius
            const bikeDistance = Math.hypot(this.bikePosition.x - x0, this.bikePosition.z - z0)

            let dodgeTarget = walker.dodge
            if(bikeDistance < 6)
            {
                const side = bikeRadius > currentRadius ? - 1 : 1
                dodgeTarget = side * RING.walkable - walker.lane
            }
            else if(bikeDistance > 9)
            {
                dodgeTarget = 0
            }
            const dodgeSpeed = bikeDistance < 6 ? 5 : 1.2
            walker.dodge += (dodgeTarget - walker.dodge) * Math.min(1, delta * dodgeSpeed)

            const offset = THREE.MathUtils.clamp(walker.lane + walker.dodge, - RING.walkable, RING.walkable)
            const radius = RING.radius + offset

            this.updateStroll(walker, delta, bikeDistance)
            const hurry = bikeDistance < 6 && walker.state === 'walk' ? 1.3 : 1
            walker.angle += walker.direction * walker.speed * hurry * walker.move * delta / radius

            // Far away: keep walking (cheap), but don't draw or animate
            walker.group.visible = bikeDistance < ACTIVE_DISTANCE
            if(!walker.group.visible)
                continue

            const x = RING.x + Math.cos(walker.angle) * radius
            const z = RING.z + Math.sin(walker.angle) * radius

            // Face the walking direction (the model faces +x)
            const tangentX = - Math.sin(walker.angle) * walker.direction
            const tangentZ = Math.cos(walker.angle) * walker.direction
            let targetYaw = Math.atan2(- tangentZ, tangentX)
            if(walker.state === 'stop')
            {
                const lakeYaw = Math.atan2(- (RING.z - z), RING.x - x)
                targetYaw += shortestAngle(targetYaw, lakeYaw) * walker.stopTurn
            }
            if(walker.yaw === null)
                walker.yaw = targetYaw
            walker.yaw += shortestAngle(walker.yaw, targetYaw) * Math.min(1, delta * 3.5)

            // Walk clip at the same rate as the movement, blended to the standing pose when stopping
            if(walker.tracks.length)
            {
                walker.time = (walker.time + delta * walker.pace * hurry * walker.move) % walker.duration
                for(const track of walker.tracks)
                {
                    const value = track.interpolant.evaluate(walker.time)
                    if(track.property === 'quaternion')
                        track.node.quaternion.copy(track.standing).slerp(this.clipQuaternion.set(value[0], value[1], value[2], value[3]).normalize(), walker.move)
                    else
                        track.node[track.property].copy(track.standing).lerp(this.clipVector.set(value[0], value[1], value[2]), walker.move)
                }
            }

            walker.group.position.set(x, 0, z)
            walker.group.rotation.y = walker.yaw

            // No clip on the head: start from its rest pose, so that the turn does not add up
            if(walker.head && !walker.tracks.some((track) => track.node === walker.head && track.property === 'quaternion'))
                walker.head.quaternion.copy(walker.headRest)
            this.updateHead(walker, delta, x, z, bikeDistance)
        }
    }

    updateSitters()
    {
        for(const sitter of this.sitters)
        {
            const bench = sitter.bench
            sitter.mesh.visible = Math.hypot(bench.position.x - this.bikePosition.x, bench.position.z - this.bikePosition.z) < ACTIVE_DISTANCE
            if(!sitter.mesh.visible)
                continue
            this.sitterOffset.set(sitter.seatX, BENCH_SEAT.y, BENCH_SEAT.z).multiply(bench.scale).applyQuaternion(bench.quaternion)
            sitter.mesh.position.copy(bench.position).add(this.sitterOffset)
            sitter.mesh.quaternion.copy(bench.quaternion).multiply(this.sitterTurn)
        }
    }

    update()
    {
        const delta = Math.min(this.game.ticker.delta, 1 / 20)
        this.bikePosition.copy(this.game.physicalVehicle.position)

        this.updateWalkers(delta)
        this.updateSitters()
    }
}
