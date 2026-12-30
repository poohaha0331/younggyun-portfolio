import * as THREE from 'three/webgpu'
import { normalLocal, positionLocal, vec3 } from 'three/tsl'
import { clone } from 'three/addons/utils/SkeletonUtils.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

export const smooth = (from, to, value) =>
{
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return t * t * (3 - 2 * t)
}

/**
 * Gets a character of static/people/people.glb (scripts/characters/build.js) ready to be moved:
 * root.bones[name], each with `rest` (position in its parent) and `origin` (position in the character)
 */
export const prepare = (root) =>
{
    root.bones = {}
    root.traverse((child) =>
    {
        if(child.isBone)
        {
            root.bones[child.name.replace(/_\d+$/, '')] = child                 // the loader numbers repeated names
            child.rest = child.position.clone()
            child.origin = child.rest.clone().add(child.parent.isBone ? child.parent.origin : new THREE.Vector3())
        }
        if(child.isSkinnedMesh)
        {
            // Fixed roomy bounds: no need to skin every point on the CPU for culling
            child.geometry.computeBoundingSphere()
            child.boundingSphere = child.geometry.boundingSphere.clone()
            child.boundingSphere.radius *= 1.5
        }
    })
    return root
}

// Thin dark line around a character, as in the drawings: the same shape, slightly bigger, seen from inside
let ink = null
export const outline = (root) =>
{
    if(! ink)
    {
        ink = new MeshDefaultMaterial({ colorNode: vec3(0.10, 0.055, 0.05), side: THREE.BackSide, hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false })
        ink.name = 'yg cartoon line'
        ink.userData.prevent = true
        ink.positionNode = positionLocal.add(normalLocal.mul(0.0042))
    }
    const meshes = []
    root.traverse((child) => { if(child.isSkinnedMesh && ! /(Eyes|Inside)$/.test(child.name)) meshes.push(child) })
    for(const mesh of meshes)
    {
        const line = new THREE.SkinnedMesh(mesh.geometry, ink)
        line.name = `${mesh.name}Line`
        line.boundingSphere = mesh.boundingSphere
        line.castShadow = false
        mesh.parent.add(line)
        line.bind(mesh.skeleton, mesh.bindMatrix)
    }
    return root
}

// One more of the same (the geometry is shared)
export const another = (source) => outline(prepare(clone(source)))

// Eyes shut for a moment every few seconds. shut: 1 = keeps them closed
export const blink = (bones, time, shut = 0) =>
{
    const wink = (time % 3.7) < 0.12 || (time % 9.1) > 8.98 ? 1 : 0
    const open = 1 - Math.max(wink, shut)
    const seen = open > 0.3 ? open : 0.001
    const lid = open > 0.3 ? 0.001 : 1
    bones.eyeL.scale.set(1, seen, 1)
    bones.eyeR.scale.set(1, seen, 1)
    if(seen < 0.01)
    {
        bones.eyeL.scale.setScalar(seen)
        bones.eyeR.scale.setScalar(seen)
    }
    bones.lidL.scale.setScalar(lid)
    bones.lidR.scale.setScalar(lid)
}
