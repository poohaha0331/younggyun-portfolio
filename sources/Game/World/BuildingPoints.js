import * as THREE from 'three/webgpu'
import { Game } from '../Game.js'
import { InteractivePoints } from '../InteractivePoints.js'
import buildingPoints from '../../data/buildingPoints.js'

/**
 * "Projects" / "About me" / "Contact" points in front of the store, the cafe and the bike rental.
 * Interacting opens the matching page of the menu.
 */
export class BuildingPoints
{
    constructor()
    {
        this.game = Game.getInstance()
        this.items = []

        for(const point of buildingPoints)
        {
            const position = new THREE.Vector3(point.position.x, point.position.y, point.position.z)

            const item = this.game.interactivePoints.create(
                position,
                point.label,
                InteractivePoints.ALIGN_RIGHT,
                InteractivePoints.STATE_CONCEALED,
                () =>
                {
                    this.game.inputs.interactiveButtons.clearItems()
                    this.game.menu.open(point.menu)
                    this.game.achievements.setProgress('places', point.name)
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.addItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                },
                () =>
                {
                    this.game.inputs.interactiveButtons.removeItems(['interact'])
                }
            )

            // Larger reach: the point also shows when the car stands beside the building
            item.radius = point.radius ?? 6

            this.items.push(item)
        }
    }
}
