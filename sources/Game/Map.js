import { clamp } from 'three/src/math/MathUtils.js'
import * as THREE from 'three/webgpu'
import { Game } from './Game.js'
import flowerRoad from '../data/flowerRoad.js'

export class Map
{
    constructor()
    {
        this.game = Game.getInstance()

        this.initiated = false
        this.modal = this.game.modals.items.get('map')
        this.element = this.modal.element.querySelector('.js-map-container')

        this.setTrigger()
        this.setInputs()

        this.modal.events.on('open', () =>
        {
            if(!this.initiated)
                this.init()

            this.texture.update()
        })
    }

    init()
    {
        this.initiated = true
        
        this.setLocations()
        this.setPlayer()
        this.setTexture()

        this.game.ticker.events.on('tick', () =>
        {
            this.update()
        }, 14)
    }

    setLocations()
    {
        this.locations = {}
        this.locations.items = [
            { name: '출발 광장', respawnName: 'landing', offset: { x: 0, y: 0 } },
            { name: '호수', respawnName: 'lake', offset: { x: 0, y: -0.02 } },
            { name: '꽃밭길 · 성장 산책길', respawnName: 'flowerRoad', marker: { x: 69, z: - 6 } },

            // Park buildings: the bike is placed on the paving in front of the door, facing the building
            // (rotation: the bike's forward is +x turned around y; front of the store / cafe / kiosk from scripts/build_map.py)
            { name: '편의점 · 프로젝트', building: true, place: { x: - 30.35, z: - 37.36, rotation: 2.506 }, marker: { x: - 33.97, z: - 40.03 } },
            { name: '카페 · 소개', building: true, place: { x: 27.33, z: - 38.12, rotation: 0.703 }, marker: { x: 30.76, z: - 41.03 } },
            { name: '자전거 대여소 · 연락처 (Bike rental)', building: true, place: { x: - 31.78, z: 8.42, rotation: 2.356 }, marker: { x: - 34.96, z: 5.24 } },
            { name: '게시판 · 경력', building: true, place: { x: 2.6, z: 29.4, rotation: 1.11 }, marker: { x: 4.72, z: 25.14 } },
        ]

        for(const item of this.locations.items)
        {
            if(item.place)
                item.respawn = { position: new THREE.Vector3(item.place.x, 4, item.place.z), rotation: item.place.rotation }

            const respawn = item.respawn ?? this.game.respawns.getByName(item.respawnName)
            if(!respawn)
                continue
            const mapPosition = this.worldToMap(item.marker ?? respawn.position)
            const offset = item.offset ?? { x: 0, y: 0 }

            // HTML
            const html = /* html */`
                <div class="pin"></div>
                <div class="name-container">
                    <div class="name">${item.name}</div>
                </div>
            `

            const element = document.createElement('div')
            element.classList.add('location')
            if(item.building)
                element.classList.add('is-building')
            element.innerHTML = html
            element.style.left = `${(mapPosition.x + offset.x) * 100}%`
            element.style.top = `${(mapPosition.y + offset.y) * 100}%`
            element.style.zIndex = Math.round(mapPosition.y * 1000)
            
            this.element.append(element)

            element.addEventListener('click', () =>
            {
                this.game.player.respawn(item.respawn ?? item.respawnName, () =>
                {
                    this.game.view.focusPoint.isTracking = true
                })
                this.game.modals.close()
            })
        }
    }
    
    setPlayer()
    {
        this.player = {}
        this.player.element = this.element.querySelector('.js-player')
        this.player.roundedPosition = { x: 0, y: 0 }
    }
    
    setTexture()
    {
        this.texture = {}
        this.texture.element = this.element.querySelector('.js-texture')
        this.texture.previousUrl = null

        this.texture.element.addEventListener('load', () =>
        {
            this.texture.element.classList.add('is-visible')
        })
        
        this.texture.update = () =>
        {
            const url = this.game.dayCycles.intervalEvents.get('night').inInterval ? 'ui/map/map-night.webp' : 'ui/map/map-day.webp'

            if(url !== this.texture.previousUrl)
            {
                this.texture.element.classList.remove('is-visible')
                this.texture.previousUrl = url
                this.texture.element.src = url
            }
        }
    }

    setTrigger()
    {
        const element = this.game.domElement.querySelector('.js-map-trigger')
        
        element.addEventListener('click', (event) =>
        {
            this.game.modals.open('map')
        })
        element.addEventListener('keydown', (event) =>
        {
            event.preventDefault()
        })
    }

    setInputs()
    {
        // Inputs keyboard
        this.game.inputs.addActions([
            { name: 'map', categories: [ 'modal', 'menu', 'wandering' ], keys: [ 'Keyboard.m', 'Keyboard.KeyM' ] },
        ])
        this.game.inputs.events.on('map', (action) =>
        {
            if(action.active)
            {
                if(!this.modal.isOpen)
                    this.game.modals.open('map')
                else
                    this.game.modals.close()
            }
        })
    }

    worldToMap(coordinates)
    {
        let x = coordinates.x
        let y = typeof coordinates.z !== 'undefined' ? coordinates.z : coordinates.y

        x /= this.game.terrain.size
        y /= this.game.terrain.size

        x += 0.5
        y += 0.5

        x = clamp(x, 0, 1)
        y = clamp(y, 0, 1)

        return { x, y }
    }

    update()
    {
        if(!this.modal.isOpen)
            return

        // The growth path is not on the map: the player stays at the end of the flower road
        const position = this.game.world.growthPath?.active ? flowerRoad.gate : this.game.player.position
        const playerRoundedX = Math.round(position.x)
        const playerRoundedY = Math.round(position.z)

        if(playerRoundedX !== this.player.roundedPosition.x || playerRoundedY !== this.player.roundedPosition.y)
        {
            this.player.roundedPosition.x = playerRoundedX
            this.player.roundedPosition.y = playerRoundedY

            const playerCoordinates = this.worldToMap(this.player.roundedPosition)
            const x = Math.round(playerCoordinates.x * 1000) / 10
            const y = Math.round(playerCoordinates.y * 1000) / 10

            this.player.element.style.left = `${x}%`
            this.player.element.style.top = `${y}%`
            this.player.element.style.transform = `rotate(${-this.game.physicalVehicle.yRotation}rad)`
        }
    }
}