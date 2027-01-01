import { capital, elementName, elementNames, of } from '../core/french'
import type { Id, Opening, Project, Wall } from '../core/types'
import { find, heightOf, resolve } from '../core/values'
import { flatten } from '../plan'
import { makeCoping, type WallTop } from './coping'
import type { Block, Cutter, Kit } from './kit'
import { ledgeBlocks, makeOpening, readOpening, type Around } from './openings'
import { partsOfWall, type WallPart } from './parts'
import { flat, missingValues, readingOf, shapeOf } from './reading'
import type { PlacedWall, Sides } from './storeys'
import { ribbon } from './ribbon'
import type { Piece, Shape } from './types'

/** What is cut goes this far past the surfaces that it goes through. In metres. */
const THROUGH = 0.01

/** A wall and its openings. `outdoors` is given for an external wall, `wallTops` are those that may need a coping, and `over` the floors in which it must not show. */
export function makeWall(
  project: Project, wall: Wall, openings: Opening[], { shape }: PlacedWall, outdoors: Sides | undefined, wallTops: readonly WallTop[], over: readonly Block[], kit: Kit,
): Shape[] {
  const read = readingOf(project)
  const base = read.height(wall.base, 'le décalage de son bas')
  const top = read.height(wall.top, 'le décalage de son haut')
  read.thicknesses(find(project.assemblies, wall.assembly))
  const reason = read.unknown.length > 0 ? missingValues(read.unknown)
    : !shape.ok ? "son tracé ou son épaisseur est nul"
    : top - base < 1e-6 ? "son haut n'est pas au-dessus de son bas"
    : undefined

  const parts = shape.ok && reason === undefined ? partsOfWall(project, wall, shape) : null
  if (!shape.ok || !parts) {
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

  const around = { wall, parts, shape }
  const made = shapeOf(wall, [
    ...parts.parts.flatMap((part) => layersOf(project, wall, part, [
      ...part.openings.map(({ polygon, sill, head }): Block => ({ polygons: [polygon], low: base + sill, high: base + head })),
      ...openings.flatMap((opening) => ledgeBlocks(project, opening, around)),
      ...over,
    ], outdoors, kit)),
    capOf(project, around, kit),
    ...wallTops.map((wallTop) => makeCoping(wallTop, kit)),
  ])
  made.incomplete.push(...lackingAbove(project, around))
  const waiting = openings.flatMap((opening) => readOpening(project, opening, (name) => `${name} ${of(elementName(project, opening))}`).unknown)
  if (waiting.length > 0) made.incomplete.push(`${capital(elementName(project, wall))} n'est pas encore percé partout : ${missingValues(waiting)}.`)
  const outside = openings.filter((opening) => readOpening(project, opening).unknown.length === 0 && !shape.openings.some(({ id }) => id === opening.id))
  if (outside.length > 0) made.incomplete.push(`${capital(elementName(project, wall))} n'est pas percé pour ce qui en dépasse : ${elementNames(project, outside)}.`)

  return [made, ...openings.map((opening) => makeOpening(project, opening, around, kit))]
}

function layersOf(project: Project, wall: Wall, { layers, low, high }: WallPart, taken: readonly Cutter[], outdoors: Sides | undefined, kit: Kit): Array<Piece | null> {
  const filled = layers.filter(({ layer }) => layer.role !== 'cavity')
  const finishes = finishesOf(wall, filled.map(({ layer }) => layer.material), outdoors)
  const volumes = kit.carveEach(filled.map(({ polygon }) => ({ polygons: [polygon], low, high })), taken)
  return filled.map(({ layer }, i): Piece | null => {
    const volume = volumes[i]!
    return volume && { role: 'layer', finish: finishes[i] ?? null, layer: layer.role, ...volume }
  })
}

/** What covers a wall. It stops at an opening that goes up to the top. */
function capOf(project: Project, { wall: { path, cap: own }, parts: { base, parts, cap } }: Around, kit: Kit): Piece | null {
  if (!own || !cap) return null
  const { offsets, openings } = parts.at(-1)!
  const past = (side: 'left' | 'right') => THROUGH + Math.max(0, (own[side] && resolve(project, own[side])) ?? 0)
  const volume = kit.carve({ polygons: [cap.outline], low: cap.low, high: cap.high }, openings.filter(({ head }) => base + head > cap.low).map(({ from, to, lean, sill, head }) => {
    const through = ribbon(path, from, to, offsets[0]! + past('left'), offsets.at(-1)! - past('right'), lean)
    return { polygons: through ? [through] : [], low: base + sill, high: base + head + THROUGH }
  }))
  return volume && { role: 'layer', finish: own.finish ?? null, layer: 'finish', ...volume }
}

/** What cannot be shown yet of the top of a wall. */
function lackingAbove(project: Project, { wall, parts: { base } }: Around): string[] {
  const { cap, upper } = wall
  const name = capital(elementName(project, wall))
  const read = readingOf(project)
  const from = upper && read.height(upper.from, 'le décalage du bas de sa partie haute')
  if (upper) read.thicknesses(find(project.assemblies, upper.assembly))
  if (cap) {
    read.value(cap.thickness, "l'épaisseur de sa couvertine")
    for (const side of [cap.left, cap.right]) if (side) read.value(side, 'le débord de sa couvertine')
  }
  const isAway = from !== undefined && (from <= base || from >= heightOf(project, wall.top)!)
  return [
    ...(read.unknown.length > 0 ? [`${name} n'est pas encore complet en haut : ${missingValues([...new Set(read.unknown)])}.`] : []),
    ...(isAway ? [`${name} n'a pas de partie haute : elle ne commence pas entre son bas et son haut.`] : []),
  ]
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
