import * as THREE from 'three/webgpu'
import { Person } from './Person.js'
import { blink } from './Rig.js'

const follow = (value, target, rate, delta) => value + (target - value) * Math.min(1, rate * delta)
const X = new THREE.Vector3(1, 0, 0)
const Z = new THREE.Vector3(0, 0, 1)

// The cyclist, in the space of the bike: size of the character, place of its hips
const SIZE = 1.38
const SADDLE = { x: - 0.5, y: 1.385 }

/**
 * The cartoon cyclist (static/people/people.glb, 'rider') on the bicycle:
 * - the feet follow the pedals, the hands the handlebar
 * - looks into the turns, bends down when it speeds up
 * - stopped: leans the bike, puts the left foot on the ground, looks around and stretches now and then
 *
 * Space of the bike: +x forward, +y up, the rider's left is -z
 */
export class BikeRider
{
    constructor(ride, body, model)
    {
        this.ride = ride
        this.body = body                                        // leans and pitches; its parent does not
        this.lean = 0                                           // added to the lean of the bike
        this.leanAngle = 0.15
        this.stand = 0
        this.effort = 0
        this.look = 0
        this.stretch = 0
        this.stopped = 0
        this.time = 0

        const get = (name) => ride.getObjectByName(name)
        this.pedals = { L: get('Bike_Pedal_L'), R: get('Bike_Pedal_R') }
        this.grips = { L: get('Bike_HandGrasp_L'), R: get('Bike_HandGrasp_R') }
        this.valid = Boolean(model && this.pedals.L && this.pedals.R && this.grips.L && this.grips.R)
        if(!this.valid)
            return

        // The cyclist that came with the bicycle
        const old = get('C_Rider_Body')
        if(old)
        {
            old.removeFromParent()
            old.geometry.dispose()
        }

        this.person = new Person(model)
        model.position.set(0, 0, 0)
        model.scale.setScalar(SIZE)
        body.add(model)
        this.model = model
        this.p = Array.from({ length: 4 }, () => new THREE.Vector3())
        this.q = new THREE.Quaternion()
        this.q2 = new THREE.Quaternion()
        this.m = new THREE.Matrix4()
        this.hint = new THREE.Vector3()
    }

    // Point of an object in the space of the rider
    place(object, target)
    {
        return target.setFromMatrixPosition(object.matrixWorld).applyMatrix4(this.m)
    }

    update({ delta, speed, steering, pushing, grounded })
    {
        if(!this.valid)
            return

        this.time += delta
        const resting = Math.abs(speed) < 0.35 && !pushing && grounded
        this.stopped = resting ? this.stopped + delta : 0
        const moving = Math.min(1, Math.abs(speed) / 4)

        this.stand = follow(this.stand, this.stopped > 0.35 ? 1 : 0, resting ? 5 : 11, delta)
        const stand = this.stand * this.stand * (3 - 2 * this.stand)
        this.lean = - stand * this.leanAngle
        this.effort = follow(this.effort, pushing ? 1 : 0, 5, delta)

        // Looks into the turn; at rest, somewhere for a moment, then elsewhere
        const idle = this.stopped - 1.2
        const glance = idle > 0 ? [ 0.75, 0.75, - 0.1, - 0.85, - 0.85, 0.2, 0 ][Math.floor(idle / 1.1) % 7] : 0
        this.look = follow(this.look, idle > 0 ? glance : THREE.MathUtils.clamp(steering * 1.1, - 0.55, 0.55) * moving, 5, delta)

        // Every now and then, straightens the back
        const cycle = Math.max(0, idle - 5) % 11
        this.stretch = follow(this.stretch, idle > 5 && cycle < 1.8 ? 1 : 0, 4, delta)

        this.body.updateWorldMatrix(true, true)
        this.m.copy(this.model.matrixWorld).invert()

        const { person, p } = this
        const { hips, chest, head } = person.bones
        const breath = Math.sin(this.time * 2) * 0.014 * stand
        const left = this.place(this.pedals.L, p[0]), right = this.place(this.pedals.R, p[1])
        const push = THREE.MathUtils.clamp((left.y - right.y) * 1.6, - 1, 1)     // -1 = left leg down .. 1 = right leg down

        // Body
        const bend = 0.27 + this.effort * 0.08 * (1 - stand) - this.stretch * 0.12 - stand * 0.05
        hips.position.set(SADDLE.x / SIZE + stand * 0.05, SADDLE.y / SIZE - stand * 0.045, stand * - 0.02)
        hips.rotation.set(push * 0.05 * (1 - stand), 0, - bend * 0.3)
        chest.rotation.set(- this.lean * 0.55, this.look * 0.12, - bend * 0.7 + breath)
        head.rotation.set(- this.lean * 0.4 - push * 0.05 * (1 - stand), this.look * 0.95, bend + this.stretch * 0.16 - this.effort * 0.04 * (1 - stand), 'YXZ')
        blink(person.bones, this.time)

        // Hands on the bar
        for(const [ side, sign ] of [ [ 'L', - 1 ], [ 'R', 1 ] ])
        {
            const grip = this.place(this.grips[side], p[2])
            grip.x -= 0.035
            grip.y += 0.045
            person.arm(side, p[3].copy(grip), this.hint.set(0.1, 1, - sign * 0.7))
            person.orient(person.bones[`hand${side}`], this.q.setFromAxisAngle(Z, 0.9))
        }

        // Feet on the pedals, the left one on the ground when stopped
        for(const [ side, sign, pedal ] of [ [ 'L', - 1, left ], [ 'R', 1, right ] ])
        {
            const foot = p[3].copy(pedal)
            foot.x -= 0.045
            foot.y += person.ankle + 0.012
            foot.z = sign * Math.max(0.12, Math.abs(pedal.z))
            let pitch = - 0.12 + THREE.MathUtils.clamp((pedal.x - (left.x + right.x) / 2) * 0.9, - 0.25, 0.25)

            if(sign < 0 && stand > 0.002)
            {
                // The bike leans, the ground does not
                const down = p[2].set(- 0.1, person.ankle * SIZE * this.body.scale.y, - 0.34)
                down.applyAxisAngle(Z, this.body.rotation.z)
                down.x += this.body.position.x
                down.y += this.body.position.y
                this.body.parent.localToWorld(down).applyMatrix4(this.m)
                foot.lerp(down, stand)
                pitch *= 1 - stand
            }
            person.leg(side, foot, this.hint.set(- 1, - 0.3, - sign * 0.12))
            this.q.setFromAxisAngle(Z, pitch)
            if(sign < 0 && stand > 0.002)
                this.q.premultiply(this.q2.setFromAxisAngle(X, - this.lean * stand))
            person.orient(person.bones[`foot${side}`], this.q)
        }
    }
}
