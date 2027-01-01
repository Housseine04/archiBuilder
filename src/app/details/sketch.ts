/** Sizes of the small pictures of this folder, in their own units, which are the pixels of a panel. None of them says anything about a building. */
export const SKETCH = {
  width: 340,
  /** Between two lines of figures, and from the drawing to the first one. */
  row: 22,
  /** What the figures on the left and on the right take. */
  side: 42,
  /** A figure is left out where it has less room than this. */
  figure: 30,
}

export interface Box {
  left: number
  right: number
  /** Heights go up. */
  low: number
  high: number
}

/** Puts metres on a picture. */
export interface Frame {
  /** Units of the picture for one metre. */
  scale: number
  x(metres: number): number
  y(metres: number): number
}

/** The largest scale at which a box of metres fits between the margins, in the middle of them. */
export function frameOf({ left, right, low, high }: Box, place: { width: number; height: number; side: number; above: number; below: number }): Frame {
  const [across, up] = [place.width - 2 * place.side, place.height - place.above - place.below]
  const scale = Math.min(across / (right - left), up / (high - low))
  const start = place.width / 2 - (scale * (left + right)) / 2
  const floor = place.above + up / 2 + (scale * (low + high)) / 2
  return { scale, x: (metres) => start + scale * metres, y: (metres) => floor - scale * metres }
}

/**
 * Where to draw things of which some places are not known: these are spread between the known ones, so that one sees that they are there.
 * The list is in the order in which things follow each other.
 */
export function spread(places: ReadonlyArray<number | undefined>, [start, end]: readonly [number, number]): number[] {
  const at: number[] = []
  for (let i = 0; i < places.length; i++) {
    const one = places[i]
    if (one !== undefined) {
      at.push(one)
      continue
    }
    const from = at.at(-1) ?? start
    const next = places.findIndex((other, k) => k > i && other !== undefined)
    const [to, count] = [next < 0 ? end : places[next]!, (next < 0 ? places.length : next) - i + 1]
    at.push(from + (to - from) / count)
  }
  return at
}
