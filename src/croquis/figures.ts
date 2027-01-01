import type { Spot } from '../draw/types'
import { write, writtenWidth } from './lettering'
import type { Pad } from './pad'
import type { Colour, Weight } from './tools'

/** A figure of 1,70 m that gives the scale, in metres from its feet. It is not a part of the building. */
const BODY: readonly Spot[] = [
  [-0.05, 1.47], [-0.19, 1.4], [-0.24, 1.12], [-0.2, 0.86], [-0.15, 0.82], [-0.15, 0.45], [-0.13, 0.02], [-0.03, 0], [-0.01, 0.42],
  [0.02, 0.72], [0.07, 0.4], [0.12, 0], [0.21, 0.03], [0.17, 0.46], [0.16, 0.84], [0.22, 0.92], [0.23, 1.16], [0.18, 1.4], [0.05, 1.47],
]
const HEAD = { at: 1.6, across: 0.095, up: 0.12 }

/** Someone who stands there. `size` is in millimetres for a metre, `way` is 1 or -1. */
export function person(pad: Pad, [x, y]: Spot, size: number, way: 1 | -1 = 1): void {
  const on = ([u, v]: Spot): Spot => [x + u * way * size, y + v * size]
  const head = Array.from({ length: 8 }, (_, i): Spot => {
    const angle = (i * Math.PI) / 4
    return on([HEAD.across * Math.cos(angle), HEAD.at + HEAD.up * Math.sin(angle)])
  })
  const body = BODY.map(on)
  pad.paper([body, head])
  pad.wash([body, head], 'glass', { strength: 1.2 })
  const weight: Weight = size > 7 ? 'fold' : 'thin'
  pad.path(body, weight, { isCurved: true, isClosed: true })
  pad.path(head, weight, { isCurved: true, isClosed: true })
}

/** An arrow along places, drawn in one curve, with its head at the last one. */
export function arrow(pad: Pad, points: readonly Spot[], { weight = 'edge', colour = 'idea', head = 4, wide = 1 }: { weight?: Weight; colour?: Colour; head?: number; wide?: number } = {}): void {
  const [end, before] = [points.at(-1)!, points.at(-2)!]
  const angle = Math.atan2(end[1] - before[1], end[0] - before[0])
  const back = (turn: number, by: number): Spot => [end[0] - Math.cos(angle + turn) * by, end[1] - Math.sin(angle + turn) * by]
  pad.path(points, weight, { isCurved: points.length > 2, colour, wide })
  pad.path([back(0.45, head), end, back(-0.45, head * 0.92)], weight, { colour, wide })
}

/** A wide arrow, filled, for a way in or a movement of the volume. */
export function bigArrow(pad: Pad, from: Spot, to: Spot, width: number): void {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const at = (along: number, aside: number): Spot => [from[0] + dx * along - dy * aside, from[1] + dy * along + dx * aside]
  const neck = length - width * 1.25
  const outline = [at(0, width * 0.32), at(neck, width * 0.32), at(neck, width * 0.85), at(length, 0), at(neck, -width * 0.85), at(neck, -width * 0.32), at(0, -width * 0.32)]
  pad.tone([outline], 'idea', { angle: (Math.atan2(dy, dx) * 180) / Math.PI + 50, strength: 1.3 })
  pad.path(outline, 'edge', { colour: 'idea', isClosed: true })
}

/** Parallel lines with a width read on them: the scale of the croquis, drawn by hand. */
export function scaleBar(pad: Pad, [x, y]: Spot, size: number): void {
  const unit = [0.5, 1, 2, 5, 10, 20, 50].find((metres) => metres * size >= 9) ?? 100
  const step = unit * size
  pad.line([x, y], [x + 2 * step, y], 'fold')
  for (const i of [0, 1, 2]) {
    pad.line([x + i * step, y - 0.3], [x + i * step, y + 2.2], 'fold', { isLoose: false })
    const text = `${String(unit * i).replace('.', ',')}${i === 2 ? ' m' : ''}`
    write(pad, [text], [x + i * step, y + 3.6], { size: 2.2, align: 'centre' })
  }
}

/** `angle` is the direction of north on the paper, in degrees from the right, anticlockwise. */
export function northArrow(pad: Pad, [x, y]: Spot, angle: number, radius: number): void {
  const turn = (angle * Math.PI) / 180
  const at = (along: number, aside: number): Spot => [x + Math.cos(turn) * along - Math.sin(turn) * aside, y + Math.sin(turn) * along + Math.cos(turn) * aside]
  pad.path(Array.from({ length: 12 }, (_, i): Spot => at(radius * Math.cos((i * Math.PI) / 6), radius * Math.sin((i * Math.PI) / 6))), 'thin', { isCurved: true, isClosed: true })
  pad.fill([[at(radius * 1.25, 0), at(-radius * 0.7, radius * 0.45), at(-radius * 0.35, 0)]])
  pad.path([at(radius * 1.25, 0), at(-radius * 0.7, -radius * 0.45), at(-radius * 0.35, 0)], 'thin')
  const [nx, ny] = at(radius * 1.25 + 4, 0)
  write(pad, ['N'], [nx, ny - 1.8], { size: 3.6, align: 'centre', wide: 1.3 })
}

/** The sun as one draws it, with short rays. */
export function sunMark(pad: Pad, [x, y]: Spot, radius: number): void {
  const around = (distance: number, i: number, of: number): Spot => [x + distance * Math.cos((2 * Math.PI * i) / of), y + distance * Math.sin((2 * Math.PI * i) / of)]
  const disc = Array.from({ length: 10 }, (_, i) => around(radius, i, 10))
  pad.paper([disc])
  pad.tone([disc], 'idea', { angle: 45, strength: 1.2 })
  pad.path(disc, 'fold', { isCurved: true, isClosed: true, colour: 'idea' })
  for (let i = 0; i < 8; i++) pad.line(around(radius * 1.45, i + 0.5, 8), around(radius * 2.1, i + 0.5, 8), 'thin', { colour: 'idea', isLoose: false })
}

/** The name of a croquis or of a part of it, underlined by a quick stroke. */
export function heading(pad: Pad, text: string, [x, y]: Spot, size: number): void {
  write(pad, [text], [x, y], { size, wide: 1.25 })
  pad.line([x - 1, y - size * 0.42], [x + writtenWidth(text, size) + size * 0.6, y - size * 0.34], 'fold', { colour: 'idea' })
}
