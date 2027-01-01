import { Mesh, MeshBasicMaterial, PlaneGeometry, type Scene, type ShaderMaterial, type Vector2 } from 'three'
import { GROUND } from './constants'
import { MEASURED } from './corners'
import type { Spot3 } from './frame'
import { backdropMaterial, groundMaterial, type Shared } from './materials'

/** The ground and the sky around the building. */
export function createScenery(shared: Shared, world: Scene, casters: Scene) {
  const ground = new Mesh<PlaneGeometry, ShaderMaterial>(new PlaneGeometry(2, 2), groundMaterial(shared))
  const backdrop = new Mesh(ground.geometry, backdropMaterial(shared))
  ground.renderOrder = 900
  backdrop.renderOrder = 1000
  backdrop.frustumCulled = ground.frustumCulled = false
  world.add(ground, backdrop)
  const measured = new Mesh(ground.geometry, new MeshBasicMaterial())
  measured.layers.set(MEASURED)
  casters.add(measured)

  return {
    /** Makes the ground large enough to melt into the horizon. `reach` is half the diagonal of the building. */
    layGround([x, y]: Spot3, reach: number) {
      for (const mesh of [ground, measured]) {
        mesh.position.set(x, y, GROUND)
        mesh.scale.setScalar(reach * 15)
      }
      ;(ground.material.uniforms.uGroundEnd!.value as Vector2).set(reach * 1.6, reach * 13)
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
