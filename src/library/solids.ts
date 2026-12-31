import { loft, type Mesh, type Spot } from './mesh'

/** A rectangle with rounded corners, centred, anticlockwise from above, with `steps` flat sides per corner. */
export function rectangle(width: number, depth: number, z: number, radius = 0, steps = 1): Spot[] {
  const [a, b] = [width / 2, depth / 2]
  if (radius <= 0) return [[-a, -b, z], [a, -b, z], [a, b, z], [-a, b, z]]
  const r = Math.min(radius, a, b)
  const corners = [[a - r, r - b, -90], [a - r, b - r, 0], [r - a, b - r, 90], [r - a, r - b, 180]] as const
  return corners.flatMap(([x, y, from]) => Array.from({ length: steps + 1 }, (_, i): Spot => {
    const angle = ((from + (90 * i) / steps) * Math.PI) / 180
    return [x + r * Math.cos(angle), y + r * Math.sin(angle), z]
  }))
}

export function ellipse(width: number, depth: number, z: number, sides: number): Spot[] {
  return Array.from({ length: sides }, (_, i): Spot => {
    const angle = (2 * Math.PI * (i + 0.5)) / sides
    return [(width / 2) * Math.cos(angle), (depth / 2) * Math.sin(angle), z]
  })
}

/** A box standing on `z`, centred on x and y. */
export const box = (width: number, depth: number, height: number, z = 0): Mesh =>
  loft([rectangle(width, depth, z), rectangle(width, depth, z + height)])

interface Soft {
  z?: number
  /** Rounding of the vertical edges. */
  corner?: number
  /** Bevel along the top and the bottom. */
  edge: number
  steps?: number
}

/** A box with softened edges. */
export function soft(width: number, depth: number, height: number, { z = 0, corner = 0, edge, steps = 1 }: Soft): Mesh {
  const ring = (inset: number, level: number) =>
    rectangle(width - 2 * inset, depth - 2 * inset, z + level, corner && Math.max(corner - inset, corner / 3), steps)
  return loft([ring(edge, 0), ring(0, edge), ring(0, height - edge), ring(edge, height)])
}

export const cylinder = (radius: number, height: number, sides: number, z = 0, top = radius): Mesh =>
  loft([ellipse(2 * radius, 2 * radius, z, sides), ellipse(2 * top, 2 * top, z + height, sides)])

/** A turned shape around the z axis, from a profile of [radius, height] going up on the outside. */
export const turned = (profile: ReadonlyArray<readonly [radius: number, z: number]>, sides: number): Mesh =>
  loft(profile.map(([radius, z]) => ellipse(2 * radius, 2 * radius, z, sides)))

/** A round bar along a path. `end` is the radius at the far end. */
export function bar(path: readonly Spot[], radius: number, sides: number, end = radius): Mesh {
  const less = (a: Spot, b: Spot): Spot => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
  const unit = (a: Spot): Spot => { const l = Math.hypot(...a); return [a[0] / l, a[1] / l, a[2] / l] }
  const cross = (a: Spot, b: Spot): Spot => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]
  const directions = path.map((_, i) => unit(less(path[Math.min(i + 1, path.length - 1)]!, path[Math.max(i - 1, 0)]!)))
  let across: Spot = Math.abs(directions[0]![2]) > 0.9 ? [1, 0, 0] : [0, 0, 1]
  return loft(path.map((at, i) => {
    const along = directions[i]!
    const second = unit(cross(along, across))
    across = cross(second, along)
    const r = radius + ((end - radius) * i) / (path.length - 1)
    return Array.from({ length: sides }, (_, k): Spot => {
      const angle = (2 * Math.PI * (k + 0.5)) / sides
      const [u, v] = [r * Math.cos(angle), r * Math.sin(angle)]
      return [at[0] + u * across[0] + v * second[0], at[1] + u * across[1] + v * second[1], at[2] + u * across[2] + v * second[2]]
    })
  }))
}

/** A leg cut level at both ends, however much it leans. */
export function leg(top: Spot, foot: Spot, radius: number, end: number, sides: number): Mesh {
  const ring = ([x, y, z]: Spot, r: number) => ellipse(2 * r, 2 * r, z, sides).map(([dx, dy]): Spot => [x + dx, y + dy, z])
  return loft([ring(foot, end), ring(top, radius)])
}

/** The same thing at the four corners of a rectangle, such as legs. */
export const corners = (x: number, y: number, make: (x: number, y: number) => Mesh): Mesh[] =>
  [make(-x, -y), make(x, -y), make(x, y), make(-x, y)]
