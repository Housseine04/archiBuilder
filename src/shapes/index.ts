import { lazy, once } from '../core/memo'
import type { Element, Id, Opening, OutputId, Project, Room, Wall } from '../core/types'
import { groupBy } from '../core/values'
import type { Polygon } from '../plan'
import { aroundRoom, siteOf, type Around } from './around'
import { makeBlock, makeFloor } from './blocks'
import { wallTops } from './coping'
import { makeItem } from './items'
import { createKit, type Kit } from './kit'
import { makeLining } from './linings'
import { makeRailing } from './railings'
import { makeStair } from './stairs'
import { outdoorSides, placedWalls, type Sides } from './storeys'
import type { Shape } from './types'
import { makeWall } from './walls'

export type { Piece, PieceRole, Shape } from './types'

/** Keeps the volumes of a building up to date. It works in a page, in a worker and in Node. */
export interface Shaper {
  /**
   * Without `changed`, makes every volume again. With the outputs that a change listed, makes only their volumes.
   * An opening is made with its wall. Gives what was made, and null for a shape that no longer exists.
   */
  update(project: Project, changed?: readonly OutputId[]): Map<Id, Shape | null>
  all(): ReadonlyMap<Id, Shape>
  dispose(): void
}

const SOLID = 'solid:'

/** What the volumes of one output were made from, beside the values that the core follows. */
interface Made {
  ids: Id[]
  traits: string
}

export async function createShaper(): Promise<Shaper> {
  const kit = await createKit()
  const shapes = new Map<Id, Shape>()
  /** By wall for the walls and their openings, by element for the others. */
  const made = new Map<Id, Made>()

  return {
    update(project, changed) {
      const elements = Object.values(project.elements)
      const openings = groupBy(elements.filter((element) => element.type === 'opening'), (opening) => opening.wall)
      const solids = new Map(elements.filter(isSolid).map((element) => [element.id, element]))
      const outdoors = once((storey: Id) => outdoorSides(project, storey))
      const walls = once((storey: Id) => placedWalls(project, storey))
      const sidesOf = (element: Solid) => (element.type === 'wall' && element.external ? outdoors(element.storey).get(element.id) : undefined)
      const site = siteOf(project)
      const around = once((room: Room) => aroundRoom(project, room, site))
      const tops = lazy(() => wallTops(Object.keys(project.storeys).flatMap(site.walls), site.plates()))
      const nearTo = (element: Solid) => (element.type === 'wall' ? tops().get(element.id)?.onTop : element.type === 'room' ? around(element) : undefined)
      const traits = once((element: Solid) => traitsOf(element, openings.get(element.id) ?? [], sidesOf(element), nearTo(element)))

      const due = new Set(changed?.flatMap((output) => (output.startsWith(SOLID) ? [output.slice(SOLID.length)] : [])) ?? [...made.keys(), ...solids.keys()])
      // The core counts every room of a storey where a wall changed. What is around a room says whether its linings do.
      if (changed) for (const id of due) if (solids.get(id)?.type === 'room') due.delete(id)
      for (const [id, element] of solids) if (made.get(id)?.traits !== traits(element)) due.add(id)
      for (const id of made.keys()) if (!solids.has(id)) due.add(id)

      const result = new Map<Id, Shape | null>()
      for (const id of due) for (const old of made.get(id)?.ids ?? []) result.set(old, null)
      for (const id of due) {
        const element = solids.get(id)
        made.delete(id)
        if (!element) continue
        const fresh = element.type === 'wall'
          ? makeWall(project, element, openings.get(id) ?? [], walls(element.storey).get(id)!, sidesOf(element), tops().get(id), kit)
          : [element.type === 'room' ? makeLining(element, around(element), kit) : makeOther(project, element, kit)]
        for (const shape of fresh) result.set(shape.id, shape)
        made.set(id, { ids: fresh.map((shape) => shape.id), traits: traits(element) })
      }
      for (const [id, shape] of result) {
        if (shape) shapes.set(id, shape)
        else shapes.delete(id)
      }
      return result
    },
    all: () => shapes,
    dispose() {
      shapes.clear()
      made.clear()
    },
  }
}

type Solid = Exclude<Element, { type: 'opening' }>

/** A room has no volume, but the finishes that were chosen for it have one. */
const isSolid = (element: Element): element is Solid =>
  element.type !== 'opening' && (element.type !== 'room' || Object.keys(element.finishes ?? {}).length > 0)

function makeOther(project: Project, element: Exclude<Solid, Wall | Room>, kit: Kit): Shape {
  switch (element.type) {
    case 'slab': case 'roof': return makeFloor(project, element, kit)
    case 'pillar': case 'lift': case 'footing': return makeBlock(project, element, kit)
    case 'stair': return makeStair(project, element, kit)
    case 'railing': return makeRailing(project, element, kit)
    case 'item': return makeItem(project, element)
  }
}

/**
 * What a shape shows that the core does not count as a change of its volume: its storey, which finish it has among
 * those that look the same, the side of a wall that other walls or a terrace leave outdoors, and what stands on a wall or
 * around a room.
 */
function traitsOf(element: Solid, openings: Opening[], sides: Sides | undefined, near: Polygon[] | Around | null | undefined): string {
  const own = (one: Solid | Opening) => [one.id, one.storey, 'finish' in one ? one.finish : undefined, 'finishes' in one ? one.finishes : undefined]
  return JSON.stringify([own(element), openings.map(own), sides, near])
}
