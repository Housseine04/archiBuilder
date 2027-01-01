import { capital, elementName, elementNames, of } from '../core/french'
import type { Id, Opening, Project, Wall } from '../core/types'
import { find } from '../core/values'
import { flatten } from '../plan'
import { makeCoping, type WallTop } from './coping'
import type { Kit } from './kit'
import { makeOpening, readOpening } from './openings'
import { flat, missingValues, readingOf, shapeOf } from './reading'
import type { PlacedWall, Sides } from './storeys'
import type { Piece, Shape } from './types'

/** A wall and its openings. `outdoors` is given for an external wall, `wallTop` for one that may need a coping. */
export function makeWall(
  project: Project, wall: Wall, openings: Opening[], { shape, offsets }: PlacedWall, outdoors: Sides | undefined, wallTop: WallTop | undefined, kit: Kit,
): Shape[] {
  const read = readingOf(project)
  const base = read.height(wall.base, 'le décalage de son bas')
  const top = read.height(wall.top, 'le décalage de son haut')
  read.thicknesses(find(project.assemblies, wall.assembly))
  const reason = read.unknown.length > 0 ? missingValues(read.unknown)
    : !shape.ok ? "son tracé ou son épaisseur est nul"
    : top - base < 1e-6 ? "son haut n'est pas au-dessus de son bas"
    : undefined

  if (reason !== undefined || !shape.ok) {
    // Without a thickness, the line that the wall follows is all that is known: there and back.
    const line = flatten(wall.path, false)
    const outline = shape.ok ? shape.outline : { outer: [...line, ...line.slice(1, -1).reverse()], holes: [] }
    const places = new Map(shape.ok ? [...shape.openings, ...shape.incomplete].map(({ id, polygon }) => [id, polygon]) : [])
    return [flat(project, wall, reason!, outline, base), ...openings.map((opening) => {
      const { sill, unknown } = readOpening(project, opening)
      const why = unknown.length > 0 ? missingValues(unknown) : `${elementName(project, wall)} n'en a pas`
      return flat(project, opening, why, places.get(opening.id) ?? null, base + sill)
    })]
  }

  const filled = shape.layers.filter(({ layer }) => layer.role !== 'cavity')
  const finishes = finishesOf(wall, filled.map(({ layer }) => layer.material), outdoors)
  const volumes = kit.carveEach(
    filled.map(({ polygon }) => ({ polygons: [polygon], low: base, high: top })),
    shape.openings.map(({ polygon, sill, head }) => ({ polygons: [polygon], low: base + sill, high: base + head })),
  )
  const made = shapeOf(wall, [...filled.map(({ layer }, i): Piece | null => {
    const volume = volumes[i]!
    return volume && { role: 'layer', finish: finishes[i] ?? null, layer: layer.role, ...volume }
  }), wallTop ? makeCoping(wallTop, kit) : null])
  const waiting = openings.flatMap((opening) => readOpening(project, opening, (name) => `${name} ${of(elementName(project, opening))}`).unknown)
  if (waiting.length > 0) made.incomplete.push(`${capital(elementName(project, wall))} n'est pas encore percé partout : ${missingValues(waiting)}.`)
  const outside = openings.filter((opening) => readOpening(project, opening).unknown.length === 0 && !shape.openings.some(({ id }) => id === opening.id))
  if (outside.length > 0) made.incomplete.push(`${capital(elementName(project, wall))} n'est pas percé pour ce qui en dépasse : ${elementNames(project, outside)}.`)

  const layers = find(project.assemblies, wall.assembly)!.layers
  return [made, ...openings.map((opening) => makeOpening(project, opening, { wall, base, offsets, layers, shape }, kit))]
}

/** The finish of the wall covers its outermost layer outdoors, and both faces of a wall that has no such side. */
function finishesOf(wall: Wall, materials: Array<Id | undefined>, outdoors: Sides | undefined): Array<Id | undefined> {
  if (wall.finish === undefined || materials.length === 0) return materials
  const { left, right } = outdoors && outdoors.left !== outdoors.right ? outdoors : { left: true, right: true }
  const finishes = [...materials]
  if (left) finishes[0] = wall.finish
  if (right) finishes[finishes.length - 1] = wall.finish
  return finishes
}
