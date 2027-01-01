import { boxesMeet, type Polygon } from '../plan/polygon'
import { boxOf, line, ringsOf } from './paper'
import { partsOf, region } from './region'
import type { Mark, Spot } from './types'

/** Marks without what some shapes hide. Everything is on paper. A text that is partly hidden is left out. */
export function uncovered(marks: readonly Mark[], covers: readonly Polygon[]): Mark[] {
  if (covers.length === 0) return [...marks]
  const placed = covers.map((polygon) => ({ polygon, box: boxOf([line('edge', polygon.outer)]) }))
  return marks.flatMap((mark): Mark[] => {
    const box = boxOf([mark])
    const near = placed.filter((cover) => boxesMeet(cover.box, box)).map(({ polygon }) => polygon)
    if (near.length === 0) return [mark]
    if (mark.kind === 'area') {
      const [outer = [], ...holes] = mark.rings as [number, number][][]
      return region([{ outer, holes }], near).map((polygon) => ({ ...mark, rings: [polygon.outer, ...polygon.holes] }))
    }
    const lines = ringsOf(mark).map(({ points, closed }) => (closed ? [...points, points[0]!] : points) as [number, number][])
    if (lines.every((points) => partsOf(points, near, 'inside').length === 0)) return [mark]
    if (mark.kind === 'text') return []
    return lines.flatMap((points) => partsOf(points, near, 'outside')).map((points: Spot[]): Mark => ({ ...line(mark.ink, points), ...('colour' in mark && mark.colour ? { colour: mark.colour } : {}) }))
  })
}
