import type { Point } from '../core/types'
import { axis, measure } from './ghost'
import { JOINED } from './limits'
import { angleOf, cleaned, dot, from as going, gap, minus, ofAngle, plus, times, towards, wholeTurn } from './plane'
import { snap, snapMarks, type Snap } from './snap'
import type { Bench, View } from './tool'
import type { Entry, Overlay, Touch } from './types'

/** What a touch that ends has done. */
type Given = 'nothing' | 'point' | 'closed' | 'finished' | { from: Point; to: Point }

/** Points given one after the other, by touches or by typed lengths, before they become an element. */
interface Trace {
  points(): readonly Point[]
  /** The points with the one under the hand. */
  ahead(): readonly Point[]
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
}

export function createTrace(bench: Bench, { least, stroke: drawn, hasFaces = true, beside }: How): Trace {
  let points: Point[] = []
  let hand: Touch | null = null
  let press: Touch | null = null
  let angle: number | null = null

  const canClose = () => least !== null && points.length >= least
  const hold = (touch: Touch, from: Point | undefined): Snap => snap(bench.scene(), touch, {
    hasFaces, beside: beside?.(), own: points, from, first: canClose() ? points[0] : undefined,
    direction: angle === null || from === undefined ? undefined : ofAngle(angle),
  })
  const stroke = () => {
    if (!press || !hand || points.length > 0 || gap(press.at, hand.at) <= press.reach) return null
    const from = hold(press, undefined)
    return { from, to: hold(hand, drawn === 'line' ? from.at : undefined) }
  }
  const held = (): Snap | null => stroke()?.to ?? (hand && hold(hand, points.at(-1)))
  /** Where the next side starts. */
  const start = (): Point | undefined => points.at(-1) ?? (drawn === 'line' ? stroke()?.from.at : undefined)
  const reset = () => { hand = press = angle = null }

  return {
    points: () => points,
    ahead() {
      const next = held()
      return next && points.length > 0 && gap(next.at, points.at(-1)!) > JOINED && next.to !== 'close' ? [...points, next.at] : points
    },
    stroke,
    held,
    press: () => press,
    hover(touch) {
      hand = touch
    },
    down(touch) {
      hand = press = touch
    },
    move(touch) {
      if (press) hand = touch
    },
    up(touch) {
      if (!press) return 'nothing'
      hand = touch
      const whole = stroke()
      const next = held()!
      const last = points.at(-1)
      const isSame = last !== undefined && (gap(touch.at, last) <= touch.reach || gap(next.at, last) <= JOINED)
      reset()
      if (whole) return { from: whole.from.at, to: whole.to.at }
      if (next.to === 'close') return 'closed'
      if (isSame) return 'finished'
      points = [...points, next.at]
      return 'point'
    },
    abandon() {
      hand = press = null
    },
    add(point) {
      points = [...points, cleaned(point)]
    },
    type(field, value) {
      const last = start()
      if (!last) return null
      if (field === 'angle') {
        angle = value
        return null
      }
      if (value <= JOINED) return 'Il faut une longueur supérieure à zéro.'
      const next = held()
      const before = points.at(-2)
      // Without a hand on the plan, the last side is the one that changes.
      if (next && gap(next.at, last) > JOINED) points = [...(points.length > 0 ? points : [last]), cleaned(going(last, towards(last, next.at), value))]
      else if (before) points = [...points.slice(0, -1), cleaned(going(before, towards(before, last), value))]
      else return "Montrez d'abord la direction."
      reset()
      return null
    },
    back() {
      if (points.length === 0) return false
      reset()
      points = points.slice(0, -1)
      return true
    },
    clear() {
      points = []
      reset()
    },
    view() {
      const [next, last] = [held(), start()]
      if (!last) return { overlay: next ? snapMarks(next) : [], entries: [] }
      const isAhead = next !== null && gap(next.at, last) > JOINED
      const [from, to] = isAhead ? [last, next.at] : [points.at(-2), last]
      const overlay: Overlay[] = [
        axis(...points, ...(isAhead ? [next.at] : [])),
        ...(from ? [measure(from, to, 'length')] : []),
        ...(next ? snapMarks(next) : [{ kind: 'snap', at: last, to: 'end' } satisfies Overlay]),
      ]
      return { overlay, entries: from ? lineEntries(from, to, 'Longueur') : [] }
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
