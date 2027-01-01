import type { Point } from '../../core/types'
import { bend } from '../mesh'
import { piece, type Size } from '../model'
import type { Model } from '../types'
import { bodyOf, BUILDS, type BuildId } from './builds'
import type { Figure, Paint, Painted } from './figures'
import { CUTS, hairColour, lookOf, skinColour } from './looks'
import { outlineOf, type Fineness } from './outline'
import type { Garment, Look, Person, Silhouette } from './types'

/** What is calculated once for each key. */
function once<T>(make: (key: string) => T): (key: string) => T {
  const known = new Map<string, T>()
  return (key) => {
    const value = known.get(key) ?? make(key)
    known.set(key, value)
    return value
  }
}

/** Where a figure stands, the middle of the room that it takes at the height of its soles, and its size. */
function extentOf(painted: Painted): { foot: readonly [number, number, number]; size: Size } {
  const [low, high] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
  for (const [, { positions }] of painted) positions.forEach((value, i) => {
    low[i % 3] = Math.min(low[i % 3]!, value)
    high[i % 3] = Math.max(high[i % 3]!, value)
  })
  const [left, front, floor, right, back, top] = [low[0]!, low[1]!, low[2]!, high[0]!, high[1]!, high[2]!]
  return { foot: [(left + right) / 2, (front + back) / 2, floor], size: [right - left, back - front, top - floor] }
}

/** A façade may be enlarged. On a plan, a person is a few millimetres wide. */
const SEEN: Fineness = { corner: 0.0025, hole: 0.0006 }
const ON_PLAN: Fineness = { corner: 0.01, hole: Infinity }

/** How round a calf is, as a part of a knee, and how far a back is behind the hips, as a part of their depth. */
const AROUND = { calf: 1.2, back: 1.15 }

export function personOf(figure: Figure): Person {
  const look = (variant?: string): Look => lookOf(variant, (build) => figure.looks.find((one) => one.build === build) ?? figure.looks[0]!)
  // Another cut must not move the person, so the room that it takes is that of all its cuts together.
  const extents = once((build) => extentOf(CUTS.flatMap(({ id }) => figure.make(build as BuildId, id))))

  /** On its place. */
  const made = (build: string, cut: Look['cut']): Painted => {
    const [x, y, z] = extents(build).foot
    return figure.make(build as BuildId, cut).map(([paint, mesh]) => [paint, bend(mesh, (p) => [p[0] - x, p[1] - y, p[2] - z])])
  }

  const clothes = (variant?: string): Garment[] => {
    const own = look(variant)
    return figure.clothes(own.build as BuildId).map((garment) => ({ ...garment, colour: (garment.part === 'first' ? undefined : own[garment.part]) ?? garment.colour }))
  }

  const silhouettes = once((key): Silhouette => {
    const [build, cut, x, y] = key.split('/') as [string, Look['cut'], string, string]
    const [dx, dy] = [Number(x), Number(y)]
    return outlineOf(made(build, cut).map(([, { positions, indices }]) => ({
      indices, points: Array.from({ length: positions.length / 3 }, (_, i): Point => [positions[3 * i]! * dy - positions[3 * i + 1]! * dx, positions[3 * i + 2]!]),
    })), SEEN)
  })

  const symbols = once((key): ReturnType<Model['symbol']> => {
    const [build, cut] = key.split('/') as [string, Look['cut']]
    const fromAbove = (painted: Painted) => outlineOf(painted.map(([, { positions, indices }]) => ({
      indices, points: Array.from({ length: positions.length / 3 }, (_, i): Point => [positions[3 * i]!, positions[3 * i + 1]!]),
    })), ON_PLAN)
    const painted = made(build, cut)
    // What hides the trunk from above is the hair.
    return [painted, painted.filter(([paint]) => paint === 'hair')].flatMap((part) =>
      fromAbove(part).map(({ outer }) => ({ points: outer, closed: true })))
  })

  return {
    id: figure.id, name: figure.name, group: 'Personnes',
    get size() { return extents(figure.looks[0]!.build).size },
    variants: figure.looks.map(({ build }) => ({ id: build, name: BUILDS[build as BuildId].name })),
    look, clothes,
    sizeOf: (variant) => extents(look(variant).build).size,
    build(variant) {
      const { build, skin, cut, tone } = look(variant)
      const garments = clothes(variant)
      const colourOf = (paint: Paint) => (paint === 'skin' ? skinColour(skin) : paint === 'hair' ? hairColour(tone) : garments.find(({ part }) => part === paint)?.colour ?? paint)
      const painted = made(build, cut)
      // One piece for each colour that can be chosen.
      return [...new Set(painted.map(([paint]) => paint))].map((paint) => piece(colourOf(paint), paint === 'first', ...painted.flatMap(([own, mesh]) => (own === paint ? [mesh] : []))))
    },
    symbol(variant) {
      const { build, cut } = look(variant)
      return symbols(`${build}/${cut}`)
    },
    silhouette(variant, [x, y]) {
      const { build, cut } = look(variant)
      const length = Math.hypot(x, y)
      return silhouettes([build, cut, (x / length).toFixed(4), (y / length).toFixed(4)].join('/'))
    },
    sits: figure.sits ? {
      ...figure.sits,
      fit(variant) {
        const { build } = look(variant)
        const { hips, thigh, knees } = bodyOf(build as BuildId)
        return { hips: -extents(build).foot[1], behind: hips[1] * AROUND.back, calves: thigh - knees * AROUND.calf }
      },
    } : null,
    isAgainstWall: figure.isAgainstWall ?? false,
  }
}
