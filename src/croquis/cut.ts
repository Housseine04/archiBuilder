/** The part of a ring where `side` is positive. `side` has to grow evenly in every direction. */
export function cutBy<T extends readonly [number, number]>(ring: readonly T[], side: (place: readonly [number, number]) => number): [number, number][] {
  return ring.flatMap((to, i): [number, number][] => {
    const from = ring.at(i - 1)!
    const [a, b] = [side(from), side(to)]
    const t = a / (a - b)
    return [
      ...(a >= 0 !== b >= 0 ? [[from[0] + (to[0] - from[0]) * t, from[1] + (to[1] - from[1]) * t] as [number, number]] : []),
      ...(b >= 0 ? [[to[0], to[1]] as [number, number]] : []),
    ]
  })
}
