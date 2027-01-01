import type { Id, Point } from '../core/types'
import type { Body, Edge } from '../draw/faces'
import type { Piece, Shape } from '../shapes/types'

/** A place of the building: x and y in plan, z up, in metres. */
export type Place = readonly [x: number, y: number, z: number]

/** Where a croquis is looked at from. A flat surface stays flat in `see`, so hidden lines are removed in the same way for all. */
export interface Eye {
  /** Across, upwards and away from the viewer, in metres of the picture. Null behind the viewer. */
  see(place: Place): Edge['a'] | null
  /** The place that is seen there. */
  back(seen: Edge['a']): Place
  /** The direction from the viewer to the middle of the picture. */
  ahead: Place
  /** Lines that go away meet in the distance. */
  isPerspective: boolean
}

const RAD = Math.PI / 180
/** Nothing nearer than this is drawn, in metres. */
const NEAREST = 0.5

const clean = (value: number) => Math.round(value * 1e12) / 1e12
const turned = (degrees: number): Point => [clean(Math.cos(degrees * RAD)), clean(Math.sin(degrees * RAD))]

/** From straight above, the top of the page towards +y. */
export const fromAbove: Eye = { see: ([x, y, z]) => [x, y, -z], back: ([u, v, depth]) => [u, v, -depth], ahead: [0, 0, -1], isPerspective: false }

/** From far away. `towards` is the direction of sight in plan, `down` how much one looks down: 0 gives a façade. */
export function fromAfar(towards: number, down = 0): Eye {
  const [ax, ay] = turned(towards)
  const [flat, steep] = turned(down)
  return {
    see: ([x, y, z]) => {
      const away = x * ax + y * ay
      return [x * ay - y * ax, z * flat + away * steep, away * flat - z * steep]
    },
    back: ([u, v, depth]) => {
      const away = v * steep + depth * flat
      return [u * ay + away * ax, away * ay - u * ax, v * flat - depth * steep]
    },
    ahead: [ax * flat, ay * flat, -steep], isPerspective: false,
  }
}

/** The same view, with the distances counted from a place. */
export function startingAt({ see, back, ...eye }: Eye, place: Place): Eye {
  const start = see(place)![2]
  return {
    ...eye,
    see: (at) => {
      const seen = see(at)
      return seen && [seen[0], seen[1], seen[2] - start]
    },
    back: ([u, v, depth]) => back([u, v, depth + start]),
  }
}

/** From a place, looking at the horizon: upright lines stay upright. What is at `distance` keeps its size. */
export function fromPlace([ex, ey, ez]: Place, towards: number, distance: number): Eye {
  const [ax, ay] = turned(towards)
  return {
    see: ([x, y, z]) => {
      const away = (x - ex) * ax + (y - ey) * ay
      if (away < NEAREST) return null
      const size = distance / away
      // Turned over, the distance keeps flat surfaces flat.
      return [((x - ex) * ay - (y - ey) * ax) * size, ez + (z - ez) * size, distance - distance * size]
    },
    back: ([u, v, depth]) => {
      const size = 1 - depth / distance
      const [away, aside] = [distance / size, u / size]
      return [ex + away * ax + aside * ay, ey + away * ay - aside * ax, ez + (v - ez) / size]
    },
    ahead: [ax, ay, 0], isPerspective: true,
  }
}

/** A closed volume of a croquis, with what the drawing has to know of it. */
export interface Volume extends Pick<Piece, 'positions' | 'indices' | 'role' | 'layer' | 'finish'> {
  id: Id
  type: Shape['type']
  /** Surfaces that have it in common, and are in one plane, are one surface. */
  look: string
}

/** A volume as an eye sees it. Null when a part of it is behind the viewer. */
export function bodySeen({ see }: Eye, { id, type, look, positions, indices, role, layer, finish }: Volume): Body | null {
  const points = new Float64Array(positions.length)
  for (let i = 0; i < positions.length; i += 3) {
    const seen = see([positions[i]!, positions[i + 1]!, positions[i + 2]!])
    if (!seen) return null
    points.set(seen, i)
  }
  return { look: { key: look, role, type, finish }, shape: id, points, indices, layer, isClear: false }
}
