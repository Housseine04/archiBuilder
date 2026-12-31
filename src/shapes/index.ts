import type { Element, Id, Opening, OutputId, Project, Wall } from '../core/types'
import { groupBy } from '../core/values'
import { makeBlock, makeFloor } from './blocks'
import { makeItem } from './items'
import { createKit, type Kit } from './kit'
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
      const traits = (element: Solid) => traitsOf(element, openings.get(element.id) ?? [], sidesOf(element))

      const due = new Set(changed?.flatMap((output) => (output.startsWith(SOLID) ? [output.slice(SOLID.length)] : [])) ?? [...made.keys(), ...solids.keys()])
      for (const [id, one] of made) {
        const element = solids.get(id)
        if (!element || one.traits !== traits(element)) due.add(id)
      }

      const result = new Map<Id, Shape | null>()
      for (const id of due) for (const old of made.get(id)?.ids ?? []) result.set(old, null)
      for (const id of due) {
        const element = solids.get(id)
        made.delete(id)
        if (!element) continue
        const fresh = element.type === 'wall'
          ? makeWall(project, element, openings.get(id) ?? [], walls(element.storey).get(id)!, sidesOf(element), kit)
          : [makeOther(project, element, kit)]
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

type Solid = Exclude<Element, { type: 'opening' | 'room' }>

const isSolid = (element: Element): element is Solid => element.type !== 'opening' && element.type !== 'room'

function makeOther(project: Project, element: Exclude<Solid, Wall>, kit: Kit): Shape {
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
 * those that look the same, and the side of a wall that other walls or a terrace leave outdoors.
 */
function traitsOf(element: Solid, openings: Opening[], sides: Sides | undefined): string {
  const own = (one: Solid | Opening) => [one.id, one.storey, 'finish' in one ? one.finish : undefined]
  return JSON.stringify([own(element), openings.map(own), sides])
}

/** Works out each answer the first time it is asked for. */
function once<K, T>(answer: (key: K) => T): (key: K) => T {
  const known = new Map<K, T>()
  return (key) => {
    const value = known.get(key) ?? answer(key)
    known.set(key, value)
    return value
  }
}
