import { capital, metres, of, quoted } from '../core/french'
import { flatten } from '../core/path'
import type { Id, Path, Point, Question } from '../core/types'
import { clean, known } from '../core/values'
import { region } from '../draw/region'
import { area, contains } from '../plan/polygon'
import { polygonOf } from '../plan/rooms'
import { STEP } from './constants'
import { cutWhereTheyMeet, flatOf, gapTo, outsideFlats, type Compare, type Edge, type Flat } from './lines'
import { faultOf } from './rings'
import { landAt } from './surface'
import { triangulate, turnOf } from './triangles'
import type { Ground, GroundQuestion, LandHeight, LandMark, Place, Relief, Sea } from './types'

/** Two heights given for one place may differ by this much, as two written figures may. */
const WRITTEN_GAP = 0.01

export interface Given {
  places: Place[]
  /** Lines that are edges of the land, as places. */
  lines: Array<readonly [number, number]>
  questions: GroundQuestion[]
  contradictions: string[]
  /** What was given and cannot be used. The land is drawn without it. */
  left: string[]
}

/** Every known height of the land, with the lines along which it changes its slope. */
export function readMarks(ground: Ground, sea: Sea): Given {
  const zero = known(sea.zero)
  const questions = new Map<Id, GroundQuestion>()
  /** One for two marks, however long they disagree. */
  const contradictions = new Map<string, string>()
  const ask = (question: GroundQuestion) => questions.set(question.id, question)
  const isSame: Compare = (mark, a, b, other) => {
    const pair = [mark.id, other.id].sort().join(' ')
    if (Math.abs(a - b) <= WRITTEN_GAP + 1e-6 || contradictions.has(pair)) return
    const both = mark === other ? `${metres(a)} et ${metres(b)} pour ${nameOf(mark)}` : `${metres(a)} pour ${nameOf(mark)} et ${metres(b)} pour ${nameOf(other)}`
    contradictions.set(pair, `Le terrain a deux hauteurs au même endroit : ${both}. Corrigez l'une des deux.`)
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

  const faults = ground.marks.map(faultIn)
  const marks = ground.marks.filter((_, i) => faults[i] === undefined)
  const flats = flatAreas(marks, heightOf, isSame)
  const edges = marks.flatMap((mark): Edge[] => {
    if (mark.kind === 'flat') return []
    const from = heightOf(mark, mark.height, 'height')
    if (mark.kind === 'line') {
      const to = mark.end ? heightOf(mark, mark.end, 'end') : from
      return from === undefined || to === undefined ? [] : outsideFlats(mark, flats, from, to, isSame)
    }
    const around = flats.find(({ areas }) => areas.some((one) => contains(one, mark.at)))
    if (around && from !== undefined) isSame(around.mark, around.height, from, mark)
    return around || from === undefined ? [] : [{ a: [...mark.at, from], b: [...mark.at, from], mark }]
  })

  const { places, placeOf } = register(isSame)
  const lines = [
    ...flats.flatMap(({ mark, height, areas }) => areas.flatMap(({ outer, holes }) => [outer, ...holes]).flatMap((ring) => {
      const corners = ring.map(([x, y]) => placeOf([x, y, height], mark))
      return corners.map((corner, i) => [corner, corners[(i + 1) % corners.length]!] as const)
    })),
    ...cutWhereTheyMeet(edges, isSame).map(({ a, b, mark }) => [placeOf(a, mark), placeOf(b, mark)] as const),
  ].filter(([a, b]) => a !== b)

  if (sea.relief && zero !== undefined) places.push(...aroundMarks(places, sea.relief).map(([x, y, altitude]): Place => [x, y, altitude - zero]))
  return {
    places, lines, questions: [...questions.values()], contradictions: [...contradictions.values()],
    left: ground.marks.flatMap((mark, i) => (faults[i] === undefined ? [] : [`${capital(nameOf(mark))} ne compte pas : ${faults[i]}.`])),
  }
}

/** Numbers places. Those that are closer than half a step are one, with one height. */
function register(isSame: Compare) {
  const places: Place[] = []
  const owners: LandMark[] = []
  const squares = new Map<string, number[]>()
  const square = ([x, y]: Place, right = 0, up = 0) => `${Math.floor(x / STEP) + right} ${Math.floor(y / STEP) + up}`
  const placeOf = (place: Place, mark: LandMark): number => {
    for (const right of [0, -1, 1]) for (const up of [0, -1, 1]) for (const near of squares.get(square(place, right, up)) ?? []) {
      const [x, y, z] = places[near]!
      if (Math.hypot(x - place[0], y - place[1]) >= STEP / 2) continue
      isSame(owners[near]!, z, place[2], mark)
      return near
    }
    const own = squares.get(square(place))
    if (own) own.push(places.length)
    else squares.set(square(place), [places.length])
    owners.push(mark)
    return places.push(place) - 1
  }
  return { places, placeOf }
}

/** Why a mark cannot be used, in French. */
function faultIn(mark: LandMark): string | undefined {
  if (mark.kind === 'flat') return faultOf(flatten(mark.outline, true))
  return mark.kind === 'line' && lengthOf(mark.path) === 0 ? "elle n'a aucune longueur" : undefined
}

const lengthOf = (path: Path) => {
  const points = flatten(path, false)
  return points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0)
}

// ---------------------------------------------------------------- flat areas

/** The flat areas, each without the smaller ones that lie in it. */
function flatAreas(marks: readonly LandMark[], heightOf: (mark: LandMark, height: LandHeight, field: 'height') => number | undefined, isSame: Compare): Flat[] {
  const all = marks.flatMap((mark) => {
    if (mark.kind !== 'flat') return []
    const height = heightOf(mark, mark.height, 'height')
    return height === undefined ? [] : [{ mark, height, polygon: polygonOf(mark.outline)! }]
  }).sort((a, b) => area(a.polygon) - area(b.polygon))
  return all.map(({ mark, height, polygon }, i) => {
    const smaller = all.slice(0, i)
    const polygons = smaller.length > 0 ? region([polygon], smaller.map((other) => other.polygon)) : [polygon]
    // Nothing is left of an area when smaller ones, or one with the same outline, cover it.
    const isCovered = polygons.reduce((sum, part) => sum + area(part), 0) < WRITTEN_GAP
    for (const other of smaller) {
      const out = region([other.polygon], [polygon]).reduce((sum, part) => sum + area(part), 0)
      if (area(other.polygon) - out > WRITTEN_GAP && (isCovered || out > WRITTEN_GAP)) isSame(other.mark, other.height, height, mark)
    }
    return { mark, height, areas: polygons.map(({ outer, holes }) => ({ outer: within(outer), holes: holes.map(within) })) }
  })
}

/** A ring moved by a step to its left, which is the inside of an area and of its edges around holes. */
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

// ---------------------------------------------------------------- relief

const planOf = (points: Relief['points']) => points.map(([x, y]): Point => [x, y])

/** The heights of the map that lie around what the architect gave, and not between it. */
function aroundMarks(marks: readonly Place[], { points, step }: Relief) {
  if (marks.length === 0) return points
  const plan = marks.map(flatOf)
  const hull = triangulate(plan, []).hull.map((corner) => plan[corner]!)
  return points.filter(([x, y]) => {
    const isInside = hull.length > 2 && hull.every((a, i) => turnOf(a, hull[(i + 1) % hull.length]!, [x, y]) >= 0)
    return !isInside && hull.every((a, i) => gapTo([x, y], a, hull[(i + 1) % hull.length]!) >= step)
  })
}

/** What the map says of level 0,00, at each point that is given above it. */
function zeroFrom(ground: Ground, { relief }: Sea): Question['candidates'] {
  const known0 = ground.marks.flatMap((mark) => {
    const height = mark.kind === 'point' && mark.height.above === 'zero' ? known(mark.height.value) : undefined
    return mark.kind === 'point' && height !== undefined ? [{ mark, height, at: mark.at }] : []
  })
  if (!relief || known0.length === 0) return []
  const { triangles } = triangulate(planOf(relief.points), [])
  return known0.flatMap(({ mark, height, at }) => {
    const altitude = landAt({ points: relief.points, triangles }, at)
    if (altitude === undefined) return []
    const value = Math.round((altitude - height) * 100) / 100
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
