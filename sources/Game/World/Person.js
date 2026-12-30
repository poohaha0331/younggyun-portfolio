import * as THREE from 'three/webgpu'

const smooth = (from, to, value) =>
{
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return t * t * (3 - 2 * t)
}
const lerp = (a, b, t) => a + (b - a) * t

const X = new THREE.Vector3(1, 0, 0)
const Z = new THREE.Vector3(0, 0, 1)

// Walk: how long a foot stays on the ground, and how far the body goes meanwhile
const STANCE = 0.58
const STEP = 0.66
export const STRIDE = STEP / STANCE                             // distance of a whole cycle (two steps)

/**
 * One person of static/people/people.glb (made by scripts/people/build.js): a skinned mesh with 15 bones.
 * Faces +x, the right side is +z, stands on y = 0. The feet and the hands are placed, the knees and elbows follow.
 */
export class Person
{
    constructor(model)
    {
        this.root = model
        this.bones = {}
        model.traverse((child) =>
        {
            if(child.isBone)
            {
                this.bones[child.name.replace(/_\d+$/, '')] = child          // the loader numbers repeated names
                child.rest = child.position.clone()
            }
            if(child.isSkinnedMesh)
            {
                // Fixed roomy bounds: no need to skin every point on the CPU for culling
                child.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 2)
                child.geometry.boundingSphere = child.boundingSphere
            }
        })
        this.valid = [ 'hips', 'chest', 'head', 'handL', 'handR', 'footL', 'footR' ].every((name) => this.bones[name])
        if(!this.valid)
            console.warn(`Person: bones missing in ${model.name}`)

        const length = (name) => this.bones[name].position.length()
        if(this.valid)
            this.lengths = { arm: length('foreR'), fore: length('handR'), thigh: length('shinR'), shin: length('footR') }

        this.v = Array.from({ length: 8 }, () => new THREE.Vector3())
        this.q = Array.from({ length: 5 }, () => new THREE.Quaternion())
        this.m = new THREE.Matrix4()
    }

    // Position and rotation of a bone in the space of the person
    locate(bone, position, quaternion)
    {
        position.set(0, 0, 0)
        quaternion.identity()
        for(let node = bone; node && node !== this.root; node = node.parent)
        {
            position.applyQuaternion(node.quaternion).add(node.position)
            quaternion.premultiply(node.quaternion)
        }
    }

    // Two bones reaching for a point. bend: +1 = the lower one folds towards `hint` (elbow), -1 = away from the front (knee)
    reach(upper, lower, l1, l2, target, hint, bend)
    {
        const [ p, t, f, u, x, y, z ] = this.v
        const [ parent, own ] = this.q
        this.locate(upper.parent, p, parent)
        t.copy(upper.position).applyQuaternion(parent).add(p)
        t.subVectors(target, t)
        const distance = Math.min(Math.max(t.length(), Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.9995)
        t.normalize()
        f.copy(hint).addScaledVector(t, - hint.dot(t)).normalize()

        const inner = Math.acos(THREE.MathUtils.clamp((l1 * l1 + distance * distance - l2 * l2) / (2 * l1 * distance), - 1, 1))
        const knee = Math.PI - Math.acos(THREE.MathUtils.clamp((l1 * l1 + l2 * l2 - distance * distance) / (2 * l1 * l2), - 1, 1))
        u.copy(t).multiplyScalar(Math.cos(inner)).addScaledVector(f, - Math.sin(inner))
        x.copy(f).multiplyScalar(Math.cos(inner)).addScaledVector(t, Math.sin(inner)).multiplyScalar(bend)
        y.copy(u).negate()
        z.crossVectors(x, y)
        own.setFromRotationMatrix(this.m.makeBasis(x, y, z))
        upper.quaternion.copy(parent.invert()).multiply(own)
        lower.quaternion.setFromAxisAngle(Z, knee * bend)
    }

    // Give a hand or a foot a rotation in the space of the person
    orient(bone, quaternion)
    {
        this.locate(bone.parent, this.v[0], this.q[0])
        bone.quaternion.copy(this.q[0].invert()).multiply(quaternion)
    }

    /**
     * Standing and walking.
     * phase: 0..1 = one cycle (two steps), move: 0 = standing .. 1 = walking, wave / stretch: 0..1, time in seconds
     */
    stand({ phase, move, time, wave = 0, stretch = 0, headYaw = 0, headPitch = 0 })
    {
        if(!this.valid)
            return
        const { hips, chest, head, armL, foreL, handL, armR, foreR, handR } = this.bones
        const still = 1 - move
        const cycle = Math.cos(phase * Math.PI * 2)
        const breath = Math.sin(time * 1.9)
        const shift = Math.sin(time * 0.5) * still

        // Body: lowest when both feet are on the ground, a little over the standing leg, hips and shoulders turning opposite ways
        hips.position.copy(hips.rest)
        hips.position.y -= move * (0.026 + 0.016 * Math.cos(phase * Math.PI * 4)) + still * (0.006 + Math.abs(shift) * 0.004)
        hips.position.z += move * Math.sin(phase * Math.PI * 2) * 0.016 + shift * 0.022
        hips.rotation.set(shift * 0.025 - move * Math.sin(phase * Math.PI * 2) * 0.025, move * cycle * 0.09, - move * 0.03)
        chest.rotation.set(- shift * 0.03 + move * Math.sin(phase * Math.PI * 2) * 0.02, - move * cycle * 0.17 + headYaw * 0.12, breath * 0.01 * still + stretch * 0.13)
        chest.scale.set(1 + breath * 0.008, 1 + breath * 0.004, 1 + breath * 0.004)
        head.rotation.set(shift * 0.01 + wave * Math.sin(time * 4) * 0.05, headYaw * 0.88 + move * cycle * 0.08, headPitch + move * 0.03 + stretch * 0.22, 'YXZ')

        // Legs
        for(const [ side, offset, sign ] of [ [ 'R', 0, 1 ], [ 'L', 0.5, - 1 ] ])
        {
            const u = (phase + offset) % 1
            let x, lift = 0, pitch
            if(u < STANCE)
            {
                const v = u / STANCE
                x = STEP * (0.5 - v)
                pitch = 0.3 * (1 - smooth(0, 0.18, v)) - 0.62 * smooth(0.62, 1, v)
            }
            else
            {
                const v = (u - STANCE) / (1 - STANCE)
                x = STEP * (smooth(0, 1, v) - 0.5)
                lift = Math.sin(v * Math.PI) * 0.085
                pitch = lerp(- 0.62, 0.3, smooth(0, 0.8, v))
            }
            pitch *= move
            const foot = this.bones[`foot${side}`]
            const target = this.v[7].set(x * move, 0.1 + lift * move + (pitch < 0 ? 0.16 : 0.03) * Math.sin(Math.abs(pitch)), sign * lerp(0.09, 0.078, move))
            // Toes stay where they are when the heel comes up
            target.x += pitch < 0 ? 0.16 * (1 - Math.cos(pitch)) : 0
            this.reach(this.bones[`thigh${side}`], this.bones[`shin${side}`], this.lengths.thigh, this.lengths.shin, target, this.v[6].set(- 1, 0, 0), - 1)
            this.orient(foot, this.q[2].setFromAxisAngle(Z, pitch))
        }

        // Arms: swing against the legs; up and out to stretch; the right one up to wave
        const swing = cycle * move
        for(const [ arm, fore, hand, sign, up, way ] of [ [ armR, foreR, handR, 1, Math.max(wave, stretch), - swing ], [ armL, foreL, handL, - 1, stretch, swing ] ])
        {
            const free = 1 - up
            const greeting = sign > 0 ? wave * (1 - stretch) : 0
            arm.rotation.set(- sign * (0.045 + breath * 0.008 * still + greeting * 2.3 + stretch * 2.75), 0, (way * 0.42 + 0.02) * free)
            fore.rotation.set(- sign * (greeting * (0.42 + Math.sin(time * 9) * 0.38) - stretch * 0.35 * (stretch > greeting ? 1 : 0)), 0, (0.16 + move * (0.12 + way * 0.16)) * free)
            hand.rotation.set(0, sign * greeting * 1.35, 0.1 * free)
        }
    }

    /**
     * Sitting on a bench: x, seat = place of the hips, floor = height of the ground.
     * hands: [ forward, up, apart ] on the lap, feet: [ forwardR, forwardL, liftR, liftL ]
     */
    sit({ time, x, seat, floor, hands, feet, headYaw = 0, headPitch = 0, headRoll = 0, lean = 0, sway = 0, wave = 0, breath = 0 })
    {
        if(!this.valid)
            return
        const { hips, chest, head } = this.bones
        hips.position.set(x, seat, 0)
        hips.rotation.set(0, 0, 0.05)
        chest.rotation.set(sway, headYaw * 0.14, - 0.05 + lean + breath * 0.012)
        chest.scale.set(1 + breath * 0.01, 1 + breath * 0.005, 1 + breath * 0.004)
        head.rotation.set(headRoll, headYaw * 0.86, headPitch, 'YXZ')

        for(const [ side, sign, forward, lift ] of [ [ 'R', 1, feet[0], feet[2] ], [ 'L', - 1, feet[1], feet[3] ] ])
        {
            const target = this.v[7].set(x + 0.47 + forward, floor + 0.1 + lift, sign * 0.1)
            this.reach(this.bones[`thigh${side}`], this.bones[`shin${side}`], this.lengths.thigh, this.lengths.shin, target, this.v[6].set(- 1, - 0.6, 0), - 1)
            this.orient(this.bones[`foot${side}`], this.q[2].setFromAxisAngle(Z, forward * 1.2))

            // Hands resting on the lap, palms down
            const arm = this.bones[`arm${side}`], fore = this.bones[`fore${side}`], hand = this.bones[`hand${side}`]
            this.reach(arm, fore, this.lengths.arm, this.lengths.fore, this.v[7].set(x + hands[0], seat + hands[1], sign * hands[2]), this.v[6].set(1, 0.4, - sign * 0.3), 1)
            const y = this.v[5].set(- 0.86, 0.42, sign * 0.36).normalize()
            const z = this.v[6].set(0, sign, 0)
            z.addScaledVector(y, - z.dot(y)).normalize()
            this.orient(hand, this.q[2].setFromRotationMatrix(this.m.makeBasis(this.v[4].crossVectors(y, z), y, z)))

            if(sign > 0 && wave > 0.001)
            {
                const [ , , , a, b ] = this.q
                arm.quaternion.slerp(a.setFromAxisAngle(X, - 2.3), wave)
                fore.quaternion.slerp(b.setFromAxisAngle(X, - 0.42 - Math.sin(time * 9) * 0.38), wave)
                hand.quaternion.slerp(a.setFromAxisAngle(this.v[5].set(0, 1, 0), 1.35), wave)
            }
        }
    }
}
