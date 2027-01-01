import { wayFrom } from './net'

type Triple = readonly [number, number, number]

const less = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const cross = (a: Triple, b: Triple): Triple => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]

/**
 * Where two parts of a volume touch along a line, gives each part its own points there, so that every edge belongs to two
 * triangles, and no more. Adds the new points to `positions`, and gives the triangles.
 */
export function apart(positions: number[], triangles: readonly number[]): number[] {
  const corner = (one: number, step: number) => one - (one % 3) + ((one + step) % 3)
  const wayOf = (one: number) => wayFrom(triangles[one]!, triangles[corner(one, 1)]!)
  if (new Set(triangles.map((_, one) => wayOf(one))).size === triangles.length) return [...triangles]

  const edges = new Map<number, number[]>()
  for (let one = 0; one < triangles.length; one++) {
    const key = wayOf(one)
    const same = edges.get(key)
    if (same) same.push(one)
    else edges.set(key, [one])
  }

  const at = (one: number): Triple => [positions[3 * triangles[one]!]!, positions[3 * triangles[one]! + 1]!, positions[3 * triangles[one]! + 2]!]
  /** The corners of triangles that share a point form groups. */
  const group = triangles.map((_, one) => one)
  const head = (one: number): number => (group[one] === one ? one : (group[one] = head(group[one]!)))
  for (const same of edges.values()) {
    const others = edges.get(wayFrom(triangles[corner(same[0]!, 1)]!, triangles[same[0]!]!)) ?? []
    for (const one of same) {
      const other = same.length === 1 ? others[0] : behind(one, others)
      if (other === undefined) continue
      group[head(one)] = head(corner(other, 1))
      group[head(corner(one, 1))] = head(other)
    }
  }
  const owners = new Map<number, number>()
  const numbers = new Map<number, number>()
  return triangles.map((point, one) => {
    const own = head(one)
    if (!owners.has(point)) owners.set(point, own)
    if (owners.get(point) === own) return point
    const number = numbers.get(own) ?? positions.push(...at(one)) / 3 - 1
    numbers.set(own, number)
    return number
  })

  /** Of the triangles on the other side of an edge, the first one that is met as one turns around the edge through the matter. */
  function behind(one: number, others: readonly number[]): number | undefined {
    const along = less(at(corner(one, 1)), at(one))
    const size = Math.hypot(...along)
    const away = less(at(corner(one, 2)), at(one))
    const side = cross(along, away)
    const turned = (other: number) => {
      const to = less(at(corner(other, 2)), at(one))
      // `side` looks outwards, so that the matter is the other way round.
      const angle = -Math.atan2(dot(to, side) / size, dot(to, away) - (dot(to, along) * dot(away, along)) / size ** 2)
      return angle > 1e-9 ? angle : angle + 2 * Math.PI
    }
    return others.length === 0 ? undefined : others.reduce((best, other) => (turned(other) < turned(best) ? other : best))
  }
}
