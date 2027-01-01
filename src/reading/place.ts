import type { Point, Sheet } from '../core/types'
import { clean } from '../core/values'
import { turned } from '../edit/plane'
import { axisOf, type Axis, type Span } from './axis'
import { figureOf, metres, unitOfThickness } from './figures'
import { scaleOf, type Measure, type Scale } from './scale'
import type { Part, Place, Reading } from './types'

/** What Claude's eye misses at each point: a share of the longest side of the drawing. */
const EYE = 0.0025
/** A figure this close to a direction of the sheet belongs to it: aside for along. */
const STRAIGHT = 0.03

export interface Placing {
  place: Place
  scale: Scale
  /** Written figures that the others contradict, with the length that the others give. */
  disputed: ReadonlyArray<{ measure: Measure; length: number }>
}

/** In pixels: below this, two points of a reading may be the same point of the drawing. */
export const eyeOf = (parts: readonly Part[]): number => {
  const [left, top, right, bottom] = parts[0]!.box
  return EYE * Math.max(right - left, bottom - top)
}

/** The figures along one direction of a picture. Up is positive. */
export function spansOf({ measures }: Scale, axis: 'across' | 'up', near: number): Span[] {
  const [i, j, sign] = axis === 'across' ? [0, 1, 1] as const : [1, 0, -1] as const
  return measures.flatMap(({ figure: { id, ends: [a, b] }, length }) => {
    const [along, aside] = [Math.abs(a[i] - b[i]), Math.abs(a[j] - b[j])]
    return aside <= Math.max(along * STRAIGHT, near) && along > near ? [{ id, from: sign * a[i], to: sign * b[i], length, line: (a[j] + b[j]) / 2 }] : []
  })
}

/** Figures inside the building and around it meet through the walls whose thickness is written: from face to face. */
function wallSpans({ things, unit }: Reading, spans: readonly Span[], axis: 'across' | 'up', metresPerPixel: number, near: number): Span[] {
  const [i, j, sign] = axis === 'across' ? [0, 1, 1] as const : [1, 0, -1] as const
  const ends = spans.flatMap(({ from, to }) => [from, to])
  const isEnd = (at: number) => ends.some((end) => Math.abs(end - at) <= near)
  return things.flatMap((thing) => {
    const figure = thing.kind === 'wall' && thing.thickness ? figureOf(thing.thickness) : null
    if (thing.kind !== 'wall' || !figure || !(figure.unit ?? unit)) return []
    const length = metres(figure, figure.unit ?? unitOfThickness(thing.thickness, unit)!)
    const wide = length / metresPerPixel
    return thing.points.slice(1).flatMap((b, n): Span[] => {
      const a = thing.points[n]!
      if (Math.abs(a[i] - b[i]) > Math.abs(a[j] - b[j]) * STRAIGHT) return []
      const at = (sign * (a[i] + b[i])) / 2
      const faces = thing.role === 'external' ? [[at - wide, at], [at, at + wide]] as const : [[at - wide / 2, at + wide / 2]] as const
      // Each wall has a line of its own: its faces join the ends of the figures that they are seen at.
      return faces.flatMap(([from, to]) => (isEnd(from) && isEnd(to) ? [{ id: thing.id, from, to, length, line: NaN }] : []))
    })
  })
}

/** Whether the architect laid the sheet down in the building. At 0, 0 and straight, only its scale was given. */
export const isLaid = ({ placed }: Sheet): boolean => placed !== undefined && (placed.rotation !== 0 || placed.at[0] !== 0 || placed.at[1] !== 0)

/** Lays a sheet out with its own figures. Null when nothing gives its scale. */
export function placingOf(reading: Reading, parts: readonly Part[], sheet: Sheet): Placing | null {
  const scale = scaleOf(reading, sheet)
  if (!scale) return null
  const near = eyeOf(parts)
  const [across, up] = (['across', 'up'] as const).map((axis) => {
    const spans = spansOf(scale, axis, near)
    return axisOf([...spans, ...wallSpans(reading, spans, axis, scale.metresPerPixel, near)], scale.metresPerPixel, near)
  }) as [Axis, Axis]
  const disputed = [...across.disputed, ...up.disputed].flatMap(({ id, length }) => {
    const measure = scale.measures.find(({ figure }) => figure.id === id)
    return measure ? [{ measure, length }] : []
  })
  const { placed } = sheet
  // The architect has laid this sheet down: its corner stays where it was put.
  const corner: Point = [across.metres(0), up.metres(-(sheet.size?.[1] ?? 0))]
  const shift: Point = placed ? [placed.at[0] - corner[0], placed.at[1] - corner[1]] : [0, 0]
  const turn = placed?.rotation ?? 0
  return { scale, disputed, place: shifted(placeOf(across, up, scale.metresPerPixel, near, (at) => (placed && turn !== 0 ? turned(at, placed.at, turn) : at), turn), shift) }
}

/** What the figures of both directions give together. */
export function placeOf(across: Axis, up: Axis, metresPerPixel: number, near: number, lay: Place['lay'] = (at) => at, turn = 0): Place {
  const precision = Math.ceil(near * metresPerPixel * 100) / 100
  const measured = ([x, y]: Point): Point => [across.metres(x), up.metres(-y)]
  const closest = (from: number, written: readonly number[]) => written.reduce<number | undefined>((best, one) => (Math.abs(one - from) <= Math.min(precision, best === undefined ? Infinity : Math.abs(best - from)) ? one : best), undefined)
  const exact = (at: Point) => measured(at).map((from, i) => closest(from, i === 0 ? across.written : up.written))
  return {
    metresPerPixel, precision, measured, lay, turn, written: [across.written, up.written],
    isWritten: (at) => exact(at).every((found) => found !== undefined),
    metres(at) {
      const [x, y] = exact(at).map((found, i) => found ?? Math.round(measured(at)[i as 0 | 1] * 100) / 100) as [number, number]
      return [x, y]
    },
  }
}

/** From the axes of the project back to the pixels of a sheet, to show where something was. */
export const onSheet = ({ lay, measured, turn, metresPerPixel }: Place) => (wanted: Point): Point => {
  let at: Point = [0, 0]
  // The scale changes a little from one figure to the next: each step leaves a few hundredths of the last one.
  for (let step = 0; step < 6; step++) {
    const now = lay(measured(at))
    const [dx, dy] = turned([wanted[0] - now[0], wanted[1] - now[1]], [0, 0], -turn)
    at = [at[0] + dx / metresPerPixel, at[1] - dy / metresPerPixel]
  }
  return [Math.round(at[0]), Math.round(at[1])]
}

/** The same place, further along. */
export function shifted(place: Place, [dx, dy]: Point): Place {
  if (dx === 0 && dy === 0) return place
  const moved = ([x, y]: Point): Point => [clean(x + dx), clean(y + dy)]
  return {
    ...place, metres: (at) => moved(place.metres(at)), measured: (at) => moved(place.measured(at)),
    written: [place.written[0].map((x) => clean(x + dx)), place.written[1].map((y) => clean(y + dy))],
  }
}
