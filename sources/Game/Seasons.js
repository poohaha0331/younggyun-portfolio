import * as THREE from 'three/webgpu'
import gsap from 'gsap'
import { Game } from './Game.js'

// Seasons for the park, chosen in the Options menu: Auto (today's date), Spring, Summer, Fall, Winter.
// - foliage colours: birch / oak / cherry trees, bushes, the lawn, the bare ground, the paving
// - the year cycle values (falling leaves, temperature, humidity, clouds, wind): winter is cold and wet enough to snow
const PRESETS = {
    spring: {
        label: '봄',
        birch: [ '#8fd14f', '#c2e86f' ], oak: [ '#79c043', '#a6dc5a' ], cherry: [ '#ffb3cd', '#ffe0ea' ], bushes: [ '#77bd45', '#a2d85c' ], grass: '#94bd55', dirt: '#d6bf96', paving: [ '#a89d8c', '#ddd4c4' ],
        year: { leaves: 0, temperature: 16, humidity: 0.6, clouds: 0.35, wind: 0.2 },
    },
    summer: {
        label: '여름',
        birch: [ '#4f9e2f', '#7cbf3c' ], oak: [ '#3c8a2a', '#5daa34' ], cherry: [ '#4a9a35', '#70b843' ], bushes: [ '#468f2c', '#6cb33d' ], grass: '#79ab47', dirt: '#d3bb90', paving: [ '#a59a88', '#dbd1bf' ],
        year: { leaves: 0, temperature: 27, humidity: 0.45, clouds: 0.2, wind: 0.1 },
    },
    fall: {
        label: '가을',
        birch: [ '#ff4f2b', '#ff903f' ], oak: [ '#b4b536', '#d8cf3b' ], cherry: [ '#ff6d6d', '#ff9990' ], bushes: [ '#b4b536', '#d8cf3b' ], grass: '#b3a950', dirt: '#cbab7c', paving: [ '#a3907a', '#d8c8b0' ],
        year: { leaves: 1, temperature: 14, humidity: 0.6, clouds: 0.55, wind: 0.25 },
    },
    winter: {
        label: '겨울',
        birch: [ '#336b50', '#4b8664' ], oak: [ '#2f6b4a', '#3f7d58' ], cherry: [ '#3c6f58', '#55906f' ], bushes: [ '#3f7358', '#5f9074' ], grass: '#e6edf1', dirt: '#e2e4e4', paving: [ '#a9adb1', '#dfe2e4' ],
        year: { leaves: 0, temperature: - 10, humidity: 0.82, clouds: 0.8, wind: 0.15 },     // cold: the rain falls as light snow
    },
}
const ORDER = [ 'auto', 'spring', 'summer', 'fall', 'winter' ]
const STORAGE_KEY = 'young-gyun-park-season'

export class Seasons
{
    constructor()
    {
        this.game = Game.getInstance()
        this.events = new EventTarget()

        this.choice = Seasons.getSavedChoice()

        this.apply(this.choice, 0)
    }

    static getSavedChoice()
    {
        let saved = null
        try { saved = localStorage.getItem(STORAGE_KEY) } catch(error) {}
        return ORDER.includes(saved) ? saved : 'auto'
    }

    // Season the park starts with (also used by the start picture, before the park is built)
    static getStartSeason()
    {
        const choice = Seasons.getSavedChoice()
        return choice === 'auto' ? Seasons.getDateSeason() : choice
    }

    // Season of today's date (northern hemisphere)
    static getDateSeason()
    {
        const month = new Date().getMonth()     // 0 = January
        if(month <= 1 || month === 11) return 'winter'
        if(month <= 4) return 'spring'
        if(month <= 7) return 'summer'
        return 'fall'
    }

    getLabel()
    {
        const season = this.choice === 'auto' ? Seasons.getDateSeason() : this.choice
        return this.choice === 'auto' ? `자동 · ${PRESETS[season].label}` : PRESETS[season].label
    }

    next()
    {
        const index = ORDER.indexOf(this.choice)
        this.apply(ORDER[(index + 1) % ORDER.length], 2)
    }

    apply(choice, duration = 2)
    {
        this.choice = choice
        try { localStorage.setItem(STORAGE_KEY, choice) } catch(error) {}

        const season = choice === 'auto' ? Seasons.getDateSeason() : choice
        this.show(season, duration)
        this.game.world?.flowerRoad?.setSeason(season)

        this.events.dispatchEvent(new Event('change'))
    }

    // The growth path has its own seasons: meanwhile the air and the ground are those of summer
    lend()
    {
        this.snowBefore = this.game.world.snow?.elevation.value
        this.show('summer', 0)
    }

    giveBack()
    {
        this.show(this.choice === 'auto' ? Seasons.getDateSeason() : this.choice, 0)
        if(this.season === 'winter' && this.game.world.snow)
        {
            gsap.killTweensOf(this.game.world.snow.elevation)
            this.game.world.snow.elevation.value = this.snowBefore
        }
    }

    show(season, duration)
    {
        const preset = PRESETS[season]
        this.season = season

        // Colours (tweened)
        const world = this.game.world
        const pairs = []
        const add = (node, value) => { if(node?.value?.isColor) pairs.push({ color: node.value, from: node.value.clone(), to: new THREE.Color(value) }) }
        for(const [ key, trees ] of [ [ 'birch', world?.birchTrees ], [ 'oak', world?.oakTrees ], [ 'cherry', world?.cherryTrees ] ])
        {
            add(trees?.leavesColorANode, preset[key][0])
            add(trees?.leavesColorBNode, preset[key][1])
        }
        add(world?.bushes?.colorANode, preset.bushes[0])
        add(world?.bushes?.colorBNode, preset.bushes[1])
        add(this.game.terrain?.grassColorUniform, preset.grass)
        add(this.game.terrain?.dirtColorUniform, preset.dirt)
        add(world?.floor?.slabLowColor, preset.paving[0])
        add(world?.floor?.slabHighColor, preset.paving[1])

        // Winter: snow lies on top of the trees and bushes
        for(const leaves of [ world?.birchTrees?.leaves, world?.oakTrees?.leaves, world?.cherryTrees?.leaves, world?.bushes?.foliage ])
            if(leaves?.snow)
                gsap.to(leaves.snow, { value: season === 'winter' ? 1 : 0, duration, overwrite: true })

        // Snow is bright: much less shade between the blades
        if(this.game.terrain?.grassShadeUniform)
            gsap.to(this.game.terrain.grassShadeUniform, { value: season === 'winter' ? 0.3 : 0.85, duration, overwrite: true })

        // No snow left on the ground outside winter
        if(season !== 'winter' && world?.snow)
            gsap.to(world.snow.elevation, { value: - 1, duration, overwrite: true })

        // Fallen leaves on the ground: only in the fall
        world?.leaves?.setAmount(preset.year.leaves)

        const progress = { value: 0 }
        const update = () => { for(const pair of pairs) pair.color.lerpColors(pair.from, pair.to, progress.value) }
        if(duration === 0)
        {
            progress.value = 1
            update()
        }
        else
        {
            gsap.to(progress, { value: 1, duration, ease: 'sine.inOut', onUpdate: update })
        }

        // Weather of the season (falling leaves, snow in winter...)
        this.game.yearCycles?.override?.start(preset.year, duration)
    }
}
