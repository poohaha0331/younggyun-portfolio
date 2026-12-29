import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { AutoRig, smooth } from './AutoRig.js'

// Park animals: a pigeon flock pecking at seeds (flies off when the bike comes close, comes back later)
// and a cat, a rabbit and a squirrel wandering on the lawns (run away from the bike).
// Models: static/animals/animals.glb, in one piece: AutoRig.js gives them bones (head, legs, tail, ears)

// Pigeon flocks (on paved ground): the avenue, the start plaza, the 3 o'clock road to the circuit
const FLOCKS = [
    { x: 1.2, z: 40, count: 9 },
    { x: - 5, z: 61, count: 7 },
    { x: 38, z: - 15.5, count: 6 },
]
const LAKE = { x: 0, z: - 15, radius: 29 }
const ACTIVE_DISTANCE = 50                   // farther than this from the bike: hidden, no animation (performance)

const shortestAngle = (from, to) =>
{
    let delta = (to - from) % (Math.PI * 2)
    if(delta > Math.PI) delta -= Math.PI * 2
    if(delta < - Math.PI) delta += Math.PI * 2
    return delta
}

const follow = (value, target, rate, delta) => value + (target - value) * Math.min(1, rate * delta)
const TAIL_TURN = - 1.35                     // brings the squirrel's tail from its side to its back
const random = (min, max) => min + Math.random() * (max - min)

// Bones and what belongs to them (all animals face +x)
const RIGS = {
    // The model stands sideways with its face turned to the side: turned so that the body points forward
    cat: {
        bake: new THREE.Matrix4().makeRotationY(- Math.PI * 0.5),
        bones: [
            [ 'body', null, [ - 0.11, 0.12, 0 ] ],
            [ 'head', 'body', [ 0.165, 0.27, 0 ] ],
            [ 'tail1', 'body', [ - 0.17, 0.23, - 0.05 ] ],
            [ 'tail2', 'tail1', [ - 0.26, 0.31, - 0.05 ] ],
            [ 'tail3', 'tail2', [ - 0.28, 0.4, - 0.05 ] ],
            [ 'legFL', 'body', [ 0.155, 0.13, - 0.08 ] ],
            [ 'legFR', 'body', [ 0.155, 0.13, 0.03 ] ],
            [ 'legBL', 'body', [ - 0.11, 0.13, - 0.1 ] ],
            [ 'legBR', 'body', [ - 0.11, 0.13, 0.03 ] ],
        ],
        weights: (x, y, z, part) =>
        {
            if(part.min.x > 0.02 && part.min.y > 0.2)
                return { head: 1 }
            if(part.max.x < - 0.09 && part.min.y > 0.15)
            {
                const b = smooth(0.25, 0.33, y)
                const c = smooth(0.35, 0.43, y)
                return { tail1: 1 - b, tail2: b * (1 - c), tail3: c }
            }
            const leg = 1 - smooth(0.05, 0.13, y)
            const name = `leg${x > 0.02 ? 'F' : 'B'}${z < (x > 0.02 ? - 0.025 : - 0.035) ? 'L' : 'R'}`
            return { body: 1 - leg, [name]: leg }
        },
    },
    rabbit: {
        bones: [
            [ 'body', null, [ - 0.03, 0.03, 0 ] ],
            [ 'head', 'body', [ 0.0, 0.19, 0 ] ],
            [ 'earL', 'head', [ - 0.01, 0.29, - 0.03 ] ],
            [ 'earR', 'head', [ - 0.01, 0.29, 0.035 ] ],
            [ 'feet', null, [ 0.03, 0, 0 ] ],
        ],
        weights: (x, y, z, part) =>
        {
            if(part.min.y > 0.25)
            {
                const ear = smooth(0.27, 0.33, y)
                return { head: 1 - ear, [z < 0 ? 'earL' : 'earR']: ear }
            }
            const head = part.min.y > 0.19 ? 1 : smooth(0.165, 0.205, y)
            const feet = 1 - smooth(0.035, 0.075, y)
            return { head, feet, body: Math.max(0, 1 - head - feet) }
        },
    },
    // The tail comes out at the side of the model: brought behind the back (tail bone, see updatePose)
    squirrel: {
        bones: [
            [ 'body', null, [ 0.02, 0.03, - 0.09 ] ],
            [ 'head', 'body', [ 0.04, 0.17, - 0.09 ] ],
            [ 'tail1', null, [ 0.0, 0.04, - 0.05 ] ],
            [ 'tail2', 'tail1', [ - 0.05, 0.2, 0.09 ] ],
            [ 'tail3', 'tail2', [ - 0.05, 0.33, 0.09 ] ],
        ],
        weights: (x, y, z, part) =>
        {
            // Low: beside the body. High: whatever is outside the round head
            const low = smooth(0.0, 0.03, z)
            const high = smooth(0.1, 0.112, Math.hypot(x - 0.05, y - 0.21, z + 0.09))
            const tail = part.max.y - part.min.y < 0.1 ? 0 : THREE.MathUtils.lerp(low, high, smooth(0.17, 0.23, y))
            if(tail > 0)
            {
                const b = smooth(0.12, 0.24, y)
                const c = smooth(0.27, 0.37, y)
                const head = smooth(0.16, 0.2, y)
                return { tail1: tail * (1 - b), tail2: tail * b * (1 - c), tail3: tail * c, body: (1 - tail) * (1 - head), head: (1 - tail) * head }
            }
            const head = smooth(0.16, 0.2, y)
            return { head, body: 1 - head }
        },
    },
    pigeon: {
        bones: [
            [ 'body', null, [ 0, 0.06, 0 ] ],
            [ 'head', 'body', [ 0.03, 0.16, 0 ] ],
            [ 'legL', null, [ 0.005, 0.05, - 0.025 ] ],
            [ 'legR', null, [ 0.005, 0.05, 0.025 ] ],
        ],
        weights: (x, y, z, part) =>
        {
            if(part.max.y < 0.06)
                return { [z < 0 ? 'legL' : 'legR']: 1 }
            const head = part.min.y > 0.17 ? 1 : smooth(0.14, 0.19, y)
            return { head, body: 1 - head }
        },
    },
}

export class ParkAnimals
{
    constructor()
    {
        this.game = Game.getInstance()

        this.models = {}
        const sources = [ this.game.resources.animalsModel, this.game.resources.peopleModel ].filter(Boolean)
        for(const child of sources.flatMap((source) => [ ...source.scene.children ]))
        {
            this.game.materials.updateObject(child)
            child.traverse((mesh) =>
            {
                if(mesh.isMesh)
                {
                    mesh.castShadow = true
                    mesh.receiveShadow = true
                }
            })
            this.models[child.name] = child
        }

        this.rigs = {}
        for(const [ name, options ] of Object.entries(RIGS))
            this.rigs[name] = new AutoRig(this.models[name === 'pigeon' ? 'pigeonBody' : name], options)

        this.bikePosition = new THREE.Vector3()
        this.time = 0

        this.setPigeons()
        this.setWalkers()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 9)
    }

    setPigeons()
    {
        this.flocks = []
        for(const item of FLOCKS)
            this.setFlock(item)
    }

    setFlock(item)
    {
        const flock = {}
        flock.center = new THREE.Vector3(item.x, 0, item.z)
        flock.state = 'feeding'
        flock.timer = 0
        flock.visible = true
        flock.birds = []
        this.flocks.push(flock)

        const seeds = this.models.seeds.clone()
        seeds.position.copy(flock.center)
        seeds.castShadow = false
        this.game.scene.add(seeds)

        for(let i = 0; i < item.count; i++)
        {
            const bird = {}
            bird.group = new THREE.Group()
            bird.group.rotation.order = 'YZX'

            bird.body = this.rigs.pigeon.create()
            bird.bones = bird.body.bones
            bird.group.add(bird.body)

            bird.wingRight = this.models.pigeonWingRight.clone()           // positioned on its shoulder pivot (glb node)
            bird.wingRight.position.sub(bird.bones.body.origin)
            bird.bones.body.add(bird.wingRight)

            bird.wingLeft = this.models.pigeonWingLeft.clone()
            bird.wingLeft.position.sub(bird.bones.body.origin)
            bird.bones.body.add(bird.wingLeft)

            const angle = Math.random() * Math.PI * 2
            const radius = 0.3 + Math.sqrt(Math.random()) * 1.3
            bird.home = new THREE.Vector3(flock.center.x + Math.cos(angle) * radius, 0, flock.center.z + Math.sin(angle) * radius)
            bird.group.position.copy(bird.home)
            bird.group.rotation.y = Math.random() * Math.PI * 2
            bird.targetYaw = bird.group.rotation.y

            bird.phase = Math.random() * 10
            bird.peckSpeed = 5 + Math.random() * 3
            bird.action = 'peck'
            bird.timer = Math.random() * 3
            bird.goal = bird.home.clone()
            bird.speed = 0
            bird.step = 0
            bird.peck = 0
            bird.look = 0
            bird.velocity = new THREE.Vector3()
            bird.delay = 0
            bird.start = new THREE.Vector3()
            bird.duration = 3

            // Tiny birds: their shadows are not visible enough to be worth drawing them twice
            bird.group.traverse((child) => { if(child.isMesh) child.castShadow = false })

            this.foldWings(bird)
            this.game.scene.add(bird.group)
            flock.birds.push(bird)
        }
    }

    foldWings(bird)
    {
        // The model's wings are folded against the body
        bird.wingRight.rotation.x = 0
        bird.wingLeft.rotation.x = 0
    }

    flapWings(bird, speed = 28)
    {
        // Open the wings upward / outward and beat
        const angle = 0.75 + Math.sin(this.time * speed + bird.phase) * 0.6
        bird.wingRight.rotation.x = - angle
        bird.wingLeft.rotation.x = angle
    }

    takeOff(flock)
    {
        flock.state = 'flying'
        flock.timer = 0

        // The nearest birds go first, the others follow
        const order = [ ...flock.birds ].sort((a, b) => a.group.position.distanceToSquared(this.bikePosition) - b.group.position.distanceToSquared(this.bikePosition))

        for(const bird of flock.birds)
        {
            const away = new THREE.Vector3(bird.group.position.x - this.bikePosition.x, 0, bird.group.position.z - this.bikePosition.z)
            if(away.lengthSq() < 0.01)
                away.set(1, 0, 0)
            away.normalize()
            away.x += (Math.random() - 0.5) * 0.9
            away.z += (Math.random() - 0.5) * 0.9
            away.normalize()

            const speed = 3.5 + Math.random() * 2.5
            bird.velocity.set(away.x * speed, 2.5 + Math.random() * 1.5, away.z * speed)
            bird.delay = order.indexOf(bird) * 0.07 + Math.random() * 0.1
            bird.targetYaw = Math.atan2(- away.z, away.x)
            bird.group.visible = true
        }
    }

    updatePigeons(delta)
    {
        for(const flock of this.flocks)
            this.updateFlock(flock, delta)
    }

    updateFlock(flock, delta)
    {
        flock.timer += delta

        const bikeDistance = Math.hypot(this.bikePosition.x - flock.center.x, this.bikePosition.z - flock.center.z)

        if((flock.state === 'feeding' || flock.state === 'returning') && bikeDistance < 7.5)
            this.takeOff(flock)

        // Far away while feeding: hidden, not animated
        if(flock.state === 'feeding')
        {
            const near = bikeDistance < ACTIVE_DISTANCE
            if(near !== flock.visible)
            {
                flock.visible = near
                for(const bird of flock.birds)
                    bird.group.visible = near
            }
            if(!near)
                return
        }

        if(flock.state === 'away' && flock.timer > 9 && bikeDistance > 16)
        {
            flock.state = 'returning'
            flock.timer = 0

            for(const bird of flock.birds)
            {
                const angle = Math.random() * Math.PI * 2
                bird.start.set(flock.center.x + Math.cos(angle) * 26, 11 + Math.random() * 5, flock.center.z + Math.sin(angle) * 26)
                bird.duration = 3.2 + Math.random() * 1.6
                bird.group.position.copy(bird.start)
                bird.targetYaw = Math.atan2(- (bird.home.z - bird.start.z), bird.home.x - bird.start.x)
                bird.group.rotation.y = bird.targetYaw
                bird.group.visible = true
            }
        }

        let landed = 0

        for(const bird of flock.birds)
        {
            const group = bird.group

            if(flock.state === 'feeding')
            {
                this.updateFeedingBird(flock, bird, delta)
                this.foldWings(bird)
            }
            else if(flock.state === 'flying')
            {
                if(flock.timer < bird.delay)
                {
                    // Startled: head up, ducks before the jump
                    this.poseBird(bird, { duck: smooth(bird.delay - 0.16, bird.delay, flock.timer) })
                    continue
                }

                this.poseBird(bird, { flying: 1 })
                bird.velocity.y += 1.6 * delta
                group.position.addScaledVector(bird.velocity, delta)
                group.rotation.y += shortestAngle(group.rotation.y, bird.targetYaw) * Math.min(1, delta * 8)
                group.rotation.z = 0.3
                this.flapWings(bird)
            }
            else if(flock.state === 'returning')
            {
                const progress = Math.min(1, flock.timer / bird.duration)
                const eased = 1 - Math.pow(1 - progress, 2)

                group.position.lerpVectors(bird.start, bird.home, eased)
                group.position.y = bird.start.y * Math.pow(1 - progress, 1.6)
                group.rotation.y += shortestAngle(group.rotation.y, bird.targetYaw) * Math.min(1, delta * 6)
                group.rotation.z = - 0.15 * (1 - progress)

                // Legs out and body up just before touching the ground
                this.poseBird(bird, { flying: 1 - smooth(0.72, 0.95, progress), brake: progress < 1 ? smooth(0.7, 0.92, progress) : 0 })

                if(progress < 1)
                {
                    this.flapWings(bird, progress > 0.8 ? 36 : 24)
                }
                else
                {
                    this.foldWings(bird)
                    landed++
                }
            }
        }

        if(flock.state === 'flying' && flock.timer > 6)
        {
            flock.state = 'away'
            flock.timer = 0
            for(const bird of flock.birds)
                bird.group.visible = false
        }

        if(flock.state === 'returning' && landed === flock.birds.length)
        {
            flock.state = 'feeding'
            flock.timer = 0
            for(const bird of flock.birds)
            {
                bird.action = 'look'
                bird.timer = random(0.4, 1.6)
                bird.speed = 0
            }
        }
    }

    // One pigeon on the ground: pecks, looks around, walks a few steps to another seed
    updateFeedingBird(flock, bird, delta)
    {
        const position = bird.group.position
        const rotation = bird.group.rotation

        bird.timer -= delta
        if(bird.timer <= 0)
        {
            const choice = Math.random()
            if(bird.action !== 'walk' && choice < 0.45)
            {
                const angle = Math.random() * Math.PI * 2
                const radius = 0.25 + Math.sqrt(Math.random()) * 1.45
                bird.action = 'walk'
                bird.goal.set(flock.center.x + Math.cos(angle) * radius, 0, flock.center.z + Math.sin(angle) * radius)
                bird.timer = 6
            }
            else if(choice < 0.85)
            {
                bird.action = 'peck'
                bird.timer = random(1.5, 4)
            }
            else
            {
                bird.action = 'look'
                bird.timer = random(0.8, 2)
            }
        }

        let speed = 0
        if(bird.action === 'walk')
        {
            const x = bird.goal.x - position.x
            const z = bird.goal.z - position.z
            if(Math.hypot(x, z) < 0.12)
            {
                bird.action = 'peck'
                bird.timer = random(1.5, 4)
            }
            else
            {
                bird.targetYaw = Math.atan2(- z, x)
                // Turns on the spot first, then goes
                speed = 0.42 * Math.max(0, Math.cos(shortestAngle(rotation.y, bird.targetYaw)))
            }
        }

        rotation.y += shortestAngle(rotation.y, bird.targetYaw) * Math.min(1, delta * 5)
        rotation.z = 0
        bird.speed = follow(bird.speed, speed, 8, delta)
        position.x += Math.cos(rotation.y) * bird.speed * delta
        position.z -= Math.sin(rotation.y) * bird.speed * delta
        position.y = 0
        bird.step += bird.speed * delta / 0.13

        const peck = bird.action === 'peck' ? Math.pow(Math.max(0, Math.sin(this.time * bird.peckSpeed + bird.phase)), 4) : 0
        bird.peck = follow(bird.peck, peck, 18, delta)

        this.poseBird(bird, { peck: bird.peck, walk: Math.min(1, bird.speed / 0.3), look: bird.action === 'look' ? 1 : 0 })
    }

    poseBird(bird, { peck = 0, walk = 0, look = 0, flying = 0, duck = 0, brake = 0 })
    {
        const { body, head, legL, legR } = bird.bones

        // Pigeon walk: the head stays behind while the body moves on, then shoots forward
        const phase = ((bird.step * 2) % 1 + 1) % 1
        const thrust = phase < 0.7 ? 1 - phase / 0.7 * 2 : - 1 + (phase - 0.7) / 0.3 * 2
        const swing = Math.sin(bird.step * Math.PI * 2) * 0.65 * walk
        // Head turns in small jerks when it looks around
        bird.look += (Math.sin(Math.floor(this.time * 1.7 + bird.phase) * 12.9898) * 0.9 * look - bird.look) * 0.3

        body.position.copy(body.rest)
        body.position.y += Math.abs(Math.sin(bird.step * Math.PI * 2)) * 0.008 * walk - duck * 0.03
        body.rotation.set(0, 0, - peck * 0.62 + duck * 0.1 + brake * 0.5)
        head.position.copy(head.rest)
        head.position.x += thrust * 0.022 * walk + flying * 0.012
        head.position.y += look * 0.012 - flying * 0.012
        head.rotation.set(0, bird.look, - peck * 0.55 - brake * 0.3)
        legL.rotation.z = swing - flying * 1.4 + brake * 0.6
        legR.rotation.z = - swing - flying * 1.4 + brake * 0.6
    }

    setWalkers()
    {
        this.walkers = []

        const create = (modelName, home, options) =>
        {
            const walker = {
                ...options,
                kind: modelName,
                mesh: this.rigs[modelName].create(),
                action: 'look',
                pose: { sit: 0, stretch: 0, alert: 0, nibble: 0, headYaw: 0, headPitch: 0, move: 0, run: 0 },
                home: new THREE.Vector2(home.x, home.z),
                position: new THREE.Vector2(home.x, home.z),
                target: new THREE.Vector2(home.x, home.z),
                yaw: Math.random() * Math.PI * 2,
                state: 'idle',
                timer: Math.random() * 3,
                hopPhase: 0,
                speed: 0,
                heading: new THREE.Vector2(1, 0),
                gait: modelName === 'cat' ? 'walk' : 'hop',
                lookPhase: Math.random() * 10,
            }
            walker.mesh.rotation.order = 'YZX'
            walker.mesh.scale.setScalar(options.scale ?? 1)
            walker.mesh.position.set(home.x, 0, home.z)
            this.game.scene.add(walker.mesh)
            this.walkers.push(walker)
        }

        // On the paved paths (the lawn grass is taller than these little animals)
        create('cat', { x: - 2.6, z: 51 }, { walkSpeed: 0.62, runSpeed: 7.5, roam: 2.4, homeRadius: 7, hop: 0.03, hopRate: 9, fleeRadius: 7, calmRadius: 13 })
        create('rabbit', { x: 2.8, z: 25 }, { walkSpeed: 0.9, runSpeed: 7, roam: 1.6, homeRadius: 6, hop: 0.12, hopRate: 6, fleeRadius: 7.5, calmRadius: 13 })
        create('squirrel', { x: 29.1, z: - 4.4 }, { walkSpeed: 1.3, runSpeed: 8, roam: 1.5, homeRadius: 6, hop: 0.08, hopRate: 10, fleeRadius: 6.5, calmRadius: 12, avoidLake: false })

        // More friends around the lake path
        create('cat', { x: - 11, z: - 45.4 }, { walkSpeed: 0.62, runSpeed: 7.5, roam: 2.4, homeRadius: 6, hop: 0.03, hopRate: 9, fleeRadius: 7, calmRadius: 13, avoidLake: false })
        create('rabbit', { x: - 30.4, z: - 4 }, { walkSpeed: 0.9, runSpeed: 7, roam: 1.6, homeRadius: 6, hop: 0.12, hopRate: 6, fleeRadius: 7.5, calmRadius: 13, avoidLake: false })
        create('rabbit', { x: 28, z: - 31.2 }, { walkSpeed: 0.9, runSpeed: 7, roam: 1.6, homeRadius: 6, hop: 0.12, hopRate: 6, fleeRadius: 7.5, calmRadius: 13, avoidLake: false })
        create('squirrel', { x: - 16.1, z: 13 }, { walkSpeed: 1.3, runSpeed: 8, roam: 1.5, homeRadius: 6, hop: 0.08, hopRate: 10, fleeRadius: 6.5, calmRadius: 12, avoidLake: false })
        create('squirrel', { x: - 30.4, z: - 26 }, { walkSpeed: 1.3, runSpeed: 8, roam: 1.5, homeRadius: 6, hop: 0.08, hopRate: 10, fleeRadius: 6.5, calmRadius: 12, avoidLake: false })
    }

    updateWalkers(delta)
    {
        const direction = new THREE.Vector2()

        for(const walker of this.walkers)
        {
            const bikeDistance = Math.hypot(this.bikePosition.x - walker.position.x, this.bikePosition.z - walker.position.y)
            let speed = 0

            walker.mesh.visible = bikeDistance < ACTIVE_DISTANCE
            if(!walker.mesh.visible)
                continue

            if(bikeDistance < walker.fleeRadius)
                walker.state = 'flee'

            if(walker.state === 'flee')
            {
                direction.set(walker.position.x - this.bikePosition.x, walker.position.y - this.bikePosition.z)
                if(direction.lengthSq() < 0.001)
                    direction.set(1, 0)
                direction.normalize()

                // Don't run too far from home, and never into the lake
                const toHome = new THREE.Vector2(walker.home.x - walker.position.x, walker.home.y - walker.position.y)
                const homeDistance = toHome.length()
                const homeRadius = walker.homeRadius ?? 10
                if(homeDistance > homeRadius)
                    direction.addScaledVector(toHome.normalize(), Math.min(2, (homeDistance - homeRadius) * 0.5))

                const lakeDistance = Math.hypot(walker.position.x - LAKE.x, walker.position.y - LAKE.z)
                if(walker.avoidLake !== false && lakeDistance < LAKE.radius + 4 || lakeDistance < LAKE.radius - 1)
                    direction.add(new THREE.Vector2(walker.position.x - LAKE.x, walker.position.y - LAKE.z).normalize().multiplyScalar(1.5))

                direction.normalize()
                speed = walker.runSpeed

                if(bikeDistance > walker.calmRadius)
                {
                    walker.state = 'idle'
                    walker.timer = 2.5 + Math.random() * 2
                    walker.action = walker.kind === 'cat' ? 'look' : 'alert'        // looks back at what scared it
                }
            }
            else if(walker.state === 'idle')
            {
                walker.timer -= delta
                if(walker.timer <= 0)
                {
                    const angle = Math.random() * Math.PI * 2
                    const radius = Math.random() * walker.roam
                    walker.target.set(walker.home.x + Math.cos(angle) * radius, walker.home.y + Math.sin(angle) * radius)
                    walker.state = 'walk'
                }
            }
            else if(walker.state === 'walk')
            {
                direction.set(walker.target.x - walker.position.x, walker.target.y - walker.position.y)
                if(direction.length() < 0.2)
                {
                    walker.state = 'idle'
                    this.chooseAction(walker)
                }
                else
                {
                    direction.normalize()
                    speed = walker.walkSpeed
                }
            }

            this.moveWalker(walker, direction, speed, delta)
            this.updatePose(walker, bikeDistance, delta)
        }
    }

    // Rabbits and squirrels leap forward and rest between two leaps, the cat walks low with a light sway.
    moveWalker(walker, direction, targetSpeed, delta)
    {
        const fleeing = walker.state === 'flee'

        // Speed up quickly, slow down softly
        walker.speed += (targetSpeed - walker.speed) * Math.min(1, delta * (targetSpeed > walker.speed ? 7 : 5))
        if(targetSpeed === 0 && walker.speed < 0.05)
            walker.speed = 0
        if(targetSpeed > 0)
            walker.heading.copy(direction)
        const moving = Math.min(1, walker.speed / walker.walkSpeed)

        let height = 0
        let pitch = 0
        let roll = 0
        let stretch = 0
        let advance = 1

        if(walker.gait === 'hop')
        {
            // One leap: 0 -> airTime in the air, then a short rest on the ground
            const airTime = fleeing ? 0.8 : 0.55
            const rate = (fleeing ? 3.4 : 1.7)
            if(walker.speed > 0 || walker.hopPhase > 0)
            {
                const previous = walker.hopPhase
                walker.hopPhase = (walker.hopPhase + delta * rate) % 1
                if(walker.speed === 0 && walker.hopPhase < previous)
                    walker.hopPhase = 0                               // last leap finished: stay on the ground
            }
            const air = walker.hopPhase / airTime
            if(air > 0 && air < 1)
            {
                height = 4 * air * (1 - air) * walker.hop * (fleeing ? 1.7 : 1)
                pitch = Math.cos(air * Math.PI) * (fleeing ? 0.32 : 0.22)          // nose up, then down
                stretch = Math.sin(air * Math.PI) * 0.09
                advance = 1 / airTime
            }
            else
            {
                const ground = (walker.hopPhase - airTime) / (1 - airTime)
                stretch = walker.hopPhase > 0 ? - Math.sin(ground * Math.PI) * 0.09 : 0   // gathers before the next leap
                advance = 0
            }
        }
        else
        {
            // Steps follow the distance, so the paws don't slide; the gallop has a jump in every stride
            const run = smooth(1.5, 5, walker.speed)
            walker.hopPhase += delta * walker.speed / THREE.MathUtils.lerp(0.3, 1.9, run) * Math.PI * 2
            height = Math.max(0, Math.sin(walker.hopPhase)) * 0.12 * run + Math.abs(Math.sin(walker.hopPhase)) * 0.008 * moving
            roll = Math.sin(walker.hopPhase) * 0.05 * moving * (1 - run)
            pitch = Math.cos(walker.hopPhase) * 0.2 * run
            stretch = Math.cos(walker.hopPhase) * 0.08 * run
        }

        walker.position.addScaledVector(walker.heading, walker.speed * advance * delta)

        // Turn towards the movement; at rest, look around now and then
        if(walker.speed > 0)
        {
            const targetYaw = Math.atan2(- walker.heading.y, walker.heading.x)
            walker.yaw += shortestAngle(walker.yaw, targetYaw) * Math.min(1, delta * (fleeing ? 10 : 4))
        }
        const rest = 1 - moving
        const breath = Math.sin(this.time * 3 + walker.lookPhase) * 0.012 * rest

        const scale = walker.scale ?? 1
        walker.mesh.position.set(walker.position.x, height, walker.position.y)
        walker.mesh.rotation.set(roll, walker.yaw, pitch)
        walker.mesh.scale.set(scale * (1 + stretch), scale * (1 - stretch * 0.7 + breath), scale * (1 - stretch * 0.3))
    }

    // What to do while resting
    chooseAction(walker)
    {
        const choice = Math.random()
        if(walker.kind === 'cat')
            walker.action = choice < 0.55 ? 'sit' : choice < 0.75 ? 'stretch' : 'look'
        else if(walker.kind === 'rabbit')
            walker.action = choice < 0.45 ? 'nibble' : choice < 0.8 ? 'alert' : 'look'
        else
            walker.action = choice < 0.6 ? 'nibble' : choice < 0.85 ? 'alert' : 'look'
        walker.timer = walker.action === 'stretch' ? 3 : walker.action === 'sit' ? random(6, 12) : random(3, 6)
    }

    updatePose(walker, bikeDistance, delta)
    {
        const { pose, kind } = walker
        const bones = walker.mesh.bones
        const time = this.time + walker.lookPhase
        const resting = walker.state === 'idle'
        const on = (name) => resting && walker.action === name ? 1 : 0

        pose.sit = follow(pose.sit, on('sit'), 4, delta)
        pose.stretch = follow(pose.stretch, on('stretch'), 3, delta)
        pose.alert = follow(pose.alert, on('alert'), 7, delta)
        pose.nibble = follow(pose.nibble, on('nibble'), 6, delta)
        pose.move = follow(pose.move, Math.min(1, walker.speed / walker.walkSpeed), 10, delta)
        pose.run = smooth(1.5, 5, walker.speed)

        // Watches the bike when it is around, otherwise looks here and there
        let headYaw = 0
        if(walker.state !== 'flee')
        {
            const toBike = shortestAngle(walker.yaw, Math.atan2(- (this.bikePosition.z - walker.position.y), this.bikePosition.x - walker.position.x))
            if(bikeDistance < 16 && Math.abs(toBike) < 2.2)
                headYaw = THREE.MathUtils.clamp(toBike, - 1.1, 1.1)
            else if(resting)
                headYaw = Math.sin(Math.floor(time * 0.55) * 78.233) * 0.8
        }
        pose.headYaw = follow(pose.headYaw, headYaw * (1 - pose.nibble) * (1 - pose.stretch), 6, delta)

        if(kind === 'cat')
            this.poseCat(walker, bones, pose, time)
        else if(kind === 'rabbit')
            this.poseRabbit(walker, bones, pose, time)
        else
            this.poseSquirrel(walker, bones, pose, time)
    }

    poseCat(walker, bones, pose, time)
    {
        const phase = walker.hopPhase
        const walk = pose.move * (1 - pose.run)

        // Sitting: the front goes up around the hips. Stretching: the front goes down, the tail up
        const pitch = pose.sit * 0.52 - pose.stretch * 0.3
        bones.body.rotation.z = pitch
        bones.body.position.copy(bones.body.rest)
        bones.body.position.y -= pose.sit * 0.045
        bones.body.position.x -= pose.stretch * 0.03

        const legs = [ [ bones.legFL, 1, 0 ], [ bones.legFR, 1, Math.PI ], [ bones.legBL, 0, Math.PI ], [ bones.legBR, 0, 0 ] ]
        for(const [ leg, front, offset ] of legs)
        {
            // Walk: diagonal pairs. Run: both front paws, then both back paws
            const step = Math.sin(phase + offset) * 0.6 * walk + Math.sin(phase + (front ? 0.4 : 2.6)) * 1.0 * pose.run
            const lift = Math.max(0, Math.cos(phase + offset)) * 0.03 * walk

            // The paws stay on the ground whatever the body does
            const lever = (leg.origin.x - bones.body.origin.x)
            const rise = Math.sin(pitch) * lever + (bones.body.position.y - bones.body.rest.y)
            leg.position.copy(leg.rest)
            leg.position.x += Math.sin(pitch) * (lift - rise)
            leg.position.y += Math.cos(pitch) * (lift - rise)
            leg.rotation.z = step - pitch + (front ? pose.stretch * 0.7 : pose.sit * 0.25)
        }

        // The model's face looks sideways: a quarter turn brings it forward
        bones.head.position.copy(bones.head.rest)
        bones.head.position.y += Math.sin(phase * 2) * 0.006 * walk
        bones.head.rotation.set(0, Math.PI * 0.5 + pose.headYaw, - pitch + pose.stretch * 0.25 + Math.sin(time * 0.8) * 0.04, 'ZYX')

        // Tail: slow swish, straight behind when running
        const swish = Math.sin(time * 1.9)
        bones.tail1.rotation.set(swish * 0.22, 0, pose.run * 0.7 - pose.stretch * 0.3 - pitch * 0.4)
        bones.tail2.rotation.set(Math.sin(time * 1.9 - 0.7) * 0.32, 0, pose.run * 0.3)
        bones.tail3.rotation.set(Math.sin(time * 1.9 - 1.4) * 0.45, 0, Math.sin(time * 1.1) * 0.15)
    }

    poseRabbit(walker, bones, pose, time)
    {
        const nibble = pose.nibble
        const chew = Math.sin(time * 17) * nibble

        // Upright and listening / down at the grass
        bones.body.rotation.z = pose.alert * 0.16 - nibble * 0.38
        bones.body.scale.set(1 - pose.alert * 0.06, 1 + pose.alert * 0.16, 1 - pose.alert * 0.06)
        bones.head.rotation.set(0, pose.headYaw * 0.8, - nibble * 0.45 + chew * 0.05 + pose.alert * 0.02, 'ZYX')
        bones.head.position.copy(bones.head.rest)
        bones.head.position.x += nibble * 0.02 + pose.run * 0.01

        // Ears: turn towards sounds one by one, lie back when it runs
        const twitch = Math.pow(Math.max(0, Math.sin(time * 1.3)), 24)
        const twitchB = Math.pow(Math.max(0, Math.sin(time * 1.1 + 2)), 24)
        const back = pose.run * 1.1 + pose.move * 0.2 + nibble * 0.25
        const bounce = Math.sin(walker.hopPhase * Math.PI * 2) * 0.22 * pose.move
        bones.earL.rotation.set(- 0.1 * (1 - pose.alert) - twitch * 0.35, 0, back + bounce + twitch * 0.25)
        bones.earR.rotation.set(0.1 * (1 - pose.alert) + twitchB * 0.35, 0, back + bounce + twitchB * 0.25)
    }

    poseSquirrel(walker, bones, pose, time)
    {
        const nibble = pose.nibble
        // Nibbles at the acorn in quick bursts
        const burst = Math.sin(time * 1.4) > - 0.3 ? 1 : 0
        const chew = Math.sin(time * 24) * nibble * burst

        bones.body.rotation.z = pose.alert * 0.1 - pose.run * 0.45 - pose.move * 0.08
        bones.body.scale.y = 1 + pose.alert * 0.12
        bones.head.rotation.set(0, pose.headYaw, - nibble * 0.22 + chew * 0.07 + pose.run * 0.35, 'ZYX')

        // The bushy tail flicks, and streams behind when it runs
        const flick = Math.pow(Math.max(0, Math.sin(time * 1.7)), 12) * Math.sin(time * 22) * 0.25
        const wave = Math.sin(time * 2.2)
        bones.tail1.rotation.set(0, TAIL_TURN, 0)
        bones.tail1.rotateX(pose.run * 0.75 + pose.move * 0.1 + wave * 0.04)
        bones.tail2.rotation.set(wave * 0.06 + flick + pose.run * 0.15, 0, Math.sin(time * 1.6) * 0.07)
        bones.tail3.rotation.set(Math.sin(time * 2.2 - 0.8) * 0.12 + flick, 0, Math.sin(time * 1.6 - 0.6) * 0.1)
    }

    update()
    {
        const delta = Math.min(this.game.ticker.delta, 1 / 20)
        this.time += delta

        this.bikePosition.copy(this.game.physicalVehicle.position)

        this.updatePigeons(delta)
        this.updateWalkers(delta)
    }
}
