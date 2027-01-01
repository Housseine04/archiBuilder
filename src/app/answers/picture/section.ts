import { holderOf } from '../../../core/ends'
import { decimal } from '../../../core/french'
import { flatten } from '../../../core/path'
import { depthOf } from '../../../core/solids'
import type { Id, Path, Point, Project } from '../../../core/types'
import { find, heightOf, known, resolve } from '../../../core/values'
import { cross, dot, minus } from '../../../core/vectors'
import { placedWalls } from '../../../shapes/storeys'
import { levelText } from '../../number'
import { FRAME, PAPER } from '../constants'
import { arrowsOf, compared, frameAround, type Frame } from './frame'
import { middleOf, placesIn, type Measured } from './measured'
import { blank, type Dim, type Name, type Picture, type Shape, type Shapes, type Size } from './types'

/** An upright cut: through a place, along a direction of length 1. */
interface Cut {
  at: Point
  along: Point
}

/** Further than any building, in metres: a level goes all across. */
const FAR = 1000

/** Where a cut enters and leaves some rings, two by two. */
function spansOf(rings: readonly (readonly Point[])[], { at, along }: Cut): Array<readonly [number, number]> {
  const places = rings.flatMap((ring) => ring.flatMap((to, i): number[] => {
    const from = ring.at(i - 1)!
    const [a, b] = [cross(along, minus(from, at)), cross(along, minus(to, at))]
    if (a > 0 === b > 0) return []
    const part = a / (a - b)
    return [dot(along, minus([from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part], at))]
  })).sort((a, b) => a - b)
  return places.flatMap((place, i) => (i % 2 === 1 ? [[places[i - 1]!, place] as const] : []))
}

const box = ([from, to]: readonly [number, number], low: number, high: number): Point[] => [[from, low], [to, low], [to, high], [from, high]]

/** What the cut goes through, as far as its heights are known. */
function cutShapes(project: Project, cut: Cut, storeys: ReadonlySet<Id> | null): Shapes {
  const shapes = new Map<Id, Shape>()
  const add = (id: Id, rings: readonly (readonly Point[])[], low: number | undefined, high: number | undefined) => {
    const spans = low === undefined || high === undefined || high <= low ? [] : spansOf(rings, cut)
    if (spans.length > 0) shapes.set(id, { solid: spans.map((span) => box(span, low!, high!)), gaps: [], lines: [] })
  }
  const less = (a: number | undefined, b: number | undefined) => (a === undefined || b === undefined ? undefined : a - b)
  const outlines = ({ outline, holes = [] }: { outline: Path; holes?: Path[] }) => [outline, ...holes].map((path) => flatten(path, true))

  for (const { id, elevation } of Object.values(project.levels)) {
    const height = known(elevation)
    if (height !== undefined) shapes.set(id, { solid: [], gaps: [], lines: [[[-FAR, height], [FAR, height]]] })
  }
  for (const storey of Object.keys(project.storeys)) {
    if (storeys && !storeys.has(storey)) continue
    for (const [id, { shape }] of placedWalls(project, storey)) {
      const wall = find(project.elements, id)
      if (!shape.ok || wall?.type !== 'wall') continue
      const base = heightOf(project, wall.base)
      add(id, [shape.outline.outer, ...shape.outline.holes], base, heightOf(project, wall.top))
      if (base === undefined) continue
      for (const { id: opening, polygon, sill, head } of shape.openings) {
        const spans = spansOf([polygon.outer], cut)
        if (spans.length > 0) shapes.set(opening, { solid: [], gaps: spans.map((span) => box(span, base + sill, base + head)), lines: [], holder: id })
      }
    }
  }
  for (const element of Object.values(project.elements)) {
    if (storeys && !storeys.has(element.storey)) continue
    const { id } = element
    if (element.type === 'slab' || (element.type === 'roof' && Object.keys(element.slopes).length === 0)) {
      const top = heightOf(project, element.top)
      add(id, outlines(element), less(top, depthOf(project, element)), top)
    } else if (element.type === 'footing') add(id, outlines(element), less(heightOf(project, element.top), resolve(project, element.depth)), heightOf(project, element.top))
    else if (element.type === 'pillar' || element.type === 'lift') add(id, outlines(element), heightOf(project, element.base), heightOf(project, element.top))
    else if (element.type === 'railing') {
      const [base, tall] = [heightOf(project, element.base), resolve(project, element.height)]
      const places = base === undefined || tall === undefined ? [] : crossingsOf(flatten(element.path, false), cut)
      if (places.length > 0) shapes.set(id, { solid: [], gaps: [], lines: places.map((place) => [[place, base!], [place, base! + tall!]]) })
    }
  }
  return shapes
}

const crossingsOf = (points: readonly Point[], { at, along }: Cut): number[] => points.slice(1).flatMap((to, i) => {
  const from = points[i]!
  const [a, b] = [cross(along, minus(from, at)), cross(along, minus(to, at))]
  return a > 0 === b > 0 ? [] : [dot(along, minus([from[0] + ((to[0] - from[0]) * a) / (a - b), from[1] + ((to[1] - from[1]) * a) / (a - b)], at))]
})

/** Square to what is measured, and through it. Of heights between levels, across the middle of the building. */
function cutThrough(project: Project, { bounds }: Measured): { cut: Cut; holder: Id | undefined } | undefined {
  const holder = bounds.flatMap((bound) => (bound === 'zero' || bound.kind === 'level' ? [] : [holderOf(bound)]))
    .sort((a, b) => Number(find(project.elements, b)?.type === 'opening') - Number(find(project.elements, a)?.type === 'opening'))[0]
  const element = holder === undefined ? undefined : find(project.elements, holder)
  const middle = holder === undefined ? undefined : middleOf(project, holder)
  if (middle) return { holder, cut: { at: middle.at, along: [middle.direction[1], -middle.direction[0]] } }
  const points = (element ? [element] : Object.values(project.elements).filter(({ type }) => type === 'wall' || type === 'slab'))
    .flatMap((one) => ('outline' in one ? one.outline.points : 'path' in one ? one.path.points : []))
  if (points.length === 0) return undefined
  const [xs, ys] = [points.map(([x]) => x), points.map(([, y]) => y)]
  const [left, low, wide, deep] = [Math.min(...xs), Math.min(...ys), Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)]
  // Just beside the middle, where a wall often stands along the cut. A long footing is cut across.
  return { holder, cut: { at: [left + wide * 0.47, low + deep * 0.47], along: element && wide > deep ? [0, 1] : [1, 0] } }
}

/** A height, before and after an answer. Undefined when it cannot be drawn. */
export function sectionPicture(before: Project, after: Project | null, measured: Measured, asked: ReadonlySet<Id>, size: Size): Picture | undefined {
  const [was, is] = [placesIn(before, measured, 'up'), after ? placesIn(after, measured, 'up') : undefined]
  const now = is ?? was
  const shown = cutThrough(after ?? before, measured)
  if (!now || (after && !is) || !shown) return undefined
  const { cut, holder } = shown
  const storeys = holder === undefined ? null : storeysAround(before, find(before.elements, holder)!.storey)
  const shapes = cutShapes(before, cut, storeys)
  const next = after && cutShapes(after, cut, storeys)
  if (holder !== undefined && !(next ?? shapes).has(holder)) return undefined
  const frame = frameFor(before, [...now, ...(was ?? [])], holder, [...(next ?? shapes)], size)

  const picture: Picture = { ...blank(size), ...compared(shapes, next, asked, frame) }
  // Beside the wall that is cut, or in the first room of the building.
  const own = holder === undefined ? undefined : (next ?? shapes).get(holder)
  const right = Math.max(...[...(own?.solid ?? []), ...(own?.gaps ?? [])].flat().map((point) => frame.on(point)[0]), holder === undefined ? PAPER.names + 1.5 * PAPER.dim : size.width / 2)
  const x = Math.min(size.width - 2 * PAPER.aside - PAPER.text, right + PAPER.dim)
  const spot = (height: number, aside = 0): Point => [x + aside, frame.on([0, height])[1]]
  picture.dims = now.slice(1).map((to, i): Dim => ({ from: spot(now[i]!), to: spot(to), text: decimal(Math.abs(to - now[i]!)), feet: [] }))
  picture.arrows = is && was ? arrowsOf(was, is, (height) => spot(height, 2 * PAPER.aside)) : []
  picture.names = levelNames(before, after ?? before, measured, frame, size)
  return picture
}

function storeysAround(project: Project, storey: Id): ReadonlySet<Id> {
  const order = find(project.storeys, storey)?.order ?? 0
  return new Set(Object.values(project.storeys).flatMap((one) => (Math.abs(one.order - order) <= 1 ? [one.id] : [])))
}

/** Around what is measured, with the floor and the ceiling of an opening. A whole building is shown from its left side. */
function frameFor(project: Project, heights: readonly number[], holder: Id | undefined, shapes: ReadonlyArray<[Id, Shape]>, size: Size): Frame {
  const element = holder === undefined ? undefined : find(project.elements, holder)
  const wall = element?.type === 'opening' ? find(project.elements, element.wall) : undefined
  const ends = wall?.type === 'wall' ? [heightOf(project, wall.base), heightOf(project, wall.top)].filter((height) => height !== undefined) : []
  const all = [...heights, ...ends]
  const [low, high] = [Math.min(...all), Math.max(...all)]
  const tall = Math.max((high - low) * (1 + FRAME.edge), FRAME.upright)
  const middle = (low + high) / 2
  if (holder !== undefined) return frameAround([0, middle], [1, tall], size)
  const scale = size.height / tall
  const left = Math.min(...shapes.flatMap(([, { solid }]) => solid.flat().map(([x]) => x)), FAR)
  const wide = (size.width - PAPER.names) / scale
  return frameAround([(left === FAR ? 0 : left) + wide / 2 - 0.4, middle], [wide, tall], size, PAPER.names)
}

/** The levels beside their lines. Those of the question first, and the others where there is room. */
function levelNames(before: Project, after: Project, { bounds }: Measured, { on }: Frame, { height }: Size): Name[] {
  const asked = new Set(bounds.flatMap((bound) => (bound === 'zero' || bound.kind !== 'level' ? [] : [bound.level])))
  const names: Name[] = []
  for (const { id, name, elevation } of Object.values(after.levels).sort((a, b) => Number(asked.has(b.id)) - Number(asked.has(a.id)))) {
    const at = known(elevation)
    if (at === undefined) continue
    const y = on([0, at])[1] - 5
    if (y < PAPER.label || y > height || names.some((other) => Math.abs(other.at[1] - y) < 2 * PAPER.label)) continue
    names.push({ at: [8, y], text: `${name} ${levelText(at)}`, anchor: 'start', tone: known(find(before.levels, id)?.elevation) === at ? 'quiet' : 'new' })
  }
  return names
}
