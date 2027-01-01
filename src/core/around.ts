import { choice, fail, filled, identifier, isObject, LIMITS, list, number, object, point, positive, value } from './check'
import type { Check } from './check'
import { byName } from './croquis'
import { grouped } from './french'
import { sidesCross } from './geometry'
import type { Correction, Field, Point, SiteOutline } from './types'

/** Limits of what the architect changes in the surroundings. Nothing beyond them is kept, not even to be corrected: nobody types these. */
export const SITE = {
  /** In metres from the middle of the maps. They are asked 300 m around it, and one of their buildings can go on beyond. */
  reach: LIMITS.distance,
  /** Corners of one building, with all its parts and holes. */
  corners: LIMITS.points,
  /** Corners of all the outlines that the architect drew or redrew. */
  allCorners: 3000,
  /** Buildings and trees that the architect added. */
  own: LIMITS.count,
  /** How their names begin. No name of the maps does. */
  prefix: 'a-',
} as const

/** In metres. Outlines are kept to the centimetre. */
const SAME_POINT = 1e-4

type Ring = readonly Point[]

const twiceArea = (ring: Ring) => ring.reduce((sum, [x, y], i) => {
  const [u, v] = ring[(i + 1) % ring.length]!
  return sum + x * v - u * y
}, 0)

const isIn = (ring: Ring, [x, y]: Point) => ring.reduce((inside, [ax, ay], i) => {
  const [bx, by] = ring[(i + 1) % ring.length]!
  return (ay > y) !== (by > y) && x < ax + ((y - ay) * (bx - ax)) / (by - ay) ? !inside : inside
}, false)

/**
 * Why parts and holes are not the outline of a building, in the words of the checks, or undefined when they are.
 * Each part runs anticlockwise and its holes clockwise, as everything that reads an outline expects.
 */
export function outlineProblem(outline: SiteOutline): string | undefined {
  const rings = outline.flatMap(({ outer, holes }) => [outer, ...holes])
  if (rings.length === 0 || rings.some((ring) => ring.length < 3)) return 'il faut au moins 3 angles'
  if (rings.reduce((sum, ring) => sum + ring.length, 0) > SITE.corners) return `il faut ${SITE.corners} angles au plus`
  const isDouble = (ring: Ring) => ring.some(([x, y], i) => Math.hypot(x - ring.at(i - 1)![0], y - ring.at(i - 1)![1]) < SAME_POINT)
  if (rings.some(isDouble)) return 'deux angles qui se suivent sont confondus'
  if (crosses(rings)) return 'il se croise lui-même'
  if (isTwice(rings)) return 'une partie ou une cour y est deux fois'
  for (const { outer, holes } of outline) {
    const sizes = [twiceArea(outer), ...holes.map((hole) => -twiceArea(hole))]
    // Nor does a building that its courtyards take whole.
    if ([...sizes, sizes.reduce((left, size, i) => (i === 0 ? size : left - size), 0)].some((size) => Math.abs(size) < 2 * SAME_POINT ** 2)) return "il n'entoure aucune surface"
    if (sizes.some((size) => size < 0)) return 'il tourne dans le mauvais sens'
    if (holes.some((hole) => probesOf(hole).some((at) => !isIn(outer, at) && !isOn(outer, at)))) return 'une cour sort du bâtiment'
    if (holes.some((hole, i) => holes.some((other, j) => i !== j && probesOf(hole).some((at) => isWellIn(other, at))))) return 'une cour est dans une autre'
  }
  // One that stands in a courtyard of another does not lie in it.
  const isInPart = (at: Point, { outer, holes }: SiteOutline[number]) => isWellIn(outer, at) && !holes.some((hole) => isIn(hole, at) || isOn(hole, at))
  if (outline.some(({ outer }, i) => outline.some((other, j) => i !== j && probesOf(outer).some((at) => isInPart(at, other))))) return 'une partie est dans une autre'
  return rings.some(turnsBack) ? 'il revient sur lui-même' : undefined
}

/** In metres: far enough from a line to be beside it, and less than anything that is drawn. */
const BESIDE = 1e-3

/**
 * Places that tell whether a ring lies over another: its corners, the middle of its sides, and a place just inside each side.
 * No side crosses another, so that two rings which only touch still have one of these well in the other when they cover the same ground,
 * in part, whole, or as the same ring twice with a corner more.
 */
function probesOf(ring: Ring): Point[] {
  const turn = Math.sign(twiceArea(ring))
  return ring.flatMap(([x, y], i) => {
    const [u, v] = ring[(i + 1) % ring.length]!
    const long = Math.hypot(u - x, v - y)
    const middle: Point = [(x + u) / 2, (y + v) / 2]
    const inside: Point = [middle[0] - ((v - y) / long) * BESIDE * turn, middle[1] + ((u - x) / long) * BESIDE * turn]
    // A corner sharper than that has no room there.
    return [[x, y], middle, ...(isIn(ring, inside) ? [inside] : [])]
  })
}

/** Whether two sides cross, of one ring or of two. Most are far from each other, which is seen at once. */
function crosses(rings: readonly Ring[]): boolean {
  const sides = rings.flatMap((ring) => ring.map((from, i) => {
    const to = ring[(i + 1) % ring.length]!
    return { from, to, minX: Math.min(from[0], to[0]), maxX: Math.max(from[0], to[0]), minY: Math.min(from[1], to[1]), maxY: Math.max(from[1], to[1]) }
  }))
  for (const [i, a] of sides.entries()) {
    for (let j = i + 1; j < sides.length; j++) {
      const b = sides[j]!
      if (a.minX <= b.maxX && b.minX <= a.maxX && a.minY <= b.maxY && b.minY <= a.maxY && sidesCross(a, b)) return true
    }
  }
  return false
}

const isOn = (ring: Ring, [x, y]: Point) => ring.some((from, i) => {
  const to = ring[(i + 1) % ring.length]!
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]]
  const along = Math.min(Math.max(((x - from[0]) * dx + (y - from[1]) * dy) / (dx * dx + dy * dy), 0), 1)
  return Math.hypot(x - from[0] - dx * along, y - from[1] - dy * along) < SAME_POINT
})

/** Whether a place lies in a ring and not on its line: two parts may share a wall. */
const isWellIn = (ring: Ring, at: Point) => isIn(ring, at) && !isOn(ring, at)

/** Whether two rings have the same corners: a part or a courtyard that is there twice. */
const isTwice = (rings: readonly Ring[]) => new Set(rings.map((ring) => ring.map(([x, y]) => `${x} ${y}`).sort().join())).size < rings.length

/** Whether a side runs back along the one before it, which leaves a wall without a building. */
const turnsBack = (ring: Ring) => ring.some(([x, y], i) => {
  const [[ax, ay], [cx, cy]] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!]
  const [ux, uy, vx, vy] = [x - ax, y - ay, cx - x, cy - y]
  return ux * vx + uy * vy < 0 && Math.abs(ux * vy - uy * vx) < SAME_POINT * Math.hypot(ux, uy)
})

/** A place in the axes of the extract. */
const isPlace = (data: unknown): data is Point => Array.isArray(data) && data.length === 2 && data.every((one) => typeof one === 'number' && Math.abs(one) <= SITE.reach)
const TOO_FAR = `il faut un lieu à ${grouped(SITE.reach)} m au plus du milieu des cartes`
const place: Check = (data, at) => (isPlace(data) ? undefined : fail(at, TOO_FAR))

const isRing = (data: unknown): data is unknown[] => Array.isArray(data)

/** Counts before it looks: comparing every side with the others takes long, so that an outline without end is refused first. */
const outlineWithin = (room: { corners: number }): Check => (data, at) => {
  if (!Array.isArray(data)) return fail(at, 'il faut une liste')
  let corners = 0
  for (const part of data) {
    if (!isObject(part) || Object.keys(part).some((key) => key !== 'outer' && key !== 'holes') || !isRing(part.outer) || !isRing(part.holes) || !part.holes.every(isRing)) {
      return fail(at, 'il faut le contour de chaque partie, et ses cours')
    }
    corners += [part.outer, ...part.holes].reduce((sum, ring) => sum + ring.length, 0)
    if (corners > SITE.corners) return fail(at, `il faut ${SITE.corners} angles au plus`)
  }
  room.corners -= corners
  if (room.corners < 0) return fail(at, `les contours donnés ont trop d'angles : il en faut ${grouped(SITE.allCorners)} au plus`)
  if (!data.every(({ outer, holes }: { outer: unknown[]; holes: unknown[][] }) => [outer, ...holes].every((ring) => ring.every(isPlace)))) return fail(at, TOO_FAR)
  const problem = outlineProblem(data as SiteOutline)
  return problem && fail(at, problem)
}

const height = positive(LIMITS.distance)
/** Of what is new, nothing beyond the limit is kept, not even to be corrected: the server only refuses a problem. */
const ownHeight: Check = (data, at, found) => number((value) => value > 0, 'il faut une valeur supérieure à zéro')(data, at, found)
  ?? ((data as number) > LIMITS.distance ? fail(at, `il faut ${grouped(LIMITS.distance)} au plus`) : undefined)
const shift: Check = (data, at, found) => place(data, at, found) ?? ((data as Point).every((one) => one === 0) ? fail(at, 'il faut un déplacement') : undefined)

/** The real neighbourhood: where the building lies in it, and what the architect decided about it. */
export const around: Check = (data, at, found) => {
  const outline = outlineWithin({ corners: SITE.allCorners })
  const correction: Check = (one, where, inside) => {
    // What the architect added has no map to differ from: it is changed itself, and removed instead of hidden.
    if (String(where.at(-1)).startsWith(SITE.prefix)) return fail(where, 'une correction est pour un voisin ou un arbre de la carte')
    const problem = object({}, { hidden: choice(true), height, outline, moved: shift })(one, where, inside)
    if (problem) return problem
    const { outline: redrawn, moved, ...rest } = one as Correction
    // No gesture gives both: two devices did, each from what it saw.
    if (redrawn && moved) return 'ce voisin est à la fois redessiné et déplacé, ce que deux appareils font en le changeant au même moment : refaites votre geste'
    return redrawn || moved || Object.values(rest).some((part) => part !== undefined) ? undefined : fail(where, 'il faut dire ce qui change')
  }
  const added: Check = (one, where, inside) => object(isObject(one) && Object.hasOwn(one, 'at') ? { at: place } : { outline }, { height: ownHeight })(one, where, inside)
  const own: Check = (all, where, inside) => {
    const names = isObject(all) ? Object.keys(all) : []
    if (names.length > SITE.own) return fail(where, `il en faut ${SITE.own} au plus`)
    const other = names.find((name) => !name.startsWith(SITE.prefix))
    return other === undefined ? byName(added)(all, where, inside) : fail([...where, other], 'identifiant non valable')
  }
  return object({
    extract: identifier,
    at: point,
    zero: value('altitude'),
    heights: object({ storey: value('size'), building: value('size'), tree: value('size') }),
    corrections: byName(correction),
    credits: list(object({ text: filled, link: filled }), 0, '', LIMITS.layers),
  }, { own })(data, at, found)
}

/**
 * The settings with one part of a correction, or one building or tree of the architect, written alone: a device that changes the height of a neighbour
 * and another that redraws it both keep theirs, in whatever order they arrive. What is not there yet is made for it, and a correction or a list
 * that says nothing any more goes. Undefined when the field is not one of these.
 */
export function withPart(settings: unknown, field: Field, to: unknown, write: (target: unknown, field: Field, to: unknown) => unknown): unknown {
  const [first, list, name, ...part] = field
  const around = isObject(settings) ? settings.around : undefined
  const isPart = list === 'corrections' && part.length === 1
  if (first !== 'around' || !isObject(around) || typeof name !== 'string' || !(isPart || (list === 'own' && part.length === 0))) return undefined
  const all = around[list] ?? {}
  if (!isObject(all)) return undefined
  const one = isPart ? write(Object.hasOwn(all, name) ? all[name] : {}, part, to) : to
  const others = write(all, [name], isPart && isObject(one) && Object.keys(one).length === 0 ? undefined : one)
  return write(settings, ['around', list], !isPart && isObject(others) && Object.keys(others).length === 0 ? undefined : others)
}

/** Why a part of a building or a tree of the architect cannot be written: it is not there any more. Undefined for every other field. */
export function goneProblem(settings: unknown, field: Field): string | undefined {
  const [first, list, name, ...part] = field
  if (first !== 'around' || list !== 'own' || typeof name !== 'string' || part.length === 0) return undefined
  const own = isObject(settings) && isObject(settings.around) ? settings.around.own : undefined
  return isObject(own) && Object.hasOwn(own, name) ? undefined : "Ce bâtiment ou cet arbre ajouté n'existe plus : il a été supprimé entre-temps."
}
