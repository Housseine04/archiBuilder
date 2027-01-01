/** Dimensions are printed to the centimetre, or to its half when they are exactly that, as with a layer of 14,5 cm. In metres. */
const CENTIMETRE = 0.01
const HALF = CENTIMETRE / 2
/** Closer than this to a figure, a length is that figure. Lengths that are only calculated, as along an oblique wall, seldom are. In metres. */
const EXACT = 2e-5

/**
 * Lengths that follow each other, as they are printed: together they are as long as what is printed of the whole. What
 * rounding leaves goes to the lengths that it changes the least, and never to a length that is exact.
 */
export function printed(lengths: readonly number[], whole?: number): number[] {
  const isExact = (length: number) => Math.abs(length - Math.round(length / HALF) * HALF) < EXACT
  // Counted in halves.
  const rounded = (length: number) => (isExact(length) ? Math.round(length / HALF) : 2 * Math.round(length / CENTIMETRE))
  const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0)
  const figures = lengths.map(rounded)
  const isFree = lengths.map((length) => !isExact(length))
  if (!isFree.includes(true)) isFree.fill(true)
  let rest = (whole === undefined ? rounded(sum(lengths)) : Math.round(whole / HALF)) - sum(figures)
  while (rest !== 0) {
    const step = Math.sign(rest) * Math.min(2, Math.abs(rest))
    const errorOf = (i: number) => (figures[i]! + step > 0 ? Math.abs(figures[i]! + step - lengths[i]! / HALF) : Infinity)
    const best = figures.map((_, i) => i).filter((i) => isFree[i]).reduce((a, b) => (errorOf(b) < errorOf(a) ? b : a))
    figures[best]! += step
    rest -= step
  }
  return figures.map((figure) => figure * HALF)
}

/** The lengths between places that follow each other. */
export const between = (places: readonly number[]): number[] => places.slice(1).map((place, i) => place - places[i]!)

/** The same where a longer chain prints some of these places: what is printed between two of them adds up to its figure. */
export function printedWithin(places: readonly number[], longer: readonly number[], figures: readonly number[]): number[] {
  return longer.slice(1).flatMap((end, i) =>
    printed(between(places.filter((place) => place >= longer[i]! && place <= end)), figures[i]))
}
