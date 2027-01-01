import type { jsPDF } from 'jspdf'
import type { Spot } from '../draw/types'
import { guided } from './svg'
import type { Trace } from './types'

/** Points of a PDF in a millimetre. */
const POINTS = 72 / 25.4

/**
 * What the hand drew, as curves in the page that is open. `at` is the bottom left corner of the croquis on the page and `scale`
 * its size, in millimetres. The operators of the PDF are written as they are: thousands of strokes stay small and quick.
 */
export function paint(pdf: jsPDF, traces: readonly Trace[], at: Spot, scale: number): void {
  const spot = ([x, y]: Spot) => `${number((at[0] + x * scale) * POINTS)} ${number((at[1] + y * scale) * POINTS)}`
  const size = (length: number) => number(length * scale * POINTS)
  const { write: put } = pdf.internal as typeof pdf.internal & { write(text: string): void }
  const write = (...lines: string[]) => put(lines.join('\n'))
  const states = new Map<number, ReturnType<jsPDF['GState']>>()
  let [opacity, colour] = [1, '']

  const follow = (points: readonly Spot[], isCurved: boolean, isClosed: boolean) => {
    if (!isCurved || points.length === 2) return points.map((point, i) => `${spot(point)} ${i === 0 ? 'm' : 'l'}`).join('\n')
    const { start, curves } = guided(points, isClosed)
    let from = start
    // A PDF has no curve with a single lead: the same curve has two.
    return [`${spot(start)} m`, ...curves.map(([lead, to]) => {
      const text = `${spot(towards(from, lead))} ${spot(towards(to, lead))} ${spot(to)} c`
      from = to
      return text
    })].join('\n')
  }

  pdf.saveGraphicsState()
  write('0 j')
  for (const trace of traces) {
    if (trace.opacity !== opacity) {
      const state = states.get(trace.opacity) ?? pdf.GState({ opacity: trace.opacity, 'stroke-opacity': trace.opacity })
      states.set(trace.opacity, state)
      pdf.setGState(state)
      opacity = trace.opacity
    }
    const inks = trace.colour === colour ? [] : [`${inkOf(trace.colour)} rg`, `${inkOf(trace.colour)} RG`]
    colour = trace.colour
    if (trace.kind === 'fill') write(...inks, ...trace.rings.map((ring) => `${follow(ring, trace.isRound ?? false, true)}\nh`), trace.isRound ? 'f' : 'f*')
    else {
      write(...inks, `${size(trace.width)} w ${trace.end === 'round' ? 1 : 0} J [${(trace.grain ?? []).map(size).join(' ')}] 0 d`, follow(trace.points, true, false), 'S')
    }
  }
  pdf.restoreGraphicsState()
}

const towards = ([x, y]: Spot, [leadX, leadY]: Spot): Spot => [x + (2 / 3) * (leadX - x), y + (2 / 3) * (leadY - y)]
const number = (value: number) => String(Math.round(value * 100) / 100 + 0)
const inkOf = (colour: string) => [1, 3, 5].map((i) => number(Number.parseInt(colour.slice(i, i + 2), 16) / 255)).join(' ')
