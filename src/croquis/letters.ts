import type { Spot } from '../draw/types'

/** The capitals of an architect's hand, one movement after the other. */
export interface Letter {
  /** Feet at 0, head at 1. */
  strokes: Spot[][]
  width: number
}

/**
 * Two figures for each place, across and up. The feet are at 2 and the head at 8. A word is one movement of the pen, and `~` rounds it.
 */
const SHAPES: Record<string, string> = {
  A: '023862 1444', B: '0802 ~083847463505 ~053554533202', C: '~57381705133253', D: '0802 ~08284755432202', E: '48080242 0535',
  F: '480802 0535', G: '~57381705133253 355553', H: '0802 5852 0555', I: '0802', J: '~3834221203', K: '0802 4804 1552', L: '080242',
  M: '0208346862', N: '02085258', O: '~38170513325365573828', P: '0802 ~083857563505', Q: '~38170513325365573828 4361', R: '0802 ~083857563505 2552',
  S: '~573817163554533203', T: '0858 2822', U: '~080412425458', V: '083268', W: '0822476288', X: '0852 5802', Y: '0835 683532', Z: '08580252',
  0: '~2806042244462818', 1: '072822', 2: '~07284746240202 0242', 3: '084825 ~2535444332221203', 4: '380444 3632', 5: '480805 ~052645432203',
  6: '~3816041232442504', 7: '084812', 8: '~2506183846250412324425', 9: '~1234463818062546',
  m: '0502 ~04152422 ~24354442', h: '0802 ~04253432', k: '0802 3503 1432', c: '~351504031232',
  '²': '~08192806 0626', '³': '~08192817 ~17160605', '°': '~1807162718', '±': '0646 2824 0343',
  ',': '1201', '.': '0203', ':': '0203 0506', ';': '1201 1516', "'": '1907', '"': '0907 1917', '!': '0804 0203', '?': '~07182847352423 2221',
<<<<<<< ours
  '-': '0535', '–': '0535', '+': '0545 2723', '=': '0646 0444', '/': '0149', '(': '~19060411', ')': '~09161401', '%': '0268 ~1807162718 ~5443526354',
  '×': '0633 3603', '·': '0506', '→': '0565 476543', '«': '160514 362534', '»': '061504 263524', '>': '061504', '<': '160514', '&': '0545 2723',
=======
  '-': '0535', '+': '0545 2723', '=': '0646 0444', '/': '0149', '(': '~19060411', ')': '~09161401', '%': '0268 ~1807162718 ~5443526354',
  '×': '0633 3603', '·': '0506', '→': '0565 476543', '«': '160514 362534', '»': '061504 263524', '>': '061504', '<': '160514', '&': '0545 2723', '©': '~482715234263756748 ~5646354454',
>>>>>>> theirs
}

/** Above the head or below the feet, from the middle of the letter. In the same squares. */
const MARKS: Record<string, readonly Spot[][]> = {
  '\u0300': [[[-1, 10.4], [0.7, 9]]],
  '\u0301': [[[-0.7, 9], [1, 10.4]]],
  '\u0302': [[[-1.2, 9], [0, 10.3], [1.2, 9]]],
  '\u0308': [[[-0.9, 9.2], [-0.9, 9.8]], [[0.9, 9.2], [0.9, 9.8]]],
  '\u0303': [[[-1.4, 9.2], [-0.5, 9.9], [0.5, 9.2], [1.4, 9.9]]],
  '\u0327': [[[0, 2], [0.7, 1.1], [-0.6, 0.3]]],
}

const FEET = 2
const HEIGHT = 6
const letters = new Map<string, Letter>()

/** One letter with its accents. Units keep their small letters: everything else is a capital. */
export function letterOf(character: string): Letter {
  const found = letters.get(character)
  if (found) return found
  const [base = '', ...marks] = character.normalize('NFD')
  const shape = (SHAPES[base] ?? SHAPES[base.toUpperCase()] ?? SHAPES['?']!).split(' ').map((word) => {
    const figures = [...word.replace('~', '')].map(Number)
    const places = Array.from({ length: figures.length >> 1 }, (_, i): Spot => [figures[2 * i]!, figures[2 * i + 1]!])
    return word.startsWith('~') ? rounded(places) : places
  })
  const width = Math.max(...shape.flat().map(([x]) => x))
  const above = marks.flatMap((mark) => MARKS[mark] ?? []).map((points) => points.map(([x, y]): Spot => [x + width / 2, y]))
  const letter = {
    strokes: [...shape, ...above].map((points) => points.map(([x, y]): Spot => [x / HEIGHT, (y - FEET) / HEIGHT])),
    width: width / HEIGHT,
  }
  letters.set(character, letter)
  return letter
}

/** Places between the given ones, on a line that turns without corners. */
function rounded(points: Spot[]): Spot[] {
  const at = (i: number) => points[Math.min(points.length - 1, Math.max(0, i))]!
  return points.flatMap((from, i): Spot[] => {
    if (i === points.length - 1) return [from]
    const [before, to, after] = [at(i - 1), at(i + 1), at(i + 2)]
    return [0, 0.5].map((t): Spot => {
      const mix = (k: 0 | 1) => 0.5 * (2 * from[k] + (to[k] - before[k]) * t + (2 * before[k] - 5 * from[k] + 4 * to[k] - after[k]) * t * t
        + (3 * from[k] - before[k] - 3 * to[k] + after[k]) * t * t * t)
      return [mix(0), mix(1)]
    })
  })
}
