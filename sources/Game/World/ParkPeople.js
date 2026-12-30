import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { AutoRig, smooth, splitParts } from './AutoRig.js'

// Park people: three walkers strolling around the lake path (they stop to look at the lake, stretch,
// wave at the bike when it comes by and step aside when it gets too close),
// and three people sitting on benches (two friends chatting, one dozing off; they follow their bench if it gets pushed).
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
const follow = (value, target, rate, delta) => value + (target - value) * Math.min(1, rate * delta)

// In the character's own space (it faces +x)
const FORWARD = new THREE.Vector3(1, 0, 0)
const UP = new THREE.Vector3(0, 1, 0)
const SIDE = new THREE.Vector3(0, 0, 1)

// The models stand and sit with their weight on one side: everything above the waist drifts sideways.
// y, z: the waist. roll: turns the shoulders level. shear: brings the head above the waist. head: [ yaw, roll ] so that the face looks ahead
const POSTURES = {
    walkerA: { y: 1.247, z: 0.083, roll: 0.07, shear: 0.165, head: [ 0.25, 0 ] },
    walkerB: { y: 1.234, z: 0.049, roll: 0.12, shear: 0.06, head: [ 0.1, 0 ], shin: [ 'RLowerLeg', 1.13 ] },
    walkerC: { y: 1.195, z: 0.066, roll: 0.19, shear: 0.0, head: [ 0.28, 0 ], shin: [ 'RLowerLeg', 1.2 ] },
    sitterC: { y: 0.73, z: 0.124, roll: - 0.1, shear: - 0.095, head: [ 0, 0 ] },
    sitterA: { y: 0.62, z: 0, shear: 0 },
    sitterB: { y: 0.62, z: 0, shear: 0 },
}

// The two friends come in one piece: bones for the back, the head and the lower legs
const SITTER_RIG = {
    bones: [
        [ 'hips', null, [ 0.1, 0.5, 0 ] ],
        [ 'chest', 'hips', [ 0.1, 0.62, 0 ] ],
        [ 'head', 'chest', [ 0.14, 1.16, 0.1 ] ],
        [ 'shinA', 'hips', [ 0.55, 0.42, - 0.1 ] ],
        [ 'shinB', 'hips', [ 0.6, 0.42, 0.14 ] ],
    ],
    weights: (x, y, z, part) =>
    {
        if(part.max.y > 1.3)
            return { head: 1 }
        if(part.min.y < 0.2)
        {
            const shin = 1 - smooth(0.3, 0.46, y)
            return { hips: 1 - shin, [(part.min.z + part.max.z) / 2 < 0.02 ? 'shinA' : 'shinB']: shin }
        }
        const chest = smooth(0.55, 0.75, y)
        return { hips: 1 - chest, chest }
    },
}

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
        this.turn = new THREE.Quaternion()
        this.time = 0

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
            this.setJoints(walker)
            this.straighten(walker, name)
            walker.action = 'look'
            walker.greeted = random(0, 6)                            // seconds before the next wave
            walker.wave = 0
            walker.stretch = 0
            walker.phase = random(0, 10)

            this.game.scene.add(walker.group)
            this.walkers.push(walker)
        }

        // Around the lake path, spread out, not all in the same direction
        create('walkerA', 1.1, 1, 1.05, 0.7)
        create('walkerB', 3.7, - 1, 0.95, - 0.7)
        create('walkerC', 5.4, 1, 1, 0.7)
    }

    // Straightens the back: a node above the upper body that turns and slants everything in it around the waist
    straighten(person, name)
    {
        const posture = POSTURES[name]
        const top = person.joints.Top
        if(!posture || !top)
            return
        const root = person.group ?? person.mesh
        const matrix = new THREE.Matrix4().makeTranslation(0, posture.y, posture.z)
            .multiply(new THREE.Matrix4().set(1, 0, 0, 0,  0, 1, 0, 0,  0, posture.shear, 1, 0,  0, 0, 0, 1))
            .multiply(new THREE.Matrix4().makeRotationX(posture.roll))
            .multiply(new THREE.Matrix4().makeTranslation(0, - posture.y, - posture.z))

        // Written in the space of the parent of the upper body
        root.updateMatrixWorld(true)
        const parent = root.matrixWorld.clone().invert().multiply(top.parent.matrixWorld)
        const node = new THREE.Object3D()
        node.matrixAutoUpdate = false
        node.matrix.copy(parent).invert().multiply(matrix).multiply(parent)
        top.parent.add(node)
        node.add(top)
        person.posture = posture

        // A trouser leg that ends too high above its shoe: longer from the knee down
        const shin = person.joints[posture.shin?.[0]]
        const shoe = shin?.children.find((child) => /Shoe/.test(child.name))
        if(shin?.isMesh && shoe)
        {
            const direction = shoe.position.clone().normalize()
            const point = new THREE.Vector3()
            shin.geometry = shin.geometry.clone()
            const position = shin.geometry.attributes.position
            for(let i = 0; i < position.count; i++)
            {
                point.fromBufferAttribute(position, i)
                point.addScaledVector(direction, Math.max(0, point.dot(direction)) * (posture.shin[1] - 1))
                position.setXYZ(i, point.x, point.y, point.z)
            }
        }
    }

    // Joints of the characters built from separate limbs (names such as C03LUpperArm)
    setJoints(person)
    {
        person.joints = {}
        person.body.traverse((child) =>
        {
            const match = child.name.match(/^C\d\d(Top|HeadPivot|[LR](?:UpperArm|LowerArm|Hand|UpperLeg|LowerLeg))$/)
            if(match)
                person.joints[match[1]] = child
        })
        person.rests = new Map(Object.values(person.joints).map((joint) => [ joint, { quaternion: joint.quaternion.clone(), position: joint.position.clone() } ]))
    }

    // Turns a joint around an axis of the character (forward, up, side), whatever the joint's own axes are
    turnJoint(person, joint, axis, angle)
    {
        if(!joint || Math.abs(angle) < 0.0005)
            return
        const root = person.group ?? person.mesh
        this.parentQuaternion.identity()
        for(let node = joint.parent; node && node !== root; node = node.parent)
            this.parentQuaternion.premultiply(node.quaternion)
        this.axis.copy(axis).applyQuaternion(this.parentQuaternion.invert()).normalize()
        joint.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis, angle))
    }

    // On top of the walk / standing pose: breathing, shifting the weight, stretching, waving
    updateGestures(walker, delta)
    {
        const { Top, HeadPivot, RUpperArm, RLowerArm, LUpperArm, LLowerArm } = walker.joints
        const time = this.time + walker.phase
        const still = 1 - walker.move

        walker.wave = follow(walker.wave, walker.state === 'greet' ? 1 : 0, 6, delta)
        walker.stretch = follow(walker.stretch, walker.state === 'stop' && walker.action === 'stretch' && walker.timer > 1 && walker.timer < 4.2 ? 1 : 0, 2.6, delta)

        const breath = Math.sin(time * 1.9)
        const shift = Math.sin(time * 0.55) * still
        const stretch = walker.stretch
        const wave = walker.wave

        this.turnJoint(walker, Top, FORWARD, shift * 0.018 + wave * 0.02)
        this.turnJoint(walker, Top, SIDE, breath * 0.012 * still + stretch * 0.13)
        this.turnJoint(walker, HeadPivot, FORWARD, walker.posture.head[1] - shift * 0.02 + wave * Math.sin(time * 4) * 0.04)
        this.turnJoint(walker, HeadPivot, UP, walker.posture.head[0])
        this.turnJoint(walker, HeadPivot, SIDE, stretch * 0.25)

        // Arms: a little swing while standing; up and out to stretch; the right one up and moving to wave
        // (the arms hang straight down whatever the shoulders do, a little away from the body)
        const idle = breath * 0.025 * still
        const { roll } = walker.posture
        this.turnJoint(walker, LUpperArm, FORWARD, - roll + 0.03)
        this.turnJoint(walker, RUpperArm, FORWARD, - roll - 0.1)
        this.turnJoint(walker, LUpperArm, FORWARD, idle + stretch * 2.55)
        this.turnJoint(walker, RUpperArm, FORWARD, - idle - Math.max(stretch * 2.55, wave * 2.2))
        this.turnJoint(walker, LUpperArm, SIDE, shift * 0.06)
        this.turnJoint(walker, RUpperArm, SIDE, - shift * 0.06)
        this.turnJoint(walker, LLowerArm, FORWARD, stretch * 0.5)
        this.turnJoint(walker, RLowerArm, FORWARD, - stretch * 0.5 - wave * (0.3 + Math.sin(this.time * 9) * 0.45))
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
        walker.greeted -= delta

        // The bike comes by: stop, turn to it and wave - once in a while, and not when it is about to run into them
        if(walker.state !== 'greet' && walker.greeted <= 0 && bikeDistance < 9 && bikeDistance > 4)
        {
            walker.state = 'greet'
            walker.timer = random(2.4, 3.2)
            walker.greeted = random(25, 45)
        }

        if(walker.state === 'greet')
        {
            if(walker.timer <= 0 || bikeDistance < 2.6)
            {
                walker.state = 'walk'
                walker.timer = random(14, 32)
            }
        }
        else if(walker.state === 'walk')
        {
            if(walker.timer <= 0 && bikeDistance > 7)
            {
                walker.state = 'stop'
                walker.timer = random(6, 11)
                walker.action = Math.random() < 0.4 ? 'stretch' : 'look'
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
            target = Math.sin(Math.floor(walker.timer * 0.6) * 78.233) * 0.6    // looks somewhere for a moment, then elsewhere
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
            const sitter = { name, mesh, bench, seatX, yaw: 0, pitch: 0, wave: 0, doze: 0, greeted: random(0, 5), phase: random(0, 10) }

            let jointed = false
            this.models[name].traverse((child) => { jointed ||= /HeadPivot$/.test(child.name) })
            if(jointed)
            {
                sitter.body = this.models[name].clone()
                this.setJoints(sitter)
                // Head and back come merged with the hips: put back on their joints
                sitter.body.updateMatrixWorld(true)
                const merged = sitter.body.isMesh ? sitter.body : sitter.body.children.find((child) => child.isMesh)
                if(merged && !sitter.joints.HeadPivot.getObjectByProperty('isMesh', true))
                    splitParts(merged, (part) => part.max.y * merged.scale.y > 1.3 ? sitter.joints.HeadPivot : part.max.y * merged.scale.y > 1 ? sitter.joints.Top : null)
            }
            else
            {
                sitter.body = new AutoRig(this.models[name], { ...SITTER_RIG, warp: (point) => { point.z += POSTURES[name].shear * Math.max(0, point.y - POSTURES[name].y) } }).create()
                sitter.bones = sitter.body.bones
            }
            mesh.add(sitter.body)
            if(sitter.joints)
                this.straighten(sitter, name)
            this.game.scene.add(mesh)
            this.sitters.push(sitter)
            return sitter
        }

        // Two friends chatting on the same bench (seen from A, B is on the left: + = turned to the left)
        const friendA = create('sitterA', 19.3, 4.3, - 0.5)
        const friendB = create('sitterB', 19.3, 4.3, 0.5)
        if(friendA && friendB)
        {
            friendA.friendSide = 1
            friendB.friendSide = - 1
        }
        this.chat = { mode: 'talkA', timer: 3 }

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
            else if(walker.state === 'greet')
            {
                targetYaw = Math.atan2(- (this.bikePosition.z - z), this.bikePosition.x - x)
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

            // Joints without a clip start from their rest pose, so that the gestures don't add up
            for(const [ joint, rest ] of walker.rests)
            {
                if(!walker.tracks.some((track) => track.node === joint && track.property === 'quaternion'))
                    joint.quaternion.copy(rest.quaternion)
            }
            this.updateGestures(walker, delta)
            this.updateHead(walker, delta, x, z, bikeDistance)
        }
    }

    // Who talks, who listens, or both enjoying the view
    updateChat(delta)
    {
        this.chat.timer -= delta
        if(this.chat.timer > 0)
            return
        const modes = [ 'talkA', 'talkB', 'view' ].filter((mode) => mode !== this.chat.mode)
        this.chat.mode = modes[Math.floor(Math.random() * modes.length)]
        this.chat.timer = this.chat.mode === 'view' ? random(3, 6) : random(4, 8)
    }

    updateSitter(sitter, delta)
    {
        const time = this.time + sitter.phase
        const chatting = sitter.friendSide !== undefined
        const talking = chatting && this.chat.mode === (sitter.name === 'sitterA' ? 'talkA' : 'talkB')
        const listening = chatting && this.chat.mode !== 'view' && ! talking

        // Where to look
        const position = sitter.mesh.position
        const bikeX = this.bikePosition.x - position.x
        const bikeZ = this.bikePosition.z - position.z
        const bikeDistance = Math.hypot(bikeX, bikeZ)
        this.axis.copy(FORWARD).applyQuaternion(sitter.mesh.quaternion)
        const toBike = shortestAngle(Math.atan2(- this.axis.z, this.axis.x), Math.atan2(- bikeZ, bikeX))
        const seesBike = bikeDistance < 9 && Math.abs(toBike) < 2

        let yaw = Math.sin(Math.floor(time * 0.35) * 78.233) * 0.45
        let pitch = Math.sin(time * 0.7) * 0.03
        let sway = 0
        if(seesBike)
        {
            yaw = THREE.MathUtils.clamp(toBike, - 1, 1)
        }
        else if(talking)
        {
            yaw = sitter.friendSide * (0.75 + Math.sin(time * 0.9) * 0.15)
            pitch = Math.sin(time * 6.5) * 0.07 * Math.max(0, Math.sin(time * 1.3)) + Math.sin(time * 2.1) * 0.05
            sway = Math.sin(time * 1.7) * 0.035
        }
        else if(listening)
        {
            yaw = sitter.friendSide * 0.7
            pitch = - Math.pow(Math.max(0, Math.sin(time * 0.9)), 6) * (0.5 + 0.5 * Math.sin(time * 9)) * 0.22      // nods now and then
        }

        // Alone on the bench: gets sleepy, the head sinks and comes back up with a start
        if(!chatting)
        {
            const cycle = (time % 26) / 26
            const sleepy = seesBike ? 0 : smooth(0.35, 0.72, cycle) * (1 - smooth(0.75, 0.765, cycle))
            sitter.doze = follow(sitter.doze, sleepy, sleepy < sitter.doze ? 9 : 3, delta)
            yaw *= 1 - sitter.doze
            pitch -= sitter.doze * 0.6

            sitter.greeted -= delta
            if(bikeDistance < 8 && seesBike && sitter.greeted <= 0)
            {
                sitter.greeting = 2.6
                sitter.greeted = random(25, 45)
            }
            sitter.greeting = Math.max(0, (sitter.greeting ?? 0) - delta)
            sitter.wave = follow(sitter.wave, sitter.greeting > 0 ? 1 : 0, 6, delta)
        }

        sitter.yaw = follow(sitter.yaw, yaw, 4, delta)
        sitter.pitch = follow(sitter.pitch, pitch, sitter.doze > 0.1 ? 6 : 14, delta)
        const breath = Math.sin(time * 1.8)

        if(sitter.bones)
        {
            const { chest, head, shinA, shinB } = sitter.bones
            chest.rotation.set(sway * 0.6, sitter.yaw * 0.14, breath * 0.012 + sway)
            chest.scale.set(1 + breath * 0.012, 1 + breath * 0.007, 1)
            head.rotation.set(Math.sin(time * 0.8) * 0.05, sitter.yaw * 0.86, sitter.pitch, 'YXZ')

            // One of them swings her feet while they talk
            const swing = sitter.name === 'sitterB' && this.chat.mode !== 'view' ? 1 : 0
            sitter.swing = follow(sitter.swing ?? 0, swing, 2, delta)
            shinA.rotation.z = (0.5 + 0.5 * Math.sin(time * 2.6)) * 0.28 * sitter.swing
            shinB.rotation.z = (0.5 - 0.5 * Math.sin(time * 2.6)) * 0.28 * sitter.swing
        }
        else
        {
            for(const [ joint, rest ] of sitter.rests)
                joint.quaternion.copy(rest.quaternion)
            const { Top, HeadPivot, RUpperArm, RLowerArm } = sitter.joints
            this.turnJoint(sitter, Top, SIDE, breath * 0.012 - sitter.doze * 0.09)
            this.turnJoint(sitter, HeadPivot, SIDE, sitter.pitch)
            this.turnJoint(sitter, HeadPivot, FORWARD, sitter.posture.head[1])
            this.turnJoint(sitter, HeadPivot, UP, sitter.yaw + sitter.posture.head[0])
            this.turnJoint(sitter, RUpperArm, SIDE, sitter.wave * 1.5)
            this.turnJoint(sitter, RUpperArm, FORWARD, - sitter.wave * 1.05)
            this.turnJoint(sitter, RLowerArm, SIDE, sitter.wave * 0.9)
            this.turnJoint(sitter, RLowerArm, FORWARD, - sitter.wave * Math.sin(this.time * 9) * 0.45)
        }
    }

    updateSitters(delta)
    {
        this.updateChat(delta)
        for(const sitter of this.sitters)
        {
            const bench = sitter.bench
            sitter.mesh.visible = Math.hypot(bench.position.x - this.bikePosition.x, bench.position.z - this.bikePosition.z) < ACTIVE_DISTANCE
            if(!sitter.mesh.visible)
                continue
            this.sitterOffset.set(sitter.seatX, BENCH_SEAT.y, BENCH_SEAT.z).multiply(bench.scale).applyQuaternion(bench.quaternion)
            sitter.mesh.position.copy(bench.position).add(this.sitterOffset)
            sitter.mesh.quaternion.copy(bench.quaternion).multiply(this.sitterTurn)
            this.updateSitter(sitter, delta)
        }
    }

    update()
    {
        const delta = Math.min(this.game.ticker.delta, 1 / 20)
        this.time += delta
        this.bikePosition.copy(this.game.physicalVehicle.position)

        this.updateWalkers(delta)
        this.updateSitters(delta)
    }
}
