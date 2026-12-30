import * as THREE from 'three/webgpu'
import { blink, outline, prepare, smooth } from './Rig.js'

const lerp = (a, b, t) => a + (b - a) * t

const X = new THREE.Vector3(1, 0, 0)
const Z = new THREE.Vector3(0, 0, 1)

// Walk: short quick steps. How long a foot stays on the ground, and how far the body goes meanwhile
const STANCE = 0.55
const STEP = 0.42
const ANKLE = 0.133                                              // above the sole
export const STRIDE = STEP / STANCE                             // distance of a whole cycle (two steps)

/**
 * One person of static/people/people.glb (scripts/characters/build.js): skinned meshes sharing 19 bones.
 * Faces +x, the right side is +z, stands on y = 0. The feet and the hands are placed, the knees and elbows follow.
 */
export class Person
{
    constructor(model)
    {
        this.root = outline(prepare(model))
        this.bones = model.bones
        this.valid = [ 'hips', 'chest', 'head', 'handL', 'handR', 'footL', 'footR' ].every((name) => this.bones[name])
        if(!this.valid)
        {
            console.warn(`Person: bones missing in ${model.name}`)
            return
        }

        const length = (name) => this.bones[name].rest.length()
        this.lengths = { arm: length('foreR'), fore: length('handR'), thigh: length('shinR'), shin: length('footR') }
        this.ankle = ANKLE
        this.footZ = this.bones.footR.origin.z
        this.hang = Math.atan2(this.bones.foreR.rest.z, - this.bones.foreR.rest.y)      // the arms are made hanging a little outwards

        this.v = Array.from({ length: 8 }, () => new THREE.Vector3())
        this.q = Array.from({ length: 5 }, () => new THREE.Quaternion())
        this.m = new THREE.Matrix4()
        this.tilt = { L: new THREE.Quaternion().setFromAxisAngle(X, - this.hang), R: new THREE.Quaternion().setFromAxisAngle(X, this.hang) }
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
    // tilt: how the limb is made, when it does not hang straight down
    reach(upper, lower, l1, l2, target, hint, bend, tilt = null)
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
        if(tilt)
        {
            // tilt brings the made direction of the limb to straight down
            upper.quaternion.multiply(tilt)
            lower.quaternion.premultiply(this.q[1].copy(tilt).invert()).multiply(tilt)
        }
    }

    // Give a hand or a foot a rotation in the space of the person
    orient(bone, quaternion)
    {
        this.locate(bone.parent, this.v[0], this.q[0])
        bone.quaternion.copy(this.q[0].invert()).multiply(quaternion)
    }

    leg(side, target, hint)
    {
        this.reach(this.bones[`thigh${side}`], this.bones[`shin${side}`], this.lengths.thigh, this.lengths.shin, target, hint, - 1)
    }

    arm(side, target, hint)
    {
        this.reach(this.bones[`arm${side}`], this.bones[`fore${side}`], this.lengths.arm, this.lengths.fore, target, hint, 1, this.tilt[side])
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
        const side = Math.sin(phase * Math.PI * 2)
        const breath = Math.sin(time * 1.9)
        const shift = Math.sin(time * 0.9) * still

        // Body: bounces on every step and sways over the standing leg
        hips.position.copy(hips.rest)
        hips.position.y -= move * (0.026 + 0.016 * Math.cos(phase * Math.PI * 4)) + still * 0.004
        hips.position.z += move * side * 0.012 + shift * 0.012
        hips.rotation.set(shift * 0.02 - move * side * 0.035, move * cycle * 0.10, - move * 0.04)
        chest.rotation.set(- shift * 0.03 + move * side * 0.02, - move * cycle * 0.18 + headYaw * 0.12, breath * 0.012 * still + stretch * 0.10)
        chest.scale.set(1 + breath * 0.012, 1 + breath * 0.006, 1 + breath * 0.008)
        head.rotation.set(shift * 0.05 - move * side * 0.045 + wave * Math.sin(time * 4.5) * 0.07, headYaw * 0.88 + move * cycle * 0.08, headPitch + move * 0.03 + stretch * 0.14, 'YXZ')
        blink(this.bones, time, stretch)

        // Legs
        for(const [ name, offset, sign ] of [ [ 'R', 0, 1 ], [ 'L', 0.5, - 1 ] ])
        {
            const u = (phase + offset) % 1
            let x, lift = 0, pitch
            if(u < STANCE)
            {
                const v = u / STANCE
                x = STEP * (0.5 - v)
                pitch = 0.26 * (1 - smooth(0, 0.18, v)) - 0.5 * smooth(0.62, 1, v)
            }
            else
            {
                const v = (u - STANCE) / (1 - STANCE)
                x = STEP * (smooth(0, 1, v) - 0.5)
                lift = Math.sin(v * Math.PI) * 0.07
                pitch = lerp(- 0.5, 0.26, smooth(0, 0.8, v))
            }
            pitch *= move
            const target = this.v[7].set(x * move, this.ankle + lift * move + (pitch < 0 ? 0.13 : 0.05) * Math.sin(Math.abs(pitch)), sign * lerp(this.footZ, this.footZ - 0.012, move))
            // Toes stay where they are when the heel comes up
            target.x += pitch < 0 ? 0.13 * (1 - Math.cos(pitch)) : 0
            this.leg(name, target, this.v[6].set(- 1, 0, 0))
            this.orient(this.bones[`foot${name}`], this.q[2].setFromAxisAngle(Z, pitch))
        }

        // Arms: swing against the legs; up and out to stretch; the right one up to wave
        const swing = cycle * move
        for(const [ arm, fore, hand, sign, up, way ] of [ [ armR, foreR, handR, 1, Math.max(wave, stretch), - swing ], [ armL, foreL, handL, - 1, stretch, swing ] ])
        {
            const free = 1 - up
            const greeting = sign > 0 ? wave * (1 - stretch) : 0
            const beat = Math.sin(time * 11)
            arm.rotation.set(- sign * (breath * 0.015 * still - move * 0.05 + greeting * (2.2 + beat * 0.14) + stretch * 2.0), 0, (way * 0.62 + 0.03) * free)
            fore.rotation.set(- sign * (greeting * (0.25 + beat * 0.3) + stretch * 0.1), 0, (0.12 + move * (0.22 + way * 0.16)) * free)
            hand.rotation.set(0, sign * greeting * 1.2, 0.1 * free)
        }
    }

    /**
     * Sitting on a bench, the feet in the air: x, seat = place of the hips.
     * hands: [ forward, up, apart ] on the lap, feet: [ swingR, swingL ], doze: 0..1 eyes shut
     */
    sit({ time, x, seat, hands, feet, headYaw = 0, headPitch = 0, headRoll = 0, lean = 0, sway = 0, wave = 0, breath = 0, doze = 0, gesture = 0 })
    {
        if(!this.valid)
            return
        const { hips, chest, head } = this.bones
        hips.position.set(x, seat, 0)
        hips.rotation.set(0, 0, 0)
        chest.rotation.set(sway, headYaw * 0.14, lean + breath * 0.012)
        chest.scale.set(1 + breath * 0.012, 1 + breath * 0.006, 1 + breath * 0.008)
        head.rotation.set(headRoll, headYaw * 0.86, headPitch, 'YXZ')
        blink(this.bones, time, doze)

        for(const [ name, sign, swing ] of [ [ 'R', 1, feet[0] ], [ 'L', - 1, feet[1] ] ])
        {
            this.leg(name, this.v[7].set(x + 0.24 + swing * 0.11, seat - 0.185 + swing * 0.06, sign * this.footZ), this.v[6].set(- 1, - 1, 0))
            this.orient(this.bones[`foot${name}`], this.q[2].setFromAxisAngle(Z, - 0.08 + swing * 0.5))

            // Hands resting on the lap; the one talking moves hers
            const talk = sign > 0 ? gesture : 0
            this.arm(name, this.v[7].set(x + hands[0] + talk * 0.03, seat + hands[1] + talk * (0.13 + Math.sin(time * 6) * 0.05), sign * (hands[2] + talk * (0.09 + Math.cos(time * 6) * 0.04))), this.v[6].set(0.4, 1, - sign * 0.9))
            this.bones[`hand${name}`].rotation.set(0, 0, 0)

            if(sign > 0 && wave > 0.001)
            {
                const beat = Math.sin(time * 11), [ , , a, b, c ] = this.q
                const { armR, foreR, handR } = this.bones
                armR.quaternion.slerp(a.setFromAxisAngle(X, - 2.2 - beat * 0.14), wave)
                foreR.quaternion.slerp(b.setFromAxisAngle(X, - 0.25 - beat * 0.3), wave)
                handR.quaternion.slerp(c.setFromAxisAngle(this.v[5].set(0, 1, 0), 1.2), wave)
            }
        }
    }
}
