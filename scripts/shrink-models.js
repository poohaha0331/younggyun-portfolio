// Takes unused meshes / textures out of model files and compresses them (Draco), without touching the node tree:
// the empty nodes are colliders and markers of the game.   node scripts/shrink-models.js static/scenery/scenery.glb ...
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { dedup, draco, prune, weld } from '@gltf-transform/functions'
import draco3d from 'draco3dgltf'
import fs from 'node:fs'

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'draco3d.decoder': await draco3d.createDecoderModule(), 'draco3d.encoder': await draco3d.createEncoderModule() })
const names = (document) => { const list = []; document.getRoot().listScenes()[0].traverse((node) => list.push([ node.getName(), JSON.stringify(node.getExtras()), !! node.getMesh(), node.getTranslation().map((v) => v.toFixed(3)) ].join())); return list.sort().join('\n') }
for(const file of process.argv.slice(2))
{
    const document = await io.read(file), before = names(document), size = fs.statSync(file).size
    await document.transform(dedup(), weld(), prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }), draco())
    if(names(document) !== before) throw new Error(`${file}: the node tree changed`)
    await io.write(file, document)
    console.log(file, size, '->', fs.statSync(file).size)
}
