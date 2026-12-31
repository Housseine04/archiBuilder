import { textureOf } from '../../src/library'
import { projectRooms, type Project } from '../../src/project'
import { incompleteVilla, sampleVilla } from '../../src/samples/villa'
import { createShaper } from '../../src/shapes'
import { createViewer } from '../../src/view'
import type { Scene, Viewer } from '../../src/view/types'
import { house, houseScene } from './house'

/** A page with only the viewer. `?villa` shows the sample villa, `?incomplete` the one with unknown values. */
declare global {
  interface Window {
    viewer: Viewer
    ready: Promise<void>
  }
}

const viewer = createViewer(document.querySelector('canvas')!, { texture: textureOf })
window.viewer = viewer

function sceneOf(project: Project): Scene {
  const elevation = (level: string) => {
    const value = project.levels[level]?.elevation
    return value && value.status !== 'unknown' ? value.value : null
  }
  const heights = new Map(Object.values(project.storeys).map((storey) => [storey.id, elevation(storey.level)]))
  const shapes = projectRooms(project)
  return {
    storeys: Object.values(project.storeys).map(({ id, name, order }) => ({ id, name, order, elevation: heights.get(id)! })),
    finishes: Object.values(project.finishes),
    rooms: Object.values(project.elements).flatMap((element) => {
      if (element.type !== 'room') return []
      const shape = shapes.get(element.id)
      const { id, name = '', storey, at } = element
      return [{ id, name, storey, area: shape?.area ?? null, at: [...at, heights.get(storey) ?? 0] as const, boundary: shape?.boundary?.outer ?? null }]
    }),
    north: project.settings.north.status === 'unknown' ? null : project.settings.north.value,
    location: project.settings.location,
  }
}

async function start() {
  const asked = new URLSearchParams(location.search)
  if (!asked.has('villa') && !asked.has('incomplete')) {
    viewer.setScene(houseScene)
    viewer.setShapes(house())
    return
  }
  const project = asked.has('villa') ? sampleVilla() : incompleteVilla()
  const shaper = await createShaper()
  viewer.setScene(sceneOf(project))
  viewer.setShapes(shaper.update(project))
}

window.ready = start()
