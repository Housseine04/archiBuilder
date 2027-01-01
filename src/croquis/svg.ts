import type { Spot } from '../draw/types'
import type { Trace } from './types'

const number = (value: number) => String(Math.round(value * 100) / 100 + 0)

/** What the hand drew, as the inside of an SVG whose unit is the millimetre. `place` goes from the croquis to the page, y down. */
export function tracesSvg(traces: readonly Trace[], place: (spot: Spot) => Spot, scale: number): string {
  const spot = (at: Spot) => place(at).map(number).join(' ')
  return traces.map((trace) => {
    if (trace.kind === 'fill') {
      const d = trace.rings.map((ring) => (trace.isRound ? around(ring, spot) : `M${ring.map(spot).join('L')}Z`)).join('')
      return `<path d="${d}" fill="${trace.colour}" fill-rule="${trace.isRound ? 'nonzero' : 'evenodd'}"${trace.opacity < 1 ? ` fill-opacity="${trace.opacity}"` : ''}/>`
    }
    const { points, width, colour, opacity, grain, end } = trace
    return `<path d="${along(points, spot)}" fill="none" stroke="${colour}" stroke-width="${number(width * scale)}"${opacity < 1 ? ` stroke-opacity="${opacity}"` : ''}${
      end === 'round' ? ' stroke-linecap="round"' : ''}${grain ? ` stroke-dasharray="${grain.map((length) => number(length * scale)).join(' ')}"` : ''}/>`
  }).join('\n')
}

const middle = (a: Spot, b: Spot): Spot => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** The places lead a curve that passes between them: one curve for each, from the middle of a side to the middle of the next. */
export const guided = (points: readonly Spot[], isClosed: boolean): { start: Spot; curves: [lead: Spot, to: Spot][] } => {
  if (isClosed) return { start: middle(points.at(-1)!, points[0]!), curves: points.map((point, i) => [point, middle(point, points[(i + 1) % points.length]!)]) }
  const inner = points.slice(1, -1)
  return { start: points[0]!, curves: inner.map((point, i) => [point, i === inner.length - 1 ? points.at(-1)! : middle(point, inner[i + 1]!)]) }
}

const curves = (points: readonly Spot[], isClosed: boolean, spot: (at: Spot) => string) => {
  const { start, curves: list } = guided(points, isClosed)
  return `M${spot(start)}${list.map(([lead, to]) => `Q${spot(lead)} ${spot(to)}`).join('')}`
}
const around = (ring: readonly Spot[], spot: (at: Spot) => string) => `${curves(ring, true, spot)}Z`
const along = (points: readonly Spot[], spot: (at: Spot) => string) => (points.length === 2 ? `M${points.map(spot).join('L')}` : curves(points, false, spot))
