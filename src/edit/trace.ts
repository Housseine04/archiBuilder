import type { Path, Point } from '../core/types'
import { arcEntries, headingsOf, middleOfArc, pointsOf, pulled, pullHint, typed, type Pulled, type Stretch } from './arc'
import { axis, measure } from './ghost'
import { JOINED, STILL } from './limits'
import { angleOf, cleaned, dot, from as going, gap, minus, ofAngle, plus, times, towards, wholeTurn } from './plane'
import { snap, snapMarks, type Held, type Snap } from './snap'
import type { View } from './tool'
import type { Entry, Overlay, Touch } from './types'

/** What a touch that ends has done. */
type Given = 'nothing' | 'point' | 'closed' | 'finished' | { from: Point; to: Point }

/** Points given one after the other, by touches or by typed lengths, before they become an element. */
interface Trace {
  points(): readonly Point[]
  /** The points with the one under the hand. */
  ahead(): readonly Point[]
  /** The same as a line, with its curved sides. */
  path(): Path
  pathAhead(): Path
  /** What is said while the middle of a side is under the hand. Null when none is. */
  hint(): string | null
  /** The two ends of a stroke made at once, while the hand is on the plan and nothing is started. */
  stroke(): { from: Snap; to: Snap } | null
  /** Where a touch would be held. */
  held(): Snap | null
  press(): Touch | null
  hover(touch: Touch | null): void
  down(touch: Touch): void
  move(touch: Touch): void
  up(touch: Touch): Given
  abandon(): void
  add(point: Point): void
  /** A length or an angle from the last point. */
  type(field: string, value: number): string | null
  back(): boolean
  clear(): void
  view(): Pick<View, 'overlay' | 'entries'>
}

interface How {
  /** This many points make something that is closed by touching the first one. Null when it never closes. */
  least: number | null
  /** What a stroke made at once draws. */
  stroke: 'line' | 'box'
  /** Whether the points hold on the faces of the walls, and not only on their lines. */
  hasFaces?: boolean
  /** Half the width of what is drawn by its middle, when it is known. */
  beside?(): number | undefined
  /** Whether the middle of a side can be pulled to curve it. */
  hasCurves?: boolean
}

export function createTrace(bench: { scene(): Held }, { least, stroke: drawn, hasFaces = true, beside, hasCurves = false }: How): Trace {
  let points: Point[] = []
  /** How each side is bent, by the point where it starts. The side of the last point closes the outline. */
  let bulges: Record<number, number> = {}
  /** The side whose middle the hand holds, and the last one that was bent: its figures can still be typed. */
  let pulling: number | null = null
  let latest: number | null = null
  let hand: Touch | null = null
  let press: Touch | null = null
  let angle: number | null = null

  // A curve and its chord already go around a place.
  const canClose = () => least !== null && points.length >= (Object.values(bulges).some((bulge) => bulge !== 0) ? 2 : least)
  const side = (i: number): Stretch => ({ from: points[i]!, to: points[(i + 1) % points.length]!, bulge: bulges[i] ?? 0 })
  /** The sides that are there: with the one that closes, when nothing else can be under the hand. */
  const sides = (): number[] => (hasCurves ? points.map((_, i) => i).filter((i) => i < points.length - 1 || canClose()) : [])
  const isOnMiddle = (touch: Touch) => (i: number) => gap(touch.at, middleOfArc(side(i))) <= touch.reach && points.every((at) => gap(touch.at, at) > touch.reach)
  /** The side under the hand, by its middle. */
  const under = (): number | null => pulling ?? (!press && hand ? sides().find(isOnMiddle(hand)) ?? null : null)
  /** What the hand makes of the side that it holds. */
  const bending = (): Pulled | null => {
    if (pulling === null || !press || !hand || gap(press.at, hand.at) <= hand.reach * STILL) return null
    const [before, after] = [pulling - 1, pulling + 1].map((i) => (i + points.length) % points.length).map((i) => (sides().includes(i) && i !== pulling ? headingsOf(side(i)) : null))
    return pulled(side(pulling), hand, before ? [before![1]] : [], after ? [after![0]] : [])
  }
  /** The bends with the one that the hand is giving. */
  const bends = (): Record<number, number> => {
    const bent = bending()
    return bent ? { ...bulges, [pulling!]: bent.stretch.bulge } : bulges
  }
  /** A line through points that are on the plan, and maybe one more. */
  const lineOf = (through: readonly Point[]): Path => {
    const kept = Object.entries(bends()).filter(([i, bulge]) => bulge !== 0 && (through.length === points.length || Number(i) < points.length - 1))
    return { points: [...through], ...(kept.length > 0 && { bulges: Object.fromEntries(kept) }) }
  }
  const append = (point: Point) => {
    // The side that closed the outline now goes to the new point.
    const { [points.length - 1]: _, ...others } = bulges
    bulges = others
    latest = null
    points = [...points, point]
  }
  const hold = (touch: Touch, from: Point | undefined): Snap => snap(bench.scene(), touch, {
    hasFaces, beside: beside?.(), own: points, from, first: canClose() ? points[0] : undefined,
    direction: angle === null || from === undefined ? undefined : ofAngle(angle),
  })
  const stroke = () => {
    if (!press || !hand || points.length > 0 || gap(press.at, hand.at) <= press.reach) return null
    const from = hold(press, undefined)
    return { from, to: hold(hand, drawn === 'line' ? from.at : undefined) }
  }
  const held = (): Snap | null => (under() !== null ? null : stroke()?.to ?? (hand && hold(hand, points.at(-1))))
  /** Where the next side starts. */
  const start = (): Point | undefined => points.at(-1) ?? (drawn === 'line' ? stroke()?.from.at : undefined)
  const reset = () => { hand = press = angle = pulling = null }
  const ahead = (): readonly Point[] => {
    const next = held()
    return next && points.length > 0 && gap(next.at, points.at(-1)!) > JOINED && next.to !== 'close' ? [...points, next.at] : points
  }
  /** The side whose figures can be typed, when the hand is not on the way to another point. */
  const current = (): number => under() ?? latest ?? points.length - 2

  return {
    points: () => points,
    ahead,
    path: () => lineOf(points),
    pathAhead: () => lineOf(ahead()),
    hint() {
      const bent = bending()
      return bent ? pullHint(bent.hold, 'le côté') : under() !== null ? 'Tirez le milieu du côté pour le courber.' : null
    },
    stroke,
    held,
    press: () => press,
    hover(touch) {
      hand = touch
    },
    down(touch) {
      pulling = sides().find(isOnMiddle(touch)) ?? null
      hand = press = touch
    },
    move(touch) {
      if (press) hand = touch
    },
    up(touch) {
      if (!press) return 'nothing'
      hand = touch
      if (pulling !== null) {
        const bent = bending()
        if (bent) [bulges, latest] = [bends(), bent.stretch.bulge === 0 ? null : pulling]
        reset()
        return 'nothing'
      }
      const whole = stroke()
      const next = held()!
      const last = points.at(-1)
      const isSame = last !== undefined && (gap(touch.at, last) <= touch.reach || gap(next.at, last) <= JOINED)
      reset()
      if (whole) return { from: whole.from.at, to: whole.to.at }
      if (next.to === 'close') return 'closed'
      if (isSame) return 'finished'
      append(next.at)
      return 'point'
    },
    abandon() {
      hand = press = pulling = null
    },
    add: (point) => append(cleaned(point)),
    type(field, value) {
      const last = start()
      if (!last) return null
      if (field === 'angle') {
        angle = value
        return null
      }
      const next = held()
      const before = points.at(-2)
      const isAhead = next !== null && gap(next.at, last) > JOINED
      const i = current()
      const bent = points.length > 1 && !isAhead ? bending()?.stretch ?? side(i) : null
      if (bent && bent.bulge !== 0) {
        const other = typed(bent, field, value)
        if ('problem' in other) return other.problem
        bulges = { ...bulges, [i]: other.bulge }
        if (i === points.length - 2) points = [...points.slice(0, -1), other.to]
        reset()
        latest = i
        return null
      }
      if (value <= JOINED) return 'Il faut une longueur supérieure à zéro.'
      // Without a hand on the plan, the last side is the one that changes.
      if (isAhead) {
        if (points.length === 0) append(last)
        append(cleaned(going(last, towards(last, next.at), value)))
      }
      else if (before) points = [...points.slice(0, -1), cleaned(going(before, towards(before, last), value))]
      else return "Montrez d'abord la direction."
      reset()
      return null
    },
    back() {
      if (points.length === 0) return false
      reset()
      points = points.slice(0, -1)
      bulges = Object.fromEntries(Object.entries(bulges).filter(([i]) => Number(i) < points.length - 1))
      latest = null
      return true
    },
    clear() {
      points = []
      bulges = {}
      latest = null
      reset()
    },
    view() {
      const [next, last] = [held(), start()]
      if (!last) return { overlay: next ? snapMarks(next) : [], entries: [] }
      const isAhead = next !== null && gap(next.at, last) > JOINED
      const bent = bending()?.stretch ?? (isAhead || points.length < 2 ? null : side(current()))
      const isCurve = bent !== null && bent.bulge !== 0
      const [from, to] = isAhead ? [last, next.at] : bent ? [bent.from, bent.to] : [undefined, last]
      // Another side starts where this one ends, unless it is the last one.
      const hasFreeEnd = isAhead || current() === points.length - 2
      const drawn = points.slice(1).flatMap((_, i) => pointsOf({ ...side(i), bulge: bends()[i] ?? 0 }).slice(1))
      const overlay: Overlay[] = [
        axis(...points.slice(0, 1), ...drawn, ...(isAhead ? [next.at] : [])),
        ...(from && !isCurve ? [measure(from, to, hasFreeEnd ? 'length' : null)] : []),
        ...(press && pulling === null ? [] : sides().map((i): Overlay => ({ kind: 'handle', at: middleOfArc({ ...side(i), bulge: bends()[i] ?? 0 }), id: `side-${i}`, shape: 'point' }))),
        ...(next ? snapMarks(next) : [{ kind: 'snap', at: last, to: 'end' } satisfies Overlay]),
      ]
      return { overlay, entries: isCurve ? arcEntries(bent, hasFreeEnd) : from && hasFreeEnd ? lineEntries(from, to, 'Longueur') : [] }
    },
  }
}

export const lineEntries = (from: Point, to: Point, label: string): Entry[] => [
  { field: 'length', label, unit: 'm', value: gap(from, to) },
  { field: 'angle', label: 'Angle', unit: 'deg', value: wholeTurn(angleOf(minus(to, from))) },
]

/** The rectangle between two opposite corners, along the directions of the building. */
export function rectangle(from: Point, to: Point, [main]: readonly [Point, Point]): Point[] {
  const along = times(main, dot(minus(to, from), main))
  return [from, plus(from, along), to, minus(to, along)].map(cleaned)
}
