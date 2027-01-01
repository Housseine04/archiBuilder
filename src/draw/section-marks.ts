import type { Project } from '../core/types'
import { byId } from '../core/values'
import type { Look } from './look'
import { grown, line, ringsOf, words, type Box } from './paper'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const STROKE = 9
const ARROW = { length: 4, width: 3.4 }
const AIR = 4

/** How far those marks go out of a drawing. */
export const reachOf = ({ size, hides }: Look): number => (hides.has('section-marks') ? 0 : AIR + STROKE + 0.9 + size.mark)

/**
 * Where the sections cut a plan: a bold stroke at both ends, an arrow towards what the section shows, and its name.
 * Ends outside the walls, or so near that the mark would touch the last one, are moved out of the dimensions, along the line of the cut.
 */
export function sectionMarks(project: Project, mm: number, walls: readonly Mark[], drawn: Box, look: Look): Mark[] {
  const { font, size } = look
  const places: Spot[] = []
  return Object.values(project.sections).sort(byId).flatMap(({ name, from, to }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const text = shortName(name)
    return ([[from, -1], [to, 1]] as const).flatMap(([[x, y], way]) => {
      const out: Spot = [dx * way, dy * way]
      const given: Spot = [x * mm, y * mm]
      const [ex, ey] = apartFrom(places, lastOf(walls, given, out) < reachOf(look) - AIR ? moveOut(given, out, drawn) : given, out, size.mark)
      places.push([ex, ey])
      const at = (along: number, aside: number): Spot => [ex + out[0] * along - dy * aside, ey + out[1] * along + dx * aside]
      return [
        line('mark', [at(-STROKE / 2, 0), at(STROKE / 2, 0)]),
        { kind: 'area', ink: 'mark', rings: [[at(STROKE / 2, 0), at(STROKE / 2 - ARROW.width, 0), at(STROKE / 2 - ARROW.width / 2, ARROW.length)]] } satisfies Mark,
        words('mark', centred(at(STROKE / 2 + 0.9 + size.mark / 2, 0), size.mark), text, size.mark, { strong: true, font }),
      ]
    })
  })
}

const centred = ([x, y]: Spot, size: number): Spot => [x, y - size * 0.36]

/** Further along a direction, until the stroke is clear of a box. */
function moveOut([x, y]: Spot, [ox, oy]: Spot, box: Box): Spot {
  const past = leaving([x, y], [ox, oy], grown(box, AIR + STROKE / 2))
  return [x + ox * past, y + oy * past]
}

/** How far the last of some lines is in a direction. */
function lastOf(marks: readonly Mark[], [x, y]: Spot, [ox, oy]: Spot): number {
  let last = 0
  for (const { points, closed } of marks.flatMap(ringsOf)) {
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[i + 1] ?? (closed ? points[0]! : [ax, ay])
      const [before, after] = [(ax - x) * oy - (ay - y) * ox, (bx - x) * oy - (by - y) * ox]
      if (before * after > 0 || before === after) return
      const part = before / (before - after)
      last = Math.max(last, (ax + (bx - ax) * part - x) * ox + (ay + (by - ay) * part - y) * oy)
    })
  }
  return last
}

/** How far to go in a direction to leave a box. */
function leaving([x, y]: Spot, [ox, oy]: Spot, { minX, minY, maxX, maxY }: Box): number {
  if (x < minX || x > maxX || y < minY || y > maxY) return 0
  return Math.min(ox === 0 ? Infinity : ((ox > 0 ? maxX : minX) - x) / ox, oy === 0 ? Infinity : ((oy > 0 ? maxY : minY) - y) / oy)
}

/** Further out than the marks of other sections along the same line. */
function apartFrom(places: readonly Spot[], [x, y]: Spot, [ox, oy]: Spot, letter: number): Spot {
  return places.some(([u, v]) => Math.hypot(u - x, v - y) < letter) ? apartFrom(places, [x + ox * (STROKE + 2 * letter), y + oy * (STROKE + 2 * letter)], [ox, oy], letter) : [x, y]
}

/** "Coupe AA" is marked A at both ends. */
function shortName(name: string): string {
  const short = name.replace(/^coupe\s+/i, '')
  const half = short.slice(0, short.length / 2)
  return half + half === short ? half : short
}
