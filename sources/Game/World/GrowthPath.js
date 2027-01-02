import * as THREE from 'three/webgpu'
import { color, float, Fn, hash, instanceIndex, mix, positionLocal, positionWorld, rotateUV, sin, texture, uv, vec2, vec3 } from 'three/tsl'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { SVGLoader } from 'three/addons/loaders/SVGLoader.js'
import { Flurry } from '../Flurry.js'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { Player } from '../Player.js'
import flowerRoad from '../../data/flowerRoad.js'
import growthLetters from '../../data/growthLetters.json'
import growthPath from '../../data/growthPath.js'
import { Kit } from './Kit.js'
import { plantFlowers, STYLES } from './PaintedFlowers.js'
import { Trees } from './Trees.js'

const FONT = '"Pretendard", "Apple SD Gothic Neo", "Malgun Gothic", sans-serif'
const Z = growthPath.z

/**
 * Growth path (성장 산책길): one straight road from summer to winter with a sign for each project.
 * It lies far away from the park and is built the first time somebody rides there.
 * In: the end of the flower road, or the menu. Out: the button at the top, or the end of the path.
 */
export class GrowthPath
{
    constructor()
    {
        this.game = Game.getInstance()
        this.active = false
        this.busy = false
        this.startPlace = { position: new THREE.Vector3(growthPath.start.x, 1.3, growthPath.start.z), rotation: growthPath.start.rotation }
        this.flurry = new Flurry(this.game.domElement)

        this.setInterface()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setInterface()
    {
        const element = this.game.domElement
        this.countElement = element.querySelector('.js-growth-count')
        this.root = document.documentElement
        this.ending = { state: 'far', remaining: 0, time: 0 }

        const onClick = (selector, callback) =>
        {
            const button = element.querySelector(selector)
            button?.addEventListener('click', (event) => { event.preventDefault(); button.blur(); callback() })
            button?.addEventListener('keydown', (event) => { event.preventDefault() })       // the keys belong to the bicycle
        }
        onClick('.js-growth-exit', () => this.leave(flowerRoad.entrance))
        onClick('.js-growth-back', () => this.leave(flowerRoad.back))
        onClick('.js-growth-stay', () => this.setEnding('stay'))
        onClick('.js-growth-go', () =>
        {
            this.game.menu.close()
            if(this.active)
                this.game.player.respawn()
            else
                this.enter()
        })
    }

    setEnding(state)
    {
        this.ending.state = state
        this.ending.remaining = growthPath.wait
        this.countElement.textContent = growthPath.wait
        this.root.classList.toggle('is-growth-end', state === 'waiting')
    }

    /* ---------- in and out ---------- */
    async enter()
    {
        if(this.busy || this.active || this.game.player.state !== Player.STATE_DEFAULT)
            return
        this.busy = true
        this.game.player.state = Player.STATE_LOCKED
        this.game.overlay.sounds.show.play()
        await this.flurry.cover('petals')
        await this.build()

        this.active = true
        this.setVisible(true)
        this.game.seasons.lend()
        this.game.dayCycles.override.start({ progress: 0.05 }, 0)
        this.root.classList.add('is-growth')
        this.setEnding('far')
        this.game.view.setLook({ phi: Math.PI * 0.425, shift: [ 1.5, 2, - 2.4 ], closer: [ 0.92, 0.7 ] })
        await this.place(this.startPlace)
        this.game.achievements.setProgress('flowerRoad', 1)

        this.game.overlay.sounds.hide.play()
        this.flurry.clear()
        this.busy = false
    }

    async leave(place)
    {
        if(this.busy || ! this.active)
            return
        this.busy = true
        this.game.player.state = Player.STATE_LOCKED
        this.setEnding('stay')
        this.game.overlay.sounds.show.play()
        await this.flurry.cover('snow')

        this.release()
        await this.place({ position: new THREE.Vector3(place.x, 1.3, place.z), rotation: place.rotation })

        this.game.overlay.sounds.hide.play()
        this.flurry.clear()
        this.busy = false
    }

    // The park gets its own season and daylight back
    release()
    {
        this.active = false
        this.setVisible(false)
        this.setEnding('far')
        this.root.classList.remove('is-growth')
        this.game.inputs.interactiveButtons.removeItems([ 'interact' ])
        this.game.view.setLook(null)
        this.game.dayCycles.override.end(0)
        this.game.seasons.giveBack()
    }

    // Puts the rider somewhere, the camera goes along at once. Some frames pass behind the petals until all is ready
    place({ position, rotation })
    {
        const { player, physicalVehicle, view, ticker } = this.game
        physicalVehicle.moveTo(position, rotation)
        for(const point of [ view.focusPoint.trackedPosition, view.focusPoint.position, view.focusPoint.smoothedPosition ])
            point.set(position.x, 0, position.z)
        view.focusPoint.isTracking = true

        return new Promise((resolve) =>
        {
            ticker.wait(12, () =>
            {
                player.state = Player.STATE_DEFAULT
                resolve()
            })
        })
    }

    setVisible(isVisible)
    {
        for(const object of this.objects)
            object.visible = isVisible
    }

    update()
    {
        if(! this.active || this.busy)
            return
        const x = this.game.player.position.x

        // End of the path: back to the flowers after a while
        if(x > growthPath.finish && this.ending.state === 'far')
        {
            this.setEnding('waiting')
            this.game.achievements.setProgress('growthFinish', 1)
            this.game.world.confetti?.pop(new THREE.Vector3(growthPath.finish + 3.5, 0, Z - 2.5))
        }
        else if(x < growthPath.finish - 5 && this.ending.state !== 'far')
            this.setEnding('far')

        const isCounting = this.ending.state === 'waiting' && ! this.game.inputs.filters.has('menu') && ! this.game.inputs.filters.has('modal')
        if(isCounting)
        {
            this.ending.remaining -= Math.min(0.5, this.game.ticker.elapsed - this.ending.time)
            const seconds = Math.max(0, Math.ceil(this.ending.remaining))
            if(this.countElement.textContent !== String(seconds))
                this.countElement.textContent = seconds
            if(this.ending.remaining <= 0)
                this.leave(flowerRoad.back)
        }
        this.ending.time = this.game.ticker.elapsed
    }

    /* ---------- the place ---------- */
    build()
    {
        this.building ??= (async () =>
        {
            this.objects = []
            await Promise.all([ 700, 800 ].map((weight) => document.fonts?.load(`${weight} 48px "Pretendard"`, '성장').catch(() => {})))
            this.solid = new Kit()
            this.bright = new Kit()
            this.beds = { summer: [], fall: [], winter: [] }

            this.setGround()
            this.setLetters()
            await this.setSigns()
            this.setFlowers()
            this.setFences()
            this.setFirs()
            this.setTrees()
            this.setFalling()

            this.show(this.solid.build())
            this.show(this.bright.build({ bright: true }))
            for(const [ season, places ] of Object.entries(this.beds))
                this.show(plantFlowers(places, STYLES[season], { tile: 40 }))

            if(! this.active)
                this.setVisible(false)
        })()
        return this.building
    }

    show(object)
    {
        this.game.scene.add(object)
        this.objects.push(object)
        return object
    }

    seasonAt(x)
    {
        return x < (growthPath.fall[0] + growthPath.fall[1]) / 2 ? 'summer' : x < (growthPath.winter[0] + growthPath.winter[1]) / 2 ? 'fall' : 'winter'
    }

    setGround()
    {
        const middle = (growthPath.from + growthPath.to) / 2, half = (growthPath.to - growthPath.from) / 2 + 3.4
        const wall = (x, z, a, b) => ({ shape: 'cuboid', parameters: [ a, 3, b ], position: new THREE.Vector3(x, 3, z), category: 'object' })
        this.game.objects.add(null, { type: 'fixed', friction: 0.2, restitution: 0.15, colliders: [ { shape: 'cuboid', parameters: [ 80, 0.5, 40 ], position: new THREE.Vector3(middle, - 0.5, Z), category: 'floor' } ] })
        // Lawn up to the horizon (the floor of the park only reaches as far as its own camera looks)
        const { terrain } = this.game, land = new THREE.PlaneGeometry(260, 150)
        land.rotateX(- Math.PI / 2)
        const data = terrain.terrainNode(positionWorld.xz)
        const lawn = new THREE.Mesh(land, new MeshDefaultMaterial({ colorNode: terrain.colorNode(data), normalNode: vec3(0, 1, 0), shadowNode: terrain.grassShadeNode.mul(0.55), hasWater: false, hasLightBounce: false }))
        lawn.position.set(middle, - 0.06, Z - 15)
        lawn.receiveShadow = true
        this.show(lawn)

        // The fences keep the rider on the path
        this.game.objects.add(null, { type: 'fixed', friction: 0, restitution: 0.1, colliders: [ wall(middle, Z - 4.1, half, 0.3), wall(middle, Z + 4.3, half, 0.3), wall(middle - half, Z, 0.3, 5), wall(middle + half, Z, 0.3, 5) ] })
    }

    setLetters()
    {
        const loader = new SVGLoader()
        const write = ({ text, x }, size, front, side, hasSnow) =>
        {
            const z = Z - 5.9
            let pen = x
            for(const letter of text)
            {
                if(letter === ' ')
                {
                    pen += size * 0.32
                    continue
                }
                const [ outline, width ] = growthLetters[letter], k = size / growthLetters.upm / 0.78
                const shapes = loader.parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${outline}"/></svg>`).paths.flatMap((path) => path.toShapes())
                const geometry = new THREE.ExtrudeGeometry(shapes, { depth: 0.42 / k, bevelEnabled: true, bevelSize: 0.03 / k, bevelThickness: 0.05 / k, bevelSegments: 1, curveSegments: 5 })
                geometry.scale(k, k, k)
                geometry.computeBoundingBox()
                const { min, max } = geometry.boundingBox, y = 0.05 - min.y

                // Faces in one colour, sides in another
                const flat = geometry.index ? geometry.toNonIndexed() : geometry
                for(const group of geometry.groups)
                {
                    const piece = new THREE.BufferGeometry()
                    for(const name of [ 'position', 'normal' ])
                        piece.setAttribute(name, new THREE.BufferAttribute(flat.attributes[name].array.slice(group.start * 3, (group.start + group.count) * 3), 3))
                    ;(group.materialIndex === 0 ? this.bright : this.solid).add(piece, group.materialIndex === 0 ? front : side, pen, y, z - 0.2)
                }
                if(hasSnow)
                    this.solid.add(new RoundedBoxGeometry(max.x - min.x - (letter === '수' ? 0.9 : 0.1), 0.24, 0.62, 3, 0.11), '#ffffff', pen + (min.x + max.x) / 2, max.y + y + 0.1, z + 0.03)
                pen += width * k * growthLetters.upm
            }
            return pen
        }
        const titleEnd = write(growthPath.title, 1.75, '#ff7a55', '#c24a30')
        this.setBed(growthPath.title.x, titleEnd, Z - 4.75)
        const end = write(growthPath.end, 2, '#4f86d6', '#2f5798', true)
        this.setBed(growthPath.end.x, end, Z - 4.75)
        this.setSnowman(end + 1.25, Z - 5.7)
    }

    // A row of flowers in front of a sign or of the letters
    setBed(from, to, z)
    {
        const count = Math.round((to - from) / 0.5)
        for(let i = 0; i <= count; i++)
        {
            const x = from + (to - from) * i / count
            this.beds[this.seasonAt(x)].push([ x, z + (i % 2) * 0.22, Math.floor(i / 3) % 5, 0.52 + (i * 7 % 5) * 0.03, (i % 3 - 1) * 0.3 ])
        }
    }

    // Bunches in front of the fence and between the signs
    setFlowers()
    {
        const busy = [ [ growthPath.title.x - 1, growthPath.title.x + 9.5 ], [ growthPath.end.x - 1, growthPath.to + 2 ], ...growthPath.signs.map((sign) => [ sign.x - 3, sign.x + 3 ]) ]
        const bunch = (x, z, kind, count, size) =>
        {
            for(let i = 0; i < count; i++)
            {
                const angle = i * 2.39996 + x, spread = 0.75 * Math.sqrt((i + 0.2) / count)
                this.beds[this.seasonAt(x)].push([ x + Math.cos(angle) * spread * 1.3, z + Math.sin(angle) * spread * 0.7, kind, size * (0.9 + (i * 3 % 4) * 0.06), (i % 3 - 1) * 0.3 ])
            }
        }
        for(let x = growthPath.from - 2, i = 0; x < growthPath.to + 4; x += 1.95, i++)
        {
            if(i % 5 !== 3)
                bunch(x, Z + 5.1 + (i * 7 % 5) * 0.28, [ 0, 1, 2, 3, 4 ][(i * 3 + (i >> 2)) % 5], 5, 0.8)
            if(! busy.some(([ from, to ]) => x > from && x < to))
                bunch(x, Z - 5.3 - (i * 3 % 4) * 0.4, (i * 2 + 1) % 5, 5, 0.9)
        }
    }

    setSnowman(x, z)
    {
        const kit = this.solid, within = Kit.at(x, z, 0, 1.1)
        const ball = (radius, y) => kit.add(new THREE.SphereGeometry(radius, 24, 18), '#ffffff', 0, y, 0, { within })
        ball(0.85, 0.7)
        ball(0.6, 1.85)
        for(const side of [ - 1, 1 ])
            kit.add(new THREE.SphereGeometry(0.07, 8, 8), '#3a3440', side * 0.2, 1.98, 0.55, { within })
        kit.add(new THREE.ConeGeometry(0.08, 0.4, 10), '#f08a3c', 0, 1.83, 0.72, { rx: Math.PI / 2, within })
        kit.add(new THREE.TorusGeometry(0.5, 0.13, 10, 24), '#e2574c', 0, 1.38, 0, { rx: Math.PI / 2, within })
        // Graduation cap
        kit.add(new THREE.CylinderGeometry(0.42, 0.42, 0.26, 18), '#3a3440', 0, 2.42, 0, { within })
        kit.add(new THREE.BoxGeometry(1.25, 0.07, 1.25), '#3a3440', 0, 2.58, 0, { ry: 0.6, within })
        kit.add(new THREE.CylinderGeometry(0.03, 0.03, 0.5, 6), '#f08a3c', 0.55, 2.35, 0.3, { within })
    }

    async setSigns()
    {
        const width = 4.6, height = 2.75, y = 2.5, z = Z - 5.5
        const loadImage = (source) => new Promise((resolve) => { const image = new Image(); image.onload = () => resolve(image); image.onerror = () => resolve(null); image.src = source })
        const images = await Promise.all(growthPath.signs.map((sign) => loadImage(sign.image)))

        growthPath.signs.forEach((sign, index) =>
        {
            const within = Kit.at(sign.x, z), kit = this.solid
            for(const side of [ - 1, 1 ])
            {
                kit.add(new THREE.CylinderGeometry(0.13, 0.15, 4.1, 12), '#7d5232', side * (width / 2 - 0.35), 2.05, - 0.16, { within })
                kit.add(new THREE.SphereGeometry(0.2, 14, 10), '#b07a4a', side * (width / 2 - 0.35), 4.15, - 0.16, { within })
            }
            kit.add(new THREE.BoxGeometry(width, height, 0.16), '#b07a4a', 0, y, 0, { within })

            const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.2, height - 0.18), this.getFace(sign, images[index]))
            face.position.set(sign.x, y, z + 0.09)
            face.receiveShadow = true
            this.show(face)
            this.setBed(sign.x - width / 2, sign.x + width / 2, z + 0.5)

            // Opens the project in the menu
            const { interactiveButtons } = this.game.inputs
            const point = this.game.interactivePoints.create(
                new THREE.Vector3(sign.x + 2.7, 0.75, Z - 3.9),
                `${sign.title} 보기`,
                InteractivePoints.ALIGN_RIGHT,
                InteractivePoints.STATE_CONCEALED,
                () =>
                {
                    interactiveButtons.clearItems()
                    this.game.menu.open('projects')
                    this.game.projectsMenu.show(sign.project)
                },
                () => interactiveButtons.addItems([ 'interact' ]),
                () => interactiveButtons.removeItems([ 'interact' ]),
                () => interactiveButtons.removeItems([ 'interact' ])
            )
            point.radius = 6.4
            point.show()        // created after the points of the park were shown
        })
    }

    getFace(sign, image)
    {
        const canvas = document.createElement('canvas'), c = canvas.getContext('2d')
        canvas.width = 1104; canvas.height = 660
        const round = (x, y, width, height, radius) => { c.beginPath(); c.roundRect ? c.roundRect(x, y, width, height, radius) : c.rect(x, y, width, height) }
        const write = (text, x, y, weight, size, fill, align = 'left') => { c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = fill; c.textAlign = align; c.fillText(text, x, y) }
        c.textBaseline = 'middle'
        c.fillStyle = '#fff8ea'; c.fillRect(0, 0, 1104, 660)
        c.fillStyle = sign.tint; round(40, 38, 330, 74, 37); c.fill()
        write(sign.when, 205, 78, 800, 42, '#ffffff', 'center')
        write(sign.tag, 396, 78, 700, 38, '#7a6f60')
        if(image)
        {
            c.save(); round(40, 142, 460, 330, 22); c.clip()
            const k = Math.max(460 / image.width, 330 / image.height)
            c.drawImage(image, 40 + (460 - image.width * k) / 2, 142 + (330 - image.height * k) / 2, image.width * k, image.height * k)
            c.restore()
        }
        write(sign.title, 536, 210, 800, 104, '#3b3340')
        sign.lines.forEach((line, i) => write(line, 536, 318 + i * 68, 700, 47, '#5d5462'))
        c.fillStyle = sign.tint; c.fillRect(0, 512, 1104, 148)
        write(sign.learn, 552, 590, 800, 54, '#ffffff', 'center')

        const map = new THREE.CanvasTexture(canvas)
        map.colorSpace = THREE.SRGBColorSpace
        map.anisotropy = 8
        return new MeshDefaultMaterial({ colorNode: texture(map, uv()).rgb, hasWater: false, hasCoreShadows: false, hasDropShadows: false, hasLightBounce: false })
    }

    setFences()
    {
        const post = new THREE.CylinderGeometry(0.06, 0.07, 0.62, 6), step = 1.1, rail = new THREE.BoxGeometry(step, 0.07, 0.05)
        const snowPost = new THREE.SphereGeometry(0.1, 8, 6), snowRail = new THREE.BoxGeometry(step, 0.06, 0.1)
        for(const z of [ Z - 3.85, Z + 4.05 ])
            for(let x = growthPath.from - 3.2, i = 0; x < growthPath.to + 3.2; x += step, i++)
            {
                const isWinter = x > growthPath.winter[1]
                this.solid.add(post, '#b07a4a', x, 0.31, z)
                if(isWinter)
                    this.solid.add(snowPost, '#ffffff', x, 0.64, z)
                if(x + step > growthPath.to + 3.2)
                    continue
                this.solid.add(rail, '#b07a4a', x + step / 2, 0.47, z)
                if(isWinter)
                    this.solid.add(snowRail, '#ffffff', x + step / 2, 0.53, z)
            }
        const last = growthPath.from - 3.2 + Math.floor((growthPath.to - growthPath.from + 6.4) / step) * step
        for(const x of [ growthPath.from - 3.2, last ])
            for(let i = 0; i <= 7; i++)
            {
                const z = Z - 3.85 + i * 7.9 / 7
                this.solid.add(post, '#b07a4a', x, 0.31, z)
                if(x === last)
                    this.solid.add(snowPost, '#ffffff', x, 0.64, z)
                if(i === 7)
                    continue
                this.solid.add(rail, '#b07a4a', x, 0.47, z + step / 2, { ry: Math.PI / 2 })
                if(x === last)
                    this.solid.add(snowRail, '#ffffff', x, 0.53, z + step / 2, { ry: Math.PI / 2 })
            }
    }

    // Fir trees with snow lying on every tier
    setFirs()
    {
        const skirt = (radius, height, waves, deep) =>
        {
            const geometry = new THREE.ConeGeometry(radius, height, 28, 2), p = geometry.attributes.position
            for(let i = 0; i < p.count; i++)
                if(p.getY(i) < - height / 2 + 0.01 && Math.hypot(p.getX(i), p.getZ(i)) > radius * 0.5)
                    p.setY(i, p.getY(i) + deep * Math.cos(Math.atan2(p.getZ(i), p.getX(i)) * waves))
            geometry.computeVertexNormals()
            return geometry
        }
        const trunk = new THREE.CylinderGeometry(0.2, 0.28, 1.1, 10)
        const tiers = [ [ 1.75, 1.9, 1.75 ], [ 1.4, 1.75, 2.85 ], [ 1.02, 1.55, 3.85 ], [ 0.62, 1.3, 4.75 ] ].map(([ radius, height, y ]) => ({ green: skirt(radius, height, 8, 0.09), snow: skirt(radius * 0.74, height * 0.72, 5, 0.16), y, up: height * 0.16 + 0.05 }))
        this.fir = (x, z, size) =>
        {
            const within = Kit.at(x, z, x * 3, size)
            this.solid.add(trunk, '#7d5232', 0, 0.5, 0, { within })
            tiers.forEach((tier, i) =>
            {
                this.solid.add(tier.green, i % 2 ? '#357654' : '#2f6b4a', 0, tier.y, 0, { within })
                this.solid.add(tier.snow, '#ffffff', 0, tier.y + tier.up, 0, { ry: i, within })
            })
        }
    }

    setTrees()
    {
        const list = { oak: [], birch: [], red: [], gold: [], white: [] }
        let count = 0
        for(const [ row, step, shift ] of [ [ - 10.5, 5.2, 0 ], [ - 16, 4.6, 2.4 ], [ - 21.5, 4.4, 1 ] ])
            for(let x = growthPath.from - 14 + shift, i = 0; x < growthPath.to + 16; x += step, i++)
            {
                count++
                const season = this.seasonAt(x), size = 0.85 + (count * 3 % 4) * 0.08
                const px = x + (i * 7 % 3) * 0.5, pz = Z + row - (i * 5 % 4) * 0.6
                const kind = season === 'summer' ? [ 'oak', 'birch' ][(i + row | 0) & 1] : season === 'fall' ? [ 'red', 'gold', 'red' ][i % 3] : [ 'fir', 'white', 'fir' ][i % 3]
                if(kind === 'fir')
                {
                    this.fir(px, pz, size + 0.1)
                    continue
                }
                const reference = new THREE.Object3D()
                reference.position.set(px, 0, pz)
                reference.rotation.y = count * 2.1
                reference.scale.setScalar(size)
                reference.updateMatrixWorld(true)
                reference.updateMatrix()
                list[kind].push(reference)
            }

        const { oakTreesVisualModel: oak, birchTreesVisualModel: birch } = this.game.resources
        for(const [ kind, model, a, b ] of [ [ 'oak', oak, '#3c8a2a', '#5daa34' ], [ 'birch', birch, '#4f9e2f', '#7cbf3c' ], [ 'red', birch, '#ff4f2b', '#ff903f' ], [ 'gold', oak, '#e0932c', '#f6c545' ], [ 'white', oak, '#2f6b4a', '#43815c' ] ])
        {
            if(! list[kind].length)
                continue
            const trees = new Trees(`Growth path ${kind}`, model.scene, list[kind], a, b)
            trees.leaves.seeThroughMultiplier = 0.0001
            trees.leaves.snow.value = kind === 'white' ? 1 : 0
            this.objects.push(trees.bodies, trees.leaves.mesh)
        }
    }

    // Leaves fall in the fall, snow in the winter
    setFalling()
    {
        const isLight = this.game.quality.level > 0
        const fall = (count, from, to, size, speed, drift, spin, colors, shape) =>
        {
            const time = this.game.ticker.elapsedScaledUniform, a = hash(instanceIndex), b = hash(instanceIndex.add(137)), c = hash(instanceIndex.add(911)), d = hash(instanceIndex.add(4211))
            const way = time.mul(speed).mul(c.mul(0.5).add(0.75)).add(d).fract()
            const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide })
            const turn = time.mul(spin).mul(a.sub(0.5)).add(d.mul(6.28))
            material.positionNode = Fn(() =>
            {
                const flat = rotateUV(positionLocal.xy, turn, vec2(0)).mul(c.mul(0.6).add(0.7))
                return vec3(
                    mix(float(from), float(to), a).add(sin(time.mul(0.7).add(d.mul(20))).mul(drift)).add(flat.x),
                    way.oneMinus().mul(8).add(flat.y),
                    mix(float(Z - 13), float(Z + 7), b).add(sin(time.mul(0.5).add(a.mul(20))).mul(drift * 0.6))
                )
            })()
            const ease = way.smoothstep(0, 0.08).mul(way.oneMinus().smoothstep(0, 0.05))
            const point = uv().sub(0.5)
            const round = shape === 'flake' ? point.length().smoothstep(0.2, 0.5).oneMinus() : vec2(point.x.mul(2.1), point.y).length().lessThan(0.47).select(float(1), float(0))
            material.colorNode = mix(color(colors[0]), color(colors[1]), c)
            material.opacityNode = round.mul(ease)
            const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size), material, count), unit = new THREE.Matrix4()
            for(let i = 0; i < count; i++)
                mesh.setMatrixAt(i, unit)
            mesh.frustumCulled = false
            mesh.renderOrder = 3
            this.show(mesh)
        }
        fall(isLight ? 40 : 80, growthPath.fall[0], growthPath.winter[0] + 2, 0.3, 0.09, 0.9, 5, [ '#e8612f', '#f2b23c' ], 'leaf')
        fall(isLight ? 140 : 320, growthPath.winter[0] - 1, growthPath.to + 12, 0.17, 0.07, 0.5, 1, [ '#ffffff', '#eef5ff' ], 'flake')
    }
}
