import { Mesh, MeshBasicMaterial, PlaneGeometry, Vector2, type Scene } from 'three'
import { FAR } from '../ground/constants'
import { GROUND } from './constants'
import { MEASURED } from './corners'
import type { Spot3 } from './frame'
import { backdropMaterial, groundMaterial, type Shared } from './materials'

/** Here the land has melted away at the latest. It ends a little further. */
const LAST = FAR * 0.9

/** The sky around the building, and a flat ground as long as nothing else is known of it. */
export function createScenery(shared: Shared, world: Scene, casters: Scene) {
  const groundEnd = { value: new Vector2(1, 2) }
  const ground = new Mesh(new PlaneGeometry(2, 2), groundMaterial(shared, groundEnd))
  const backdrop = new Mesh(ground.geometry, backdropMaterial(shared))
  ground.renderOrder = 900
  backdrop.renderOrder = 1000
  backdrop.frustumCulled = ground.frustumCulled = false
  world.add(ground, backdrop)
  const measured = new Mesh(ground.geometry, new MeshBasicMaterial())
  measured.layers.set(MEASURED)
  casters.add(measured)

  return {
    groundEnd,
    /**
     * Makes the ground melt into the horizon. `reach` is half the diagonal of the building. `plot` is how far the land goes that the
     * architect drew, which is seen whole, or null for the flat ground.
     */
    layGround([x, y]: Spot3, reach: number, plot: number | null) {
      ground.visible = measured.visible = plot === null
      for (const mesh of [ground, measured]) {
        mesh.position.set(x, y, GROUND)
        mesh.scale.setScalar(reach * 15)
      }
      if (plot === null) return groundEnd.value.set(reach * 1.6, reach * 13)
      const near = Math.min(Math.max(reach * 1.6, plot), LAST / 2)
      return groundEnd.value.set(near, Math.min(Math.max(reach * 13, near * 3), LAST))
    },
    /** The ground of the surroundings takes its place. */
    show(on: boolean) {
      ground.visible = measured.visible = on
    },
    dispose() {
      for (const mesh of [ground, backdrop, measured]) {
        mesh.geometry.dispose()
        mesh.material.dispose()
      }
    },
  }
}
