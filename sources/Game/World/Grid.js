import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { Seasons } from '../Seasons.js'
import MeshGridMaterial, { MeshGridMaterialLine } from '../Materials/MeshGridMaterial.js'
import { float, hash, mix, normalWorld, positionWorld, screenCoordinate, screenUV, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl'
import { MeshDefaultMaterial } from '../Materials/MeshDefaultMaterial.js'
import { Fn } from 'three/tsl'
import gsap from 'gsap'

export class Grid
{
    constructor()
    {
        this.game = Game.getInstance()

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🌐 Grid',
                expanded: false,
            })
        }

        this.setBackground()
        this.setVisual()
    }

    // Start screen: around the glowing circle, a park picture of the current season instead of the grid.
    // The picture is laid on the screen (cover fit); the real 3D park shows inside the circle and replaces it when the visit starts.
    setBackground()
    {
        const pictures = {
            spring: [ 'ui/intro/bg-spring-morning.webp', 'ui/intro/bg-spring-evening.webp' ],
            summer: [ 'ui/intro/bg-early-summer.webp', 'ui/intro/bg-summer-after-rain.webp' ],
            fall: [ 'ui/intro/bg-autumn-afternoon.webp' ],
            winter: [ 'ui/intro/bg-winter-evening.webp' ],
        }[Seasons.getStartSeason()]
        const picture = pictures[Math.floor(Math.random() * pictures.length)]
        this.background = {}
        this.background.mix = uniform(0)
        this.background.inside = uniform(1)          // the picture also covers the inside of the circle until the visit starts
        this.background.scale = uniform(vec2(1, 1))
        this.background.aspect = 1844 / 853
        this.background.portrait = null
        this.background.labelPosition = uniform(vec2(0.5, 0.5))      // on the screen, see Intro.update()
        this.background.labelStrength = uniform(0)
        this.background.screenRatio = uniform(this.game.viewport.ratio)
        this.background.node = null

        // Upright screens (phones, tablets) get their own picture, with both sides of the path close together
        const loadPicture = () =>
        {
            const portrait = this.game.viewport.ratio < 1
            if(portrait === this.background.portrait)
                return

            this.background.portrait = portrait
            const loadedTexture = new THREE.TextureLoader().load(portrait ? picture.replace('.webp', '-portrait.webp') : picture, (loaded) =>
            {
                // Turned again while loading
                if(this.background.portrait !== portrait)
                    return

                const previous = this.background.texture
                this.background.texture = loaded
                if(this.background.node)
                    this.background.node.value = loaded
                if(previous && previous !== loaded)
                    previous.dispose()

                this.background.aspect = loaded.image.width / loaded.image.height
                this.updateBackgroundScale()
                gsap.to(this.background.mix, { value: 1, duration: 0.6, overwrite: true })
            })
            loadedTexture.colorSpace = THREE.SRGBColorSpace
            loadedTexture.flipY = false

            if(!this.background.texture)
                this.background.texture = loadedTexture
        }
        loadPicture()

        this.updateBackgroundScale = () =>
        {
            loadPicture()
            this.background.screenRatio.value = this.game.viewport.ratio

            const screenAspect = this.game.viewport.ratio
            if(screenAspect > this.background.aspect)
                this.background.scale.value.set(1, this.background.aspect / screenAspect)        // wider screen: crop top / bottom
            else
                this.background.scale.value.set(screenAspect / this.background.aspect, 1)        // taller screen: crop the sides
        }
        this.updateBackgroundScale()
        this.game.viewport.events.on('change', this.updateBackgroundScale)
    }

    setVisual()
    {
        const lines = [
            // new MeshGridMaterialLine(0x705df2, 1, 0.03, 0.2),
            // new MeshGridMaterialLine(0xffffff, 10, 0.003, 1),
            new MeshGridMaterialLine('#8d55ff', 10, 0.02, 0.2),
            new MeshGridMaterialLine('#675369', 100, 0.002, 1),
        ]

        const uvGridMaterial = new MeshGridMaterial({
            color: 0x1b191f,
            scale: 0.001,
            antialiased: true,
            reference: 'uv', // uv | world
            side: THREE.DoubleSide,
            lines
        })

        const defaultMaterial = new MeshDefaultMaterial({
            colorNode: uvGridMaterial.outputNode.rgb,
            hasWater: false,
            hasReveal: false,
            hasLightBounce: false
        })
        
        this.background.node = texture(this.background.texture, screenUV.sub(0.5).mul(this.background.scale).add(0.5))
        const backgroundColor = this.background.node.rgb

        uvGridMaterial.outputNode = Fn(() =>
        {
            const offset = positionWorld.xz.sub(this.game.reveal.position2Uniform)
            const distanceToCenter = offset.length()
            const insideCircle = distanceToCenter.lessThan(this.game.reveal.distance)

            // Inside the circle: the picture until the visit starts (it dissolves away on click), then the real park.
            // A thin band along the edge is left to the floor, where the glowing ring is drawn.
            const insideVisibility = this.background.inside.mul(this.background.mix)
            const dither = hash(screenCoordinate.x.add(screenCoordinate.y.mul(1931.7)))
            insideCircle.and(dither.greaterThanEqual(insideVisibility).or(distanceToCenter.greaterThan(this.game.reveal.distance.sub(0.14)))).discard()

            // Soft shadow under the bike (the picture gets no real shadow)
            const shadowOffset = offset.sub(vec2(- 0.35, 0.25))
            const shadow = float(1).sub(smoothstep(0.35, 1.1, shadowOffset.mul(vec2(1.9, 0.75)).length())).mul(0.38)

            // Darker behind the white "start" label, so it can be read on snow and flowers
            const labelOffset = screenUV.sub(this.background.labelPosition).mul(vec2(this.background.screenRatio, 1))
            const labelShade = float(1).sub(smoothstep(0.03, 0.13, labelOffset.length())).mul(this.background.labelStrength).mul(0.62)

            const picture = backgroundColor.mul(float(1).sub(shadow)).mul(float(1).sub(labelShade))

            return mix(defaultMaterial.outputNode, vec4(picture, 1), this.background.mix)
        })()

        this.mesh = new THREE.Mesh(
            new THREE.PlaneGeometry(100, 100),
            uvGridMaterial
        )
        this.mesh.position.y = 0.02                 // just above the floor: the picture covers it inside the circle
        this.mesh.rotation.x = - Math.PI * 0.5

        const defaultRespawn = this.game.respawns.getDefault()
        this.mesh.position.x = defaultRespawn.position.x
        this.mesh.position.z = defaultRespawn.position.z
        
        this.game.scene.add(this.mesh)

        // Debug
        if(this.game.debug.active)
        {
            this.debugPanel.addBinding(uvGridMaterial, 'scale', { min: 0, max: 0.002, step: 0.0001 })

            for(const line of lines)
            {
                const lineDebugPanel = this.debugPanel.addFolder({
                    title: 'Line',
                    expanded: false,
                })
                lineDebugPanel.addBinding(line.scale, 'value', { label: 'scale', min: 0, max: 1, step: 0.001 })
                lineDebugPanel.addBinding(line.thickness, 'value', { label: 'thickness', min: 0, max: 1, step: 0.001 })
                lineDebugPanel.addBinding(line.offset, 'value', { label: 'offset', min: 0, max: 1, step: 0.001 })
                lineDebugPanel.addBinding(line.cross, 'value', { label: 'cross', min: 0, max: 1, step: 0.001 })
                lineDebugPanel.addBinding({ color: '#' + line.color.value.getHexString(THREE.SRGBColorSpace) }, 'color').on('change', tweak => line.color.value.set(tweak.value))
            }
        }
    }

    show()
    {
        this.game.scene.add(this.mesh)
    }

    destroy()
    {
        this.game.viewport.events.off('change', this.updateBackgroundScale)
        this.background.texture.dispose()
        this.mesh.material.dispose()
        this.mesh.geometry.dispose()
        this.mesh.removeFromParent()
    }
}