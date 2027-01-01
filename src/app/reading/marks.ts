import type { Point, Project } from '../../core/types'
import { readLines, type Difference, type Finding, type KeptReading, type Thing } from '../../reading'
import { elementId } from '../../reading/ids'
<<<<<<< ours
import type { Difference, Finding, Thing } from '../../reading'
import { drawnLine, slabAround } from '../../reading/curves'
=======
>>>>>>> theirs

/** What Claude read, drawn over the sheet. Places are in pixels of the sheet. */
export interface Mark {
  /** Of the finding or the difference, or null for something that waits for nothing. */
  of: string | null
  /** Lines to draw. Without any, a dot. */
  lines: Point[][]
  at: Point
  text: string
  state: 'uncertain' | 'waiting' | 'done'
  /** Lighter than what is built. */
  isFigure: boolean
}

/** Below this certainty, a reading is shown as uncertain. Claude gives 80 % to what it does not comment. */
export const UNSURE = 0.7

/** Things whose distances to the tip differ by less than this share of its reach are as near. */
const SAME = 0.4

export const isUncertain = ({ certainty }: Finding) => certainty < UNSURE

export function marksOf(sheet: string, things: readonly Thing[], findings: readonly Finding[], differences: readonly Difference[]): Mark[] {
  const byEntry = new Map(findings.filter((finding) => finding.in === 'elements' || finding.in === 'dimensions').map((finding) => [finding.entry, finding]))
  const byPlace = new Map(findings.flatMap((finding) => (finding.at ? [[finding.at.join(), finding] as const] : [])))
  const shown = new Set<string>()
  const read = things.map((thing): Mark => {
    const { id } = (thing.kind === 'hole' && slabAround(things, thing)) || thing
    const finding = byEntry.get(elementId(sheet, id)) ?? byPlace.get(thing.at.join())
    if (finding) shown.add(finding.id)
    return { of: finding?.id ?? null, lines: linesOf(thing), at: thing.at, text: textOf(thing), state: stateOf(finding), isFigure: thing.kind === 'figure' }
  })
  // The height of a level, or a thickness, has its own place.
  const others = findings.filter((finding) => finding.at && !shown.has(finding.id)).map((finding): Mark => ({
    of: finding.id, lines: [], at: finding.at!, text: finding.values.find(({ text }) => text !== null)?.text ?? '', state: stateOf(finding), isFigure: false,
  }))
  const different = differences.map(({ id, line, at }): Mark => ({ of: id, lines: line.length > 0 ? [line] : [], at, text: '', state: 'uncertain', isFigure: false }))
  return [...read, ...others, ...different]
}

/** In pixels of the sheet: within it, two readings of the same figure put it at the same place. */
const SAME_PLACE = 15

/** Whether the figures that were read lie elsewhere on the sheet now: with other corners, its picture is another one. */
export function isElsewhere(project: Project, reading: KeptReading): boolean {
  const ends = readLines(reading).reading.things.flatMap((thing) => (thing.kind === 'figure' ? [thing.ends[0]] : []))
  const now = Object.values(project.dimensions).flatMap(({ id, at }) => (at && id.startsWith(elementId(reading.sheet, '')) ? [at[0]] : []))
  const stayed = now.filter(([x, y]) => ends.some((end) => Math.hypot(end[0] - x, end[1] - y) <= SAME_PLACE))
  return stayed.length * 2 < now.length
}

const stateOf = (finding: Finding | undefined): Mark['state'] => (!finding ? 'done' : isUncertain(finding) ? 'uncertain' : 'waiting')

function linesOf(thing: Thing): Point[][] {
  switch (thing.kind) {
    case 'wall': case 'stair': case 'railing': case 'limit': return [drawnLine(thing)]
    case 'slab': case 'hole': case 'roof': return [drawnLine(thing, true)]
    case 'figure': case 'section': return [[...thing.ends]]
    case 'opening': return thing.wall === undefined ? [around(thing.ends)] : [[...thing.ends]]
    case 'block': case 'floor': case 'apart': return [around(thing.ends)]
    case 'level': case 'room': case 'item': case 'unreadable': return []
  }
}

const around = ([[left, top], [right, bottom]]: readonly [Point, Point]): Point[] => [[left, top], [right, top], [right, bottom], [left, bottom], [left, top]]

function textOf(thing: Thing): string {
  switch (thing.kind) {
    case 'figure': case 'level': return thing.text
    case 'room': return thing.name
    case 'unreadable': return 'illisible'
    case 'section': return thing.name
    default: return ''
  }
}

/** What is under the tip and waits for the architect. A door lies on its wall: between things that are as near, the shortest line is meant, and a dot last. */
export function nearestMark(marks: readonly Mark[], [x, y]: Point, reach: number): Mark | null {
  const segments = ({ lines }: Mark) => lines.flatMap((line) => line.slice(1).map((b, i) => [line[i]!, b] as const))
  const near = marks.flatMap((mark) => {
    const gap = Math.min(Math.hypot(mark.at[0] - x, mark.at[1] - y), ...segments(mark).map(([a, b]) => toSegment([x, y], a, b)))
    return mark.of !== null && gap <= reach ? [{ mark, gap, long: lengthOf(segments(mark)) }] : []
  })
  const nearest = Math.min(...near.map(({ gap }) => gap))
  return near.filter(({ gap }) => gap <= nearest + reach * SAME).sort((a, b) => a.long - b.long)[0]?.mark ?? null
}

const lengthOf = (segments: ReadonlyArray<readonly [Point, Point]>) => (segments.length === 0 ? Infinity : segments.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0))

function toSegment([x, y]: Point, a: Point, b: Point): number {
  const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
  const along = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
  return Math.hypot(a[0] + along * dx - x, a[1] + along * dy - y)
}
