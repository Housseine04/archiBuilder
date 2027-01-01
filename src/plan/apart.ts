import { elementNames, grouped } from '../core/french'
import type { Element, Point, Project } from '../core/types'
import { boxOf, type Box } from './polygon'

const pointsOf = (element: Element): readonly Point[] =>
  ('path' in element ? element.path.points : 'outline' in element ? element.outline.points : 'at' in element ? [element.at] : [])

const both = (a: Box, b: Box): Box =>
  ({ minX: Math.min(a.minX, b.minX), minY: Math.min(a.minY, b.minY), maxX: Math.max(a.maxX, b.maxX), maxY: Math.max(a.maxY, b.maxY) })
const longerSide = ({ minX, minY, maxX, maxY }: Box) => Math.max(maxX - minX, maxY - minY)
const gapBetween = (a: Box, b: Box) =>
  Math.hypot(Math.max(0, a.minX - b.maxX, b.minX - a.maxX), Math.max(0, a.minY - b.maxY, b.minY - a.maxY))
const middleOf = (values: number[]) => values.toSorted((a, b) => a - b)[values.length >> 1]!

/** Names what is further from the rest of the building than the rest is long, and than some metres: most often a slip of the hand. Null when nothing is. */
export function farFromTheRest(project: Project, least = 0): string | null {
  const all = Object.values(project.elements).flatMap((element) => {
    const points = pointsOf(element)
    if (points.length === 0) return []
    const box = boxOf(points)
    return [{ element, box, at: [(box.minX + box.maxX) / 2, (box.minY + box.maxY) / 2] as const }]
  })
  if (all.length === 0) return null
  const [x, y] = [middleOf(all.map(({ at }) => at[0])), middleOf(all.map(({ at }) => at[1]))]
  const fromMiddle = ({ at }: (typeof all)[number]) => Math.hypot(at[0] - x, at[1] - y)
  all.sort((a, b) => fromMiddle(a) - fromMiddle(b))
  const around: Box[] = []
  for (const { box } of all) around.push(around.length === 0 ? box : both(around.at(-1)!, box))
  // The rest is at least half of the building.
  for (let count = all.length - 1; count >= all.length / 2; count--) {
    const [rest, far] = [around[count - 1]!, all.slice(count)]
    const gap = Math.min(...far.map(({ box }) => gapBetween(box, rest)))
    if (gap > Math.max(least, longerSide(rest))) return `ce qui est à plus de ${grouped(Math.floor(gap))} m du reste du bâtiment : ${elementNames(project, far.map(({ element }) => element))}`
  }
  return null
}
