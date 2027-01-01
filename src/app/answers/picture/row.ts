import { decimal, distance } from '../../../core/french'
import type { Point } from '../../../core/types'
import { clean } from '../../../core/values'
import { PAPER } from '../constants'
import { blank, type Dim, type Picture, type Size } from './types'

/** Figures that follow each other, with what one calls them. */
export interface Row {
  name: string
  figures: readonly number[]
}

/** Two rows of figures at one scale, so that one sees where they part. What one has and the other has not is filled in. */
export function rowPicture([above, below]: readonly [Row, Row], size: Size): Picture {
  const [left, right] = [PAPER.label, size.width - PAPER.label]
  const sums = [above, below].map(({ figures }) => figures.reduce((sum, figure) => sum + figure, 0))
  const scale = (right - left) / Math.max(...sums)
  const heights = [size.height * 0.36, size.height * 0.76]
  const on = (at: number, row: number): Point => [left + at * scale, heights[row]!]
  const dims = [above, below].flatMap(({ figures }, row): Dim[] => {
    let at = 0
    return figures.map((figure) => ({ from: on(at, row), to: on((at += figure), row), text: decimal(figure), feet: [] }))
  })
  const [short, long] = [Math.min(...sums), Math.max(...sums)]
  const [x, end] = [left + short * scale, left + long * scale]
  const row = sums[0]! < sums[1]! ? 0 : 1
  const difference = clean(long - short)
  return {
    ...blank(size), dims,
    apart: difference === 0 ? '' : `M${x} ${heights[0]! - 9}H${end}V${heights[1]! + 9}H${x}Z`,
    names: [
      ...[above, below].map(({ name }, i) => ({ at: [left, heights[i]! - PAPER.dim - 4] as const, text: name, anchor: 'start' as const, tone: 'quiet' as const })),
      ...(difference === 0 ? [] : [{ at: [right, heights[row]! + (row === 0 ? -14 : 28)] as const, text: `écart ${distance(difference)}`, anchor: 'end' as const, tone: 'new' as const }]),
    ],
  }
}
