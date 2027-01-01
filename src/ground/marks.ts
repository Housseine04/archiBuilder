import { metres, of, quoted } from '../core/french'
import { flatten, segmentsOf } from '../core/path'
import type { Id, Point, Project, Question } from '../core/types'
import { clean, known } from '../core/values'
import { region, partsOf } from '../draw/region'
import { area, contains, type Polygon } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { ARC_GAP, STEP } from './constants'
import { triangulate, turnOf } from './triangles'
import type { Ground, GroundQuestion, LandHeight, LandMark, Place, Sea } from './types'

/** Two heights given for one place may differ by this much, as two written figures may. */
const WRITTEN_GAP = 0.01

interface Edge {
  a: Place
  b: Place
  mark: LandMark
}

export interface Given {
  places: Place[]
  /** Lines that are edges of the land, as places. */
  lines: Array<readonly [number, number]>
  questions: GroundQuestion[]
  contradictions: string[]
}

/** Every known height of the land, with the lines along which it changes its slope. */
export function readMarks(ground: Ground, sea: Sea): Given {
  const zero = known(sea.zero)
  const questions = new Map<Id, GroundQuestion>()
  const contradictions = new Set<string>()
  const ask = (question: GroundQuestion) => questions.set(question.id, question)
  const isSame = (mark: LandMark, a: number, b: number, other: LandMark) => {
    if (Math.abs(a - b) <= WRITTEN_GAP + 1e-6) return
    contradictions.add(`Le terrain a deux hauteurs au même endroit : ${metres(a)} pour ${nameOf(mark)} et ${metres(b)} pour ${nameOf(other)}. Corrigez l'une des deux.`)
  }

  const heightOf = (mark: LandMark, height: LandHeight, field: 'height' | 'end'): number | undefined => {
    const value = known(height.value)
    if (value === undefined) ask({ id: `ground:${mark.id}:${field}`, text: askHeight(mark, height, field), in: { mark: mark.id, field }, candidates: [] })
    if (height.above === 'zero' || value === undefined) return value
    return zero === undefined ? undefined : clean(value - zero)
  }
  const isFromSea = sea.relief !== undefined || ground.marks.some((mark) =>
    mark.height.above === 'sea' || (mark.kind === 'line' && mark.end?.above === 'sea'))
  if (isFromSea && zero === undefined) {
    ask({ id: 'ground:zero', text: 'À quelle altitude se trouve le niveau 0,00, en mètres au-dessus de la mer ?', in: 'zero', candidates: zeroFrom(ground, sea) })
  }

  const flats = flatAreas(ground.marks, heightOf, isSame)
  const edges = ground.marks.flatMap((mark): Edge[] => {
    if (mark.kind !== 'line') return []
    const from = heightOf(mark, mark.height, 'height')
    const to = mark.end ? heightOf(mark, mark.end, 'end') : from
    return from === undefined || to === undefined ? [] : outsideFlats(mark, flats, from, to, isSame)
  })

  const places: Place[] = []
  const owners: LandMark[] = []
  const placeOf = (place: Place, mark: LandMark): number => {
    const near = places.findIndex(([x, y]) => Math.hypot(x - place[0], y - place[1]) < STEP / 2)
    if (near < 0) {
      owners.push(mark)
      return places.push(place) - 1
    }
    isSame(owners[near]!, places[near]![2], place[2], mark)
    return near
  }
  const lines = [
    ...flats.flatMap(({ mark, height, areas }) => areas.flatMap(({ outer, holes }) => [outer, ...holes]).flatMap((ring) => {
      const corners = ring.map(([x, y]) => placeOf([x, y, height], mark))
      return corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]!] as const)
    })),
    ...cutWhereTheyMeet(edges, isSame).map(({ a, b, mark }) => [placeOf(a, mark), placeOf(b, mark)] as const),
  ].filter(([a, b]) => a !== b)

  for (const mark of ground.marks) {
    if (mark.kind !== 'point') continue
    const height = heightOf(mark, mark.height, 'height')
    if (height === undefined) continue
    const around = flats.find(({ areas }) => areas.some((one) => contains(one, mark.at)))
    if (around) isSame(around.mark, around.height, height, mark)
    else placeOf([...mark.at, height], mark)
  }

  if (sea.relief && zero !== undefined) places.push(...aroundMarks(places, sea.relief).map(([x, y, altitude]): Place => [x, y, altitude - zero]))
  return { places, lines, questions: [...questions.values()], contradictions: [...contradictions] }
}

// ---------------------------------------------------------------- flat areas

interface Flat {
  mark: LandMark
  height: number
  /** Its parts, just inside its edges. */
  areas: Polygon[]
}

type Compare = (mark: LandMark, a: number, b: number, other: LandMark) => void

/** The flat areas, each without the smaller ones that lie in it. */
function flatAreas(marks: readonly LandMark[], heightOf: (mark: LandMark, height: LandHeight, field: 'height') => number | undefined, isSame: Compare): Flat[] {
  const all = marks.flatMap((mark) => {
    const [polygon, height] = [mark.kind === 'flat' ? polygonOf(mark.outline) : null, mark.kind === 'flat' ? heightOf(mark, mark.height, 'height') : undefined]
    return polygon && height !== undefined ? [{ mark, height, polygon }] : []
  }).sort((a, b) => area(a.polygon) - area(b.polygon))
  return all.map(({ mark, height, polygon }, i) => {
    const smaller = all.slice(0, i)
    for (const other of smaller) {
      const rest = region([other.polygon], [polygon]).reduce((sum, part) => sum + area(part), 0)
      if (rest > WRITTEN_GAP && area(other.polygon) - rest > WRITTEN_GAP) isSame(other.mark, other.height, height, mark)
    }
    const polygons = smaller.length > 0 ? region([polygon], smaller.map((other) => other.polygon)) : [polygon]
    return { mark, height, areas: polygons.map(({ outer, holes }) => ({ outer: within(outer), holes: holes.map(within) })) }
  })
}

/** A ring moved by half a step to its left, which is the inside of an area and of its edges around holes. */
const within = (ring: readonly Point[]): Point[] => ring.map(([x, y], i) => {
  const [before, after] = [ring.at(i - 1)!, ring[(i + 1) % ring.length]!]
  const [a, b] = [unit(before, [x, y]), unit([x, y], after)]
  const scale = STEP / Math.max(0.1, 1 + a[0] * b[0] + a[1] * b[1])
  return [x - (a[1] + b[1]) * scale, y + (a[0] + b[0]) * scale]
})

const unit = (from: Point, to: Point): Point => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  return [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
}

// ---------------------------------------------------------------- lines

/** A line with its heights, where no flat area covers it. Where one does, both must agree. */
function outsideFlats(mark: LandMark & { kind: 'line' }, flats: readonly Flat[], from: number, to: number, isSame: Compare): Edge[] {
  const points = flatten(mark.path, false, ARC_GAP)
  const length = segmentsOf({ points }, false).reduce((sum, segment) => sum + segment.length, 0)
  const areas = flats.flatMap((flat) => flat.areas)
  let start = 0
  return points.slice(1).flatMap((end, i): Edge[] => {
    const first = points[i]!
    const size = Math.hypot(end[0] - first[0], end[1] - first[1])
    const before = start
    start += size
    const heightAt = ([x, y]: Point) => from + ((to - from) * (before + Math.hypot(x - first[0], y - first[1]))) / length
    for (const flat of flats) for (const part of partsOf([first, end], flat.areas, 'inside')) {
      for (const at of [part[0]!, part.at(-1)!]) isSame(mark, heightAt(at), flat.height, flat.mark)
    }
    const outside = areas.length > 0 ? partsOf([first, end], areas, 'outside') : [[first, end]]
    return outside.map((part) => ({ a: [...part[0]!, heightAt(part[0]!)], b: [...part.at(-1)!, heightAt(part.at(-1)!)], mark }))
  })
}

/** Lines of different marks, each cut where another one crosses it. */
function cutWhereTheyMeet(edges: readonly Edge[], isSame: Compare): Edge[] {
  return edges.flatMap((edge) => {
    const stops = edges.flatMap((other) => {
      if (other.mark === edge.mark) return []
      const at = meetingOf(edge, other)
      if (!at) return []
      const height = heightAlong(edge, at)
      // Said once for the two lines.
      if (edge.mark.id < other.mark.id) isSame(edge.mark, height, heightAlong(other, at), other.mark)
      return [[...at, height] as Place]
    }).sort((p, q) => Math.hypot(p[0] - edge.a[0], p[1] - edge.a[1]) - Math.hypot(q[0] - edge.a[0], q[1] - edge.a[1]))
    const all = [edge.a, ...stops, edge.b]
    return all.slice(1).map((b, i): Edge => ({ a: all[i]!, b, mark: edge.mark }))
  })
}

const flatOf = ([x, y]: Place): Point => [x, y]

function heightAlong({ a, b }: Edge, at: Point): number {
  const part = Math.hypot(at[0] - a[0], at[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1])
  return a[2] + (b[2] - a[2]) * part
}

/** Where two lines cross, or where one ends on the other. */
function meetingOf({ a, b }: Edge, { a: c, b: d }: Edge): Point | null {
  const sides = [turnOf(flatOf(a), flatOf(b), flatOf(c)), turnOf(flatOf(a), flatOf(b), flatOf(d)), turnOf(flatOf(c), flatOf(d), flatOf(a)), turnOf(flatOf(c), flatOf(d), flatOf(b))] as const
  const [s, t] = [sides[2] / (sides[2] - sides[3]), sides[0] / (sides[0] - sides[1])]
  const near = 1e-9
  if (!(s >= -near && s <= 1 + near && t >= -near && t <= 1 + near)) return null
  return [a[0] + (b[0] - a[0]) * s, a[1] + (b[1] - a[1]) * s]
}

// ---------------------------------------------------------------- relief

/** The heights of the map that lie around what the architect gave, and not between it. */
function aroundMarks(marks: readonly Place[], { points, step }: NonNullable<Sea['relief']>) {
  if (marks.length === 0) return points
  const plan = marks.map(flatOf)
  const hull = triangulate(plan, []).hull.map((corner) => plan[corner]!)
  return points.filter(([x, y]) => {
    const isInside = hull.length > 2 && hull.every((a, i) => turnOf(a, hull[(i + 1) % hull.length]!, [x, y]) >= 0)
    return !isInside && hull.every((a, i) => gapTo([x, y], a, hull[(i + 1) % hull.length]!) >= step)
  })
}

function gapTo([x, y]: Point, [ax, ay]: Point, [bx, by]: Point): number {
  const [dx, dy] = [bx - ax, by - ay]
  const part = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(x - ax - dx * part, y - ay - dy * part)
}

/** What the map says of level 0,00, at each point that is given above it. */
function zeroFrom(ground: Ground, { relief }: Sea): Question['candidates'] {
  return ground.marks.flatMap((mark) => {
    const height = mark.kind === 'point' && mark.height.above === 'zero' ? known(mark.height.value) : undefined
    if (!relief || mark.kind !== 'point' || height === undefined) return []
    const near = relief.points.map(([x, y, altitude]) => ({ away: Math.hypot(x - mark.at[0], y - mark.at[1]), altitude }))
      .filter(({ away }) => away <= relief.step).sort((a, b) => a.away - b.away)[0]
    if (!near) return []
    const value = Math.round((near.altitude - height) * 100) / 100
    return [{ value, origin: { kind: 'calculated' as const }, label: `${metres(value)}, d'après la carte à l'endroit ${of(nameOf(mark))}` }]
  })
}

// ---------------------------------------------------------------- words

const NOUNS = { point: ['le point', 'un point'], line: ['la ligne', 'une ligne'], flat: ['la zone plate', 'une zone plate'] } as const

const nameOf = ({ kind, name }: LandMark) => (name ? `${NOUNS[kind][0]} ${quoted(name)}` : `${NOUNS[kind][1]} du terrain`)

function askHeight(mark: LandMark, { above }: LandHeight, field: 'height' | 'end'): string {
  const from = above === 'zero' ? 'par rapport au niveau 0,00' : 'au-dessus de la mer'
  const name = nameOf(mark)
  const which = mark.kind === 'line' && mark.end ? `${field === 'height' ? 'le départ' : 'la fin'} ${of(name)}` : name
  return `À quelle hauteur se trouve ${which}, en mètres ${from} ?`
}
