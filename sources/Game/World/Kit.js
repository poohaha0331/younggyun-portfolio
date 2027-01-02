import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'

/**
 * Many small coloured shapes put together into one mesh (one draw call).
 *   kit.add(geometry, '#b07a4a', x, y, z, { rx, ry, rz, scale, within: matrix })
 */
export class Kit
{
    constructor()
    {
        this.parts = []
        this.dummy = new THREE.Object3D()
    }

    add(geometry, hex, x = 0, y = 0, z = 0, { rx = 0, ry = 0, rz = 0, scale = 1, within = null } = {})
    {
        const part = geometry.index ? geometry.toNonIndexed() : geometry.clone()
        for(const name of Object.keys(part.attributes))
            if(name !== 'position' && name !== 'normal')
                part.deleteAttribute(name)
        part.clearGroups()

        this.dummy.position.set(x, y, z)
        this.dummy.rotation.set(rx, ry, rz)
        this.dummy.scale.setScalar(scale)
        this.dummy.updateMatrix()
        part.applyMatrix4(this.dummy.matrix)
        if(within)
            part.applyMatrix4(within)

        const color = new THREE.Color(hex), colors = new Float32Array(part.attributes.position.count * 3)
        for(let i = 0; i < colors.length; i += 3)
            color.toArray(colors, i)
        part.setAttribute('tone', new THREE.BufferAttribute(colors, 3))
        this.parts.push(part)
    }

    build({ bright = false, castShadow = true } = {})
    {
        const mesh = new THREE.Mesh(mergeGeometries(this.parts), new MeshDefaultMaterial({ colorNode: attribute('tone', 'vec3'), hasWater: false, hasCoreShadows: ! bright }))
        mesh.castShadow = castShadow
        mesh.receiveShadow = true
        this.parts = []
        return mesh
    }

    // Matrix of a group standing at x, z turned by yaw
    static at(x, z, yaw = 0, scale = 1, y = 0)
    {
        return new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw), new THREE.Vector3(scale, scale, scale))
    }
}
