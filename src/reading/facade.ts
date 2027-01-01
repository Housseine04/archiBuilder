import type { Command, Element, Opening, Point, Project } from '../core/types'
import { find, heightOf, known } from '../core/values'
import { dot, ofAngle } from '../edit/plane'
import { pointAt } from '../plan'
import type { Note, Of, Step, Thing } from './types'
import { measured, said, withFound, written, type Said, type Source } from './values'
import type { Upright } from './upright'

/** How far apart the middle of an opening may be on a plan and on a façade, in metres. */
const SAME = 0.3
/** A wall that is seen more sideways than this hides its openings. */
const FACING = 0.3
/** One opening may be at the right place by chance. */
const ENOUGH = 2

interface Seen {
  opening: Opening
  /** From left to right for who looks at the façade. */
  along: number
  /** Of its wall, which can go through several storeys. Without a known top, up to the next level. */
  base: number
  top: number
}

/** The sills and heights of the openings of the plans, from a façade. Nothing that is known changes: another figure is kept beside it. */
export function facadeSteps(project: Project, source: Source, upright: Upright, towards: number, things: readonly Thing[]): { steps: Step[]; notes: Note[] } {
  const drawn = things.flatMap((thing) => (thing.kind === 'opening' && !thing.wall ? [placed(thing, upright)] : []))
  if (drawn.length === 0) return { steps: [], notes: [] }
  const seen = facing(project, towards)
  const isAt = (one: Seen, other: typeof drawn[number], shift: number) =>
    Math.abs(one.along - other.along - shift) <= SAME && other.bottom >= one.base - SAME && other.bottom < one.top
  const shifts = drawn.flatMap((other) => seen.map((one) => one.along - other.along))
  const matches = (shift: number) => drawn.flatMap((other) => {
    const one = seen.filter((each) => isAt(each, other, shift)).sort((a, b) => Math.abs(a.along - other.along - shift) - Math.abs(b.along - other.along - shift))[0]
    return one ? [{ one, other, gap: Math.abs(one.along - other.along - shift) }] : []
  })
  const best = shifts.map(matches).sort((a, b) => b.length - a.length || sum(a) - sum(b))[0] ?? []
  if (best.length < ENOUGH) {
    return { steps: [], notes: [{ sheet: source.sheet, at: null, text: "Les ouvertures de cette façade ne correspondent pas encore à celles des plans. Lisez d'abord les plans." }] }
  }
  return {
    notes: [],
    steps: best.flatMap(({ one: { opening, base }, other: { thing, top, bottom } }) => {
      const set = (field: 'height' | 'sill', figure: Said, drawnLength: number): Command[] => {
        const param = opening[field]
        // Where it follows a level, its own figure does not count.
        if (!('status' in param) || opening[field === 'sill' ? 'sillAt' : 'headAt'] || drawnLength < -source.place.precision) return []
        const length = Math.max(0, drawnLength)
        const to = withFound(param, figure.text ? written(source, figure, thing.at, thing.certainty, length) : measured(source, length, thing.at, thing.certainty), source)
        return to ? [{ do: 'set', in: 'elements', id: opening.id, field: [field], to }] : []
      }
      const commands = [...set('height', said(thing, 'height'), top - bottom), ...set('sill', said(thing, 'sill'), bottom - base)]
      return commands.length > 0 ? [{ thing: thing.id, commands }] : []
    }),
  }
}

const sum = (matches: ReadonlyArray<{ gap: number }>) => matches.reduce((total, { gap }) => total + gap, 0)

function placed(thing: Of<'opening'>, { elevation, along }: Upright) {
  const [[x, y], [u, v]] = thing.ends
  return { thing, along: (along(x) + along(u)) / 2, top: elevation(Math.min(y, v)), bottom: elevation(Math.max(y, v)) }
}

function facing(project: Project, towards: number): Seen[] {
  const sight = ofAngle(towards)
  const right: Point = [sight[1], -sight[0]]
  return Object.values(project.elements).flatMap((element: Element): Seen[] => {
    if (element.type !== 'opening') return []
    const wall = find(project.elements, element.wall)
    if (wall?.type !== 'wall' || !wall.external) return []
    const [position, width, base] = [element.position, element.width].map((param) => ('status' in param ? known(param) : undefined)).concat(heightOf(project, wall.base))
    if (position === undefined || width === undefined || base === undefined) return []
    const { at, direction } = pointAt(wall.path, position + width / 2)
    // Façades go round with the inside on their left.
    const outside: Point = [direction[1], -direction[0]]
    return -dot(outside, sight) > FACING ? [{ opening: element, along: dot(at, right), base, top: heightOf(project, wall.top) ?? levelOver(project, base) }] : []
  })
}

const levelOver = (project: Project, base: number) =>
  Math.min(...Object.values(project.levels).flatMap(({ id }) => heightOf(project, { level: id }) ?? []).filter((height) => height > base + SAME))
