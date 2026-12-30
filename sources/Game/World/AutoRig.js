import * as THREE from 'three/webgpu'

/**
 * Gives bones to a model that comes in one piece, so that its head, legs, tail... can move.
 * The look stays the same: only skin weights are added, computed once per model from where each point is.
 *
 * bones:   [ name, parent name or null, [ x, y, z ] ]  pivots in model space
 * weights: (x, y, z, part) => { boneName: weight }     part = { min, max } of the connected piece the point belongs to
 * warp:    optional (point) => changes the point before anything else (e.g. to straighten a crooked back)
 * bake:    optional matrix applied to the model first (e.g. to turn it towards +x)
 */
export const smooth = (from, to, value) =>
{
    const t = Math.min(1, Math.max(0, (value - from) / (to - from)))
    return t * t * (3 - 2 * t)
}

// Connected pieces (eyes, ears, shoes... are often separate): tells the parts of the body apart
const getParts = (geometry) =>
{
    const position = geometry.attributes.position
    const count = position.count
    const parents = new Int32Array(count)
    for(let i = 0; i < count; i++) parents[i] = i
    const find = (i) =>
    {
        while(parents[i] !== i)
        {
            parents[i] = parents[parents[i]]
            i = parents[i]
        }
        return i
    }

    const same = new Map()
    for(let i = 0; i < count; i++)
    {
        const key = `${Math.round(position.getX(i) * 2000)},${Math.round(position.getY(i) * 2000)},${Math.round(position.getZ(i) * 2000)}`
        if(same.has(key))
            parents[find(i)] = find(same.get(key))
        else
            same.set(key, i)
    }
    const index = geometry.index
    const total = index ? index.count : count
    const at = (i) => index ? index.getX(i) : i
    for(let i = 0; i < total; i += 3)
    {
        const a = find(at(i))
        parents[find(at(i + 1))] = a
        parents[find(at(i + 2))] = find(a)
    }

    const boxes = new Map()
    const point = new THREE.Vector3()
    const result = new Array(count)
    for(let i = 0; i < count; i++)
    {
        const root = find(i)
        if(!boxes.has(root))
            boxes.set(root, new THREE.Box3())
        const box = boxes.get(root)
        box.expandByPoint(point.fromBufferAttribute(position, i))
        result[i] = box
    }
    return result
}

/**
 * Moves pieces of a merged mesh onto other nodes (e.g. the head that an optimizer merged with the body, back onto its neck joint).
 * choose: (part) => node, or null to leave the piece where it is
 */
export const splitParts = (mesh, choose) =>
{
    const parts = getParts(mesh.geometry)
    const groups = new Map()
    const index = mesh.geometry.index
    for(let i = 0; i < index.count; i += 3)
    {
        const node = choose(parts[index.getX(i)]) ?? null
        if(!groups.has(node))
            groups.set(node, [])
        groups.get(node).push(index.getX(i), index.getX(i + 1), index.getX(i + 2))
    }

    for(const [ node, list ] of groups)
    {
        const geometry = new THREE.BufferGeometry()
        for(const [ name, attribute ] of Object.entries(mesh.geometry.attributes))
            geometry.setAttribute(name, attribute)
        geometry.setIndex(list)
        if(!node)
        {
            mesh.geometry = geometry
            continue
        }
        const piece = new THREE.Mesh(geometry, mesh.material)
        piece.castShadow = mesh.castShadow
        piece.receiveShadow = mesh.receiveShadow
        mesh.add(piece)
        node.attach(piece)
    }
}

export class AutoRig
{
    constructor(source, { bones, weights, bake = null, warp = null })
    {
        this.bones = bones
        this.pieces = []

        source.updateMatrixWorld(true)
        const toParent = new THREE.Matrix4()
        if(source.parent)
            toParent.copy(source.parent.matrixWorld).invert()

        source.traverse((mesh) =>
        {
            if(!mesh.isMesh)
                return
            const matrix = toParent.clone().multiply(mesh.matrixWorld)
            if(bake)
                matrix.premultiply(bake)

            const geometry = mesh.geometry.clone().applyMatrix4(matrix)
            if(warp)
            {
                const position = geometry.attributes.position
                const point = new THREE.Vector3()
                for(let i = 0; i < position.count; i++)
                {
                    warp(point.fromBufferAttribute(position, i))
                    position.setXYZ(i, point.x, point.y, point.z)
                }
            }
            this.setWeights(geometry, weights)
            geometry.computeBoundingSphere()
            this.pieces.push({ geometry, material: mesh.material, castShadow: mesh.castShadow, receiveShadow: mesh.receiveShadow, name: mesh.name })
        })
    }

    setWeights(geometry, weights)
    {
        const position = geometry.attributes.position
        const parts = getParts(geometry)
        const indices = new Uint16Array(position.count * 4)
        const values = new Float32Array(position.count * 4)

        for(let i = 0; i < position.count; i++)
        {
            const entries = Object.entries(weights(position.getX(i), position.getY(i), position.getZ(i), parts[i]))
                .filter(([ , weight ]) => weight > 0.001)
                .sort((a, b) => b[1] - a[1])
                .slice(0, 4)
            const sum = entries.reduce((total, [ , weight ]) => total + weight, 0)
            entries.forEach(([ name, weight ], k) =>
            {
                indices[i * 4 + k] = this.bones.findIndex((bone) => bone[0] === name)
                values[i * 4 + k] = weight / sum
            })
        }

        geometry.setAttribute('skinIndex', new THREE.BufferAttribute(indices, 4))
        geometry.setAttribute('skinWeight', new THREE.BufferAttribute(values, 4))
    }

    // One more character of this model (the geometry is shared)
    create()
    {
        const root = new THREE.Group()
        const bones = {}
        const list = []
        for(const [ name, parent, pivot ] of this.bones)
        {
            const bone = new THREE.Bone()
            bone.name = name
            bone.origin = new THREE.Vector3(...pivot)
            bone.position.copy(bone.origin)
            if(parent)
                bone.position.sub(bones[parent].origin)
            bone.rest = bone.position.clone()
            ;(parent ? bones[parent] : root).add(bone)
            bones[name] = bone
            list.push(bone)
        }
        root.updateMatrixWorld(true)

        const skeleton = new THREE.Skeleton(list)
        for(const piece of this.pieces)
        {
            const mesh = new THREE.SkinnedMesh(piece.geometry, piece.material)
            mesh.name = piece.name
            mesh.castShadow = piece.castShadow
            mesh.receiveShadow = piece.receiveShadow
            // Roomy fixed bounds: no need to skin every point on the CPU for culling
            mesh.boundingSphere = piece.geometry.boundingSphere.clone()
            mesh.boundingSphere.radius *= 1.5
            root.add(mesh)
            mesh.bind(skeleton, new THREE.Matrix4())
        }

        root.bones = bones
        return root
    }
}
