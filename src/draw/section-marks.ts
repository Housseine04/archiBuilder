import type { Project } from '../core/types'
import { byId } from '../core/values'
import type { Look } from './look'
import { boxOf, line, moved, words, type Box } from './paper'
import type { Mark, Spot } from './types'

/** Sizes on paper, in millimetres. */
const STROKE = 9
const ARROW = { length: 4, width: 3.4 }
const AIR = 4

/** How far those marks go out of a drawing. */
export const reachOf = ({ size, hides }: Look): number => (hides.has('section-marks') ? 0 : AIR + STROKE + 0.9 + size.mark)

/**
 * Where the sections cut a plan: a bold stroke at both ends, an arrow towards what the section shows, and its name.
 * Ends drawn outside the building are moved out of the dimensions, along the line of the cut, as far as the sheet has room: `largest` is its place.
 */
export function sectionMarks(project: Project, mm: number, building: Box, drawn: Box, largest: Spot | null, { font, size }: Look): Mark[] {
  const room = largest && roomAround(drawn, largest)
  return Object.values(project.sections).sort(byId).flatMap(({ name, from, to }) => {
    const length = Math.hypot(to[0] - from[0], to[1] - from[1])
    const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
    const text = shortName(name)
    return ([[from, -1], [to, 1]] as const).flatMap(([[x, y], way]) => {
      const out: Spot = [dx * way, dy * way]
      const given: Spot = [x * mm, y * mm]
      const isOutside = given[0] < building.minX || given[0] > building.maxX || given[1] < building.minY || given[1] > building.maxY
      const [ex, ey] = isOutside ? moveOut(given, out, drawn) : given
      const at = (along: number, aside: number): Spot => [ex + out[0] * along - dy * aside, ey + out[1] * along + dx * aside]
      const marks: Mark[] = [
        line('mark', [at(-STROKE / 2, 0), at(STROKE / 2, 0)]),
        { kind: 'area', ink: 'mark', rings: [[at(STROKE / 2, 0), at(STROKE / 2 - ARROW.width, 0), at(STROKE / 2 - ARROW.width / 2, ARROW.length)]] } satisfies Mark,
        words('mark', centred(at(STROKE / 2 + 0.9 + size.mark / 2, 0), size.mark), text, size.mark, { strong: true, font }),
      ]
      return isOutside && room ? moveIn(marks, out, room, length * mm / 2) : marks
    })
  })
}

/** What a drawing may take on its sheet, with the same space on both sides. A side where it has no room of its own is not limited: its marks change nothing. */
function roomAround({ minX, minY, maxX, maxY }: Box, [width, height]: Spot): Box {
  const beside = (drawn: number, most: number) => (drawn > most ? Infinity : (most - drawn) / 2)
  const [aside, above] = [beside(maxX - minX, width), beside(maxY - minY, height)]
  return { minX: minX - aside, minY: minY - above, maxX: maxX + aside, maxY: maxY + above }
}

/** Back along a direction, until the marks are in the room that they have. */
function moveIn(marks: Mark[], [ox, oy]: Spot, room: Box, most: number): Mark[] {
  const box = boxOf(marks)
  const beyond = (way: number, past: number) => (way === 0 || past <= 0 ? 0 : past / Math.abs(way))
  const back = Math.min(most, Math.max(
    beyond(ox, ox > 0 ? box.maxX - room.maxX : room.minX - box.minX),
    beyond(oy, oy > 0 ? box.maxY - room.maxY : room.minY - box.minY),
  ))
  return back > 0 ? moved(marks, [-ox * back, -oy * back]) : marks
}

const centred = ([x, y]: Spot, size: number): Spot => [x, y - size * 0.36]

/** Further along a direction, until the stroke is clear of a box. */
function moveOut([x, y]: Spot, [ox, oy]: Spot, box: Box): Spot {
  const half = AIR + STROKE / 2
  const past = Math.max(0, Math.min(
    ox === 0 ? Infinity : ((ox > 0 ? box.maxX : box.minX) + Math.sign(ox) * half - x) / ox,
    oy === 0 ? Infinity : ((oy > 0 ? box.maxY : box.minY) + Math.sign(oy) * half - y) / oy,
  ))
  return [x + ox * past, y + oy * past]
}

/** "Coupe AA" is marked A at both ends. */
function shortName(name: string): string {
  const short = name.replace(/^coupe\s+/i, '')
  const half = short.slice(0, short.length / 2)
  return half + half === short ? half : short
}
