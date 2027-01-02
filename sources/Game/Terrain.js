import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import growthPath from '../data/growthPath.js'
import MeshGridMaterial, { MeshGridMaterialLine } from './Materials/MeshGridMaterial.js'
import { color, Fn, mix, positionWorld, sin, step, smoothstep, texture, uniform, uv, vec2 } from 'three/tsl'

export class Terrain
{
    constructor()
    {
        this.game = Game.getInstance()

        // World enlarged for the lake park and the flower road (was 128 / 192)
        this.subdivision = 160
        this.size = 240

        if(this.game.debug.active)
        {
            this.debugPanel = this.game.debug.panel.addFolder({
                title: '🏔️ Terrain Data',
                expanded: false,
            })
        }

        this.setGradient()
        this.setNodes()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 10)
    }

    setGradient()
    {
        const height = 16

        const canvas = document.createElement('canvas')
        canvas.width = 1
        canvas.height = height

        this.gradientTexture = new THREE.Texture(canvas)
        this.gradientTexture.colorSpace = THREE.SRGBColorSpace

        const context = canvas.getContext('2d')

        this.colors = [
            { stop: 0.1, value: '#dcc59a' },
            { stop: 0.3, value: '#5bc2b9' },
            { stop: 0.9, value: '#13375f' },
        ]

        const update = () =>
        {
            const gradient = context.createLinearGradient(0, 0, 0, height)
            for(const color of this.colors)
                gradient.addColorStop(color.stop, color.value)

            context.fillStyle = gradient
            context.fillRect(0, 0, 1, height)
            this.gradientTexture.needsUpdate = true
        }

        update()

        // // Debug
        // canvas.style.position = 'fixed'
        // canvas.style.zIndex = 999
        // canvas.style.top = 0
        // canvas.style.left = 0
        // canvas.style.width = '128px'
        // canvas.style.height = `256px`
        // document.body.append(canvas)
        
        if(this.game.debug.active)
        {
            for(const color of this.colors)
            {
                this.debugPanel.addBinding(color, 'stop', { min: 0, max: 1, step: 0.001 }).on('change', update)
                this.debugPanel.addBinding(color, 'value', { view: 'color' }).on('change', update)
            }
        }
    }

    setNodes()
    {
        this.grassColorUniform = uniform(color('#b8b62e'))
        this.dirtColorUniform = uniform(color('#d8bd92'))      // bare ground, changed by the seasons (Seasons.js)
        this.grassShadeUniform = uniform(1)                    // shade between the blades (softer on snow)
        this.tracksDelta = uniform(vec2(0))

        const worldPositionToUvNode = Fn(([position]) =>
        {
            return position.div(this.size).add(0.5)
        })

        // Growth path: 1 where it is winter, 0 elsewhere (also 0 in the whole park)
        const winterNode = (position) => smoothstep(...growthPath.winter, position.x).mul(step(growthPath.z - 90, position.y))
        this.winterNode = winterNode(positionWorld.xz)
        this.grassShadeNode = mix(this.grassShadeUniform, 0.3, this.winterNode)

        this.terrainNode = Fn(([position]) =>
        {
            const textureUv = worldPositionToUvNode(position)
            const data = texture(this.game.resources.terrainTexture, textureUv).toVar()

            // Growth path: a place of its own, far south of the park. A straight paved road in the lawn
            const place = step(growthPath.z - 90, position.y)
            const beyond = position.x.sub(growthPath.to).max(position.x.negate().add(growthPath.from)).max(0)
            const road = vec2(beyond, position.y.sub(growthPath.z)).length().add(sin(position.x.mul(0.7)).mul(0.2))
            data.r.assign(mix(data.r, smoothstep(2.9, 3.4, road).oneMinus(), place))
            data.g.assign(mix(data.g, smoothstep(3.2, 4.0, road), place))
            data.b.assign(mix(data.b, 0, place))

            // Wheel tracks
            const groundDataColor = texture(
                this.game.tracks.renderTarget.texture,
                position.sub(- this.game.tracks.halfSize).sub(this.tracksDelta).div(this.game.tracks.size)
            )
            data.g.mulAssign(groundDataColor.r.oneMinus())

            return data
        })
        
        this.colorNode = Fn(([terrainData]) =>
        {
            // Dirt and water
            const gradientColor = texture(this.gradientTexture, vec2(0, terrainData.b.oneMinus()))
            const baseColor = mix(this.dirtColorUniform, gradientColor.rgb, smoothstep(0.02, 0.2, terrainData.b)).toVar()

            // Grass
            // (on the growth path: summer, fall and winter side by side)
            const position = positionWorld.xz
            const lawn = mix(mix(color('#79ab47'), color('#c0a74c'), smoothstep(...growthPath.fall, position.x)), color('#e9eff4'), smoothstep(...growthPath.winter, position.x))
            baseColor.assign(mix(baseColor, mix(this.grassColorUniform, lawn, step(growthPath.z - 90, position.y)), terrainData.g))

            return baseColor.rgb
        })

        if(this.game.debug.active)
        {
            this.game.debug.addThreeColorBinding(this.debugPanel, this.grassColorUniform.value, 'grassColor')
        }
    }
    
    update()
    {
        // Tracks delta
        this.tracksDelta.value.set(
            this.game.tracks.focusPoint.x,
            this.game.tracks.focusPoint.y
        )
    }
}