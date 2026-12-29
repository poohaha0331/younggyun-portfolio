import * as THREE from 'three/webgpu'

const follow = (value, target, rate, delta) => value + (target - value) * Math.min(1, rate * delta)

/**
 * What the cyclist does on top of the pedalling clip:
 * - hands stay on the handlebar when it turns, the head looks into the turn
 * - the body works harder while accelerating
 * - stopped: leans the bike, puts the left foot on the ground, looks around and stretches now and then
 *
 * Space of the bike: +x forward, +y up, the rider's left is -z, ground at y = 0
 */
export class BikeRider
{
    constructor(ride, body)
    {
        this.body = body                                        // leans and pitches; its parent does not
        this.ride = ride
        this.lean = 0                                           // added to the lean of the bike
        this.stand = 0
        this.effort = 0
        this.look = 0
        this.stretch = 0
        this.stopped = 0
        this.time = 0

        const get = (name) => ride.getObjectByName(name)
        this.bones = {}
        for(const name of [ 'Hips', 'Spine', 'Chest', 'Neck', 'Head', 'L_UpperArm', 'L_Forearm', 'L_Hand', 'R_UpperArm', 'R_Forearm', 'R_Hand', 'L_Thigh', 'L_Shin', 'L_Foot' ])
            this.bones[name] = get(name)
        this.valid = Object.values(this.bones).every(Boolean)
        if(!this.valid)
            return

        this.base = new Map(Object.values(this.bones).map((bone) => [ bone, bone.quaternion.clone() ]))

        // Where the hands hold the bar, in the space of the grips
        ride.updateWorldMatrix(true, true)
        this.hands = [ 'L', 'R' ].map((side) =>
        {
            const grip = get(`Bike_HandGrasp_${side}`)
            const hand = this.bones[`${side}_Hand`]
            return grip ? { grip, upper: this.bones[`${side}_UpperArm`], fore: this.bones[`${side}_Forearm`], hand, offset: grip.worldToLocal(hand.getWorldPosition(new THREE.Vector3())) } : null
        }).filter(Boolean)

        // Left foot on the ground, beside the pedals
        const hip = body.worldToLocal(this.bones.L_Thigh.getWorldPosition(new THREE.Vector3()))
        const foot = body.worldToLocal(this.bones.L_Foot.getWorldPosition(new THREE.Vector3()))
        const reach = this.length(this.bones.L_Thigh, this.bones.L_Shin) + this.length(this.bones.L_Shin, this.bones.L_Foot)
        this.leanAngle = 0.17
        this.foot = new THREE.Vector3(hip.x + reach * 0.16, reach * 0.17, hip.z - reach * 0.36)
        this.sideSign = Math.sign(hip.z || foot.z) || - 1

        this.a = new THREE.Vector3(); this.b = new THREE.Vector3(); this.c = new THREE.Vector3(); this.d = new THREE.Vector3(); this.e = new THREE.Vector3(); this.f = new THREE.Vector3()
        this.q = new THREE.Quaternion(); this.q2 = new THREE.Quaternion(); this.q3 = new THREE.Quaternion()
    }

    length(from, to)
    {
        return from.getWorldPosition(new THREE.Vector3()).distanceTo(to.getWorldPosition(new THREE.Vector3()))
    }

    // Before the mixer: it only writes what changed, so the bones must be where it left them
    restore()
    {
        if(this.valid)
            for(const [ bone, quaternion ] of this.base)
                bone.quaternion.copy(quaternion)
    }

    // Rotate a bone around an axis of the bike
    turn(bone, x, y, z, angle)
    {
        this.a.set(x, y, z).applyQuaternion(this.body.getWorldQuaternion(this.q))
        bone.parent.getWorldQuaternion(this.q2).invert()
        bone.quaternion.premultiply(this.q3.setFromAxisAngle(this.a.applyQuaternion(this.q2).normalize(), angle))
        bone.updateMatrixWorld(true)
    }

    // Rotate a bone so that its child ends up in the direction of a point (world)
    aim(bone, child, point)
    {
        bone.getWorldPosition(this.a)
        child.getWorldPosition(this.b).sub(this.a).normalize()
        this.c.copy(point).sub(this.a).normalize()
        this.q.setFromUnitVectors(this.b, this.c)
        bone.parent.getWorldQuaternion(this.q2)
        bone.getWorldQuaternion(this.q3).premultiply(this.q).premultiply(this.q2.invert())
        bone.quaternion.copy(this.q3)
        bone.updateMatrixWorld(true)
    }

    // Two bones reaching for a point; the elbow / knee stays on its side, pushed towards `hint` (direction, world)
    reach(upper, lower, end, point, hint)
    {
        const root = upper.getWorldPosition(this.d)
        const middle = lower.getWorldPosition(this.e)
        const l1 = root.distanceTo(middle)
        const l2 = middle.distanceTo(end.getWorldPosition(this.a))
        const direction = this.f.copy(point).sub(root)
        const distance = Math.min(Math.max(direction.length(), Math.abs(l1 - l2) * 1.01), (l1 + l2) * 0.998)
        direction.normalize()
        const along = (l1 * l1 + distance * distance - l2 * l2) / (2 * distance)
        const aside = Math.sqrt(Math.max(0, l1 * l1 - along * along))
        const pole = this.a.copy(hint ?? middle.sub(root))
        pole.addScaledVector(direction, - pole.dot(direction)).normalize()
        const knee = middle.copy(root).addScaledVector(direction, along).addScaledVector(pole, aside)
        this.aim(upper, lower, knee.clone())
        this.aim(lower, end, point)
    }

    update({ delta, speed, steering, pushing, grounded })
    {
        if(!this.valid)
            return

        for(const [ bone, quaternion ] of this.base)
            quaternion.copy(bone.quaternion)

        this.time += delta
        const resting = Math.abs(speed) < 0.35 && !pushing && grounded
        this.stopped = resting ? this.stopped + delta : 0
        const moving = Math.min(1, Math.abs(speed) / 4)

        this.stand = follow(this.stand, this.stopped > 0.35 ? 1 : 0, resting ? 5 : 11, delta)
        const stand = this.stand * this.stand * (3 - 2 * this.stand)
        this.lean = stand * this.leanAngle * this.sideSign
        this.effort = follow(this.effort, pushing ? 1 : 0, 5, delta)

        // Looks into the turn; at rest, somewhere for a moment, then elsewhere
        const idle = this.stopped - 1.2
        const glance = idle > 0 ? [ 0.75, 0.75, - 0.1, - 0.85, - 0.85, 0.2, 0 ][Math.floor(idle / 1.1) % 7] : 0
        this.look = follow(this.look, idle > 0 ? glance : THREE.MathUtils.clamp(steering * 1.1, - 0.55, 0.55) * moving, 5, delta)

        // Every now and then, straightens the back
        const cycle = Math.max(0, idle - 5) % 11
        this.stretch = follow(this.stretch, idle > 5 && cycle < 1.8 ? 1 : 0, 4, delta)

        this.ride.updateWorldMatrix(true, true)
        const breath = Math.sin(this.time * 2) * 0.014 * stand
        const { Spine, Chest, Neck, Head, L_Thigh, L_Shin, L_Foot } = this.bones

        this.turn(Spine, 0, 0, 1, breath + this.stretch * 0.1 - this.effort * 0.07 * (1 - stand))
        this.turn(Chest, 1, 0, 0, - this.lean * 0.55)
        this.turn(Chest, 0, 1, 0, this.look * 0.15)
        this.turn(Neck, 0, 1, 0, this.look * 0.35)
        this.turn(Head, 0, 1, 0, this.look * 0.5)
        this.turn(Head, 0, 0, 1, this.stretch * 0.28 + this.effort * 0.07 * (1 - stand))
        this.turn(Head, 1, 0, 0, - this.lean * 0.4)

        // Hands on the bar
        for(const { grip, upper, fore, hand, offset } of this.hands)
            this.reach(upper, fore, hand, grip.localToWorld(new THREE.Vector3().copy(offset)))

        // Foot on the ground: the bike leans, the ground does not
        if(stand > 0.002)
        {
            const pedalling = [ L_Thigh, L_Shin, L_Foot ].map((bone) => bone.quaternion.clone())
            const flat = L_Foot.getWorldQuaternion(new THREE.Quaternion())
            const point = this.foot.clone()
            point.z = this.foot.z
            point.applyAxisAngle(new THREE.Vector3(0, 0, 1), this.body.rotation.z).add(this.body.position)
            this.body.parent.localToWorld(point)
            const forward = new THREE.Vector3(1, 0, 0).applyQuaternion(this.body.getWorldQuaternion(new THREE.Quaternion()))

            this.reach(L_Thigh, L_Shin, L_Foot, point, forward)
            L_Foot.quaternion.copy(L_Shin.getWorldQuaternion(this.q).invert().multiply(flat))
            ;[ L_Thigh, L_Shin, L_Foot ].forEach((bone, i) => bone.quaternion.copy(pedalling[i].slerp(bone.quaternion, stand)))
            L_Thigh.updateMatrixWorld(true)
        }
    }
}
