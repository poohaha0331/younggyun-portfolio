import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { smooth } from './Rig.js'
import { Person, STRIDE } from './Person.js'

// Park people: three walkers strolling around the lake path (they stop to look at the lake, stretch,
// wave at the bike when it comes by and step aside when it gets too close),
// and three people sitting on benches (two friends chatting, one dozing off; they follow their bench if it gets pushed).
// Models: static/people/people.glb (made by scripts/characters/build.js), moved by Person.js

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

const random = (min, max) => min + Math.random() * (max - min)
const follow = (value, target, rate, delta) => value + (target - value) * Math.min(1, rate * delta)

const FORWARD = new THREE.Vector3(1, 0, 0)                  // where the models look
const SITTING = { x: 0.58, seat: 0.065 }                     // hips, from the seat point: near the front edge, the short legs hang over it

export class ParkPeople
{
    constructor(models, world)
    {
        this.game = Game.getInstance()
        this.models = models
        this.world = world                  // game.world is not assigned yet while the world is being built

        this.bikePosition = new THREE.Vector3()
        this.axis = new THREE.Vector3()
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
        const create = (name, angle, direction, pace, lane) =>
        {
            const model = this.models[name]
            if(!model)
                return

            const walker = {}
            walker.group = new THREE.Group()
            walker.group.add(model)
            walker.person = new Person(model)
            walker.phase = Math.random()                             // not all in step
            walker.clock = random(0, 10)

            walker.speed = 1.0 * pace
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
            walker.action = 'look'
            walker.greeted = random(0, 6)                            // seconds before the next wave
            walker.wave = 0
            walker.stretch = 0

            this.game.scene.add(walker.group)
            this.walkers.push(walker)
        }

        // Around the lake path, spread out, not all in the same direction
        create('walkerA', 1.1, 1, 1.05, 0.7)
        create('walkerB', 3.7, - 1, 0.95, - 0.7)
        create('walkerC', 5.4, 1, 1, 0.7)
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

    // The head turns towards the bike when it passes, otherwise ahead (or here and there while standing)
    updateHead(walker, delta, x, z, bikeDistance)
    {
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

            const mesh = new THREE.Group()
            const sitter = { name, mesh, bench, seatX, yaw: 0, pitch: 0, wave: 0, doze: 0, swing: 0, greeted: random(0, 5), phase: random(0, 10) }
            sitter.person = new Person(this.models[name])
            mesh.add(this.models[name])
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

            walker.group.position.set(x, 0, z)
            walker.group.rotation.y = walker.yaw

            this.updateHead(walker, delta, x, z, bikeDistance)

            // The steps follow the distance: the feet don't slide
            walker.phase = (walker.phase + walker.speed * hurry * walker.move * delta / STRIDE) % 1
            walker.clock += delta
            walker.wave = follow(walker.wave, walker.state === 'greet' ? 1 : 0, 6, delta)
            const stretching = walker.state === 'stop' && walker.action === 'stretch' && walker.timer > 1 && walker.timer < 4.2
            walker.stretch = follow(walker.stretch, stretching ? 1 : 0, 2.6, delta)
            walker.person.stand({ phase: walker.phase, move: walker.move, time: walker.clock, wave: walker.wave, stretch: walker.stretch, headYaw: walker.headYaw })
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
            pitch -= sitter.doze * (0.17 + Math.sin(time * 2.2) * 0.05)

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

        // One of them swings her feet while they talk
        sitter.swing = follow(sitter.swing, sitter.name === 'sitterB' && this.chat.mode !== 'view' ? 1 : 0, 2, delta)
        const beat = time * 4
        sitter.talk = follow(sitter.talk ?? 0, talking && Math.sin(time * 0.8) > - 0.4 ? 1 : 0, 5, delta)

        sitter.person.sit({
            time,
            ...SITTING,
            hands: [ 0.21, 0.10, 0.085 ],
            feet: [ Math.sin(beat) * (0.25 + 0.75 * sitter.swing), Math.sin(beat + 2.6) * (0.25 + 0.75 * sitter.swing) ].map((v) => v * (1 - (sitter.doze ?? 0))),
            headYaw: sitter.yaw,
            headPitch: sitter.pitch,
            headRoll: Math.sin(time * 1.1) * 0.05 + (sitter.doze ?? 0) * 0.1,
            lean: sway - (sitter.doze ?? 0) * 0.06,
            sway: sway * 0.6,
            wave: sitter.wave,
            doze: sitter.doze ?? 0,
            gesture: sitter.talk,
            breath,
        })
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
