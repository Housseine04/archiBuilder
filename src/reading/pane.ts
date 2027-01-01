import type { Ink } from './ink'
import type { Box } from './types'

/** A line of the frame runs along this share of the sheet, even when the sheet is not quite straight. */
const WHOLE_LINE = 0.85
const SLANT = 2
/** A title block takes less of the sheet than this. Larger than that, it is another drawing. */
const MOST_BLOCK = 0.3

/** The sheet without its title block: what is beyond a line of the frame that runs along the whole drawing. */
export function drawingPane(ink: Ink, whole: Box): Box {
  const [left, right] = between(whole[0], whole[2], linesOf(whole[3] - whole[1], whole[0], whole[2], (x, i) => isDark(ink, x, whole[1] + i)))
  const [top, bottom] = between(whole[1], whole[3], linesOf(right - left, whole[1], whole[3], (y, i) => isDark(ink, left + i, y)))
  return [left, top, right, bottom]
}

const isDark = ({ width, dark }: Ink, x: number, y: number) => dark[y * width + x] === 1

function linesOf(length: number, from: number, to: number, isDrawn: (at: number, i: number) => boolean): number[] {
  const lines: number[] = []
  for (let at = from + SLANT; at < to - SLANT; at++) {
    let missing = length * (1 - WHOLE_LINE)
    for (let i = 0; i < length && missing >= 0; i++) {
      let isThere = false
      for (let aside = -SLANT; aside <= SLANT && !isThere; aside++) isThere = isDrawn(at + aside, i)
      if (!isThere) missing--
    }
    if (missing >= 0) lines.push(at)
  }
  return lines
}

/** The widest part between two lines, when what is left out is small. */
function between(from: number, to: number, lines: readonly number[]): [number, number] {
  const ends = [from, ...lines, to]
  let widest: [number, number] = [from, from]
  ends.slice(1).forEach((end, i) => {
    if (end - ends[i]! > widest[1] - widest[0]) widest = [ends[i]!, end]
  })
  return widest[1] - widest[0] >= (to - from) * (1 - MOST_BLOCK) ? widest : [from, to]
}
