import { expect, test } from 'vitest'
import type { Point } from '../src/core'
import { area, contains, signedArea, type Polygon } from '../src/plan/polygon'
import { union } from '../src/plan/arrangement'
import { buildRoof } from '../src/roofs/build'
import { outlineOf, pushed } from '../src/roofs/footprint'
import { aboveCeiling } from '../src/roofs/under'
import type { RoofForm, SideForm } from '../src/roofs/types'
import { build, thickness } from './roofs-sample'
import { isClosed, volume } from './shapes-building'

/** Always the same numbers for the same seed. */
const numbers = (seed: number) => () => {
  seed = (seed + 0x6d2b79f5) | 0
  let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
  return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
}

/** One to five rectangles together, or a shape with 3 to 12 oblique sides, with or without a courtyard. */
function shape(next: () => number, kind: number): Polygon {
  const whole = (from: number, to: number) => from + Math.floor(next() * (to - from + 1))
  if (kind === 0) {
    const boxes = Array.from({ length: whole(1, 5) }, (): Polygon => {
      const [x, y, width, depth] = [whole(0, 10), whole(0, 10), whole(2, 9), whole(2, 9)]
      return { outer: [[x, y], [x + width, y], [x + width, y + depth], [x, y + depth]], holes: [] }
    })
    return union(boxes).sort((a, b) => area(b) - area(a))[0]!
  }
  const count = kind === 1 ? whole(3, 12) : whole(6, 12)
  const around = (corners: number, size: () => number, turn: number): Point[] => Array.from({ length: corners }, (_, i) => {
    const [angle, far] = [(turn * 2 * Math.PI * (i + 0.8 * next())) / corners, size()]
    return [10 + far * Math.cos(angle), 10 + far * Math.sin(angle)]
  })
  return { outer: around(count, () => 3.5 + 6.5 * next(), 1), holes: kind === 1 ? [] : [around(4, () => 1.2, -1)] }
}

const KINDS = ['one slope', 'several slopes', 'gables', 'overhangs', 'everything'] as const

function sideOf(next: () => number, kind: (typeof KINDS)[number], slope: number): SideForm {
  const own = { slope, overhang: 0, gable: 0, upper: null }
  switch (kind) {
    case 'one slope': return own
    case 'several slopes': return { ...own, slope: [20, 30, 45, 60][Math.floor(next() * 4)]! }
    case 'gables': return { ...own, slope: next() < 0.3 ? null : slope }
    case 'overhangs': return { ...own, overhang: next() }
    case 'everything': return {
      slope: next() < 0.2 ? null : 15 + 60 * next(), overhang: next(), gable: next() < 0.15 ? 1 : 0,
      upper: next() < 0.2 ? { from: 1, slope: 10 + 20 * next() } : null,
    }
  }
}

test('500 random outlines: every place is covered once, and every layer is closed', { timeout: 120_000 }, () => {
  const refused: string[] = []
  for (let seed = 0; seed < 500; seed++) {
    const next = numbers(seed)
    const { outer, holes } = shape(next, seed % 3)
    const kind = KINDS[Math.floor(seed / 3) % KINDS.length]!
    const slope = [30, 35.5, 45, 60][Math.floor(next() * 4)]!
    let side = 0
    const rings = [outer, ...holes].map((points) => ({ points, sides: points.map(() => side++) }))
    const form: RoofForm = {
      rings, top: 3, flatAbove: kind === 'everything' && next() < 0.1 ? 1.5 : null, eaves: 'plumb', layers: [0.05, 0.25], windows: [], dormers: [],
      sides: new Map(Array.from({ length: side }, (_, i) => [i, sideOf(next, kind, slope)])),
    }
    const answer = buildRoof(form)
    if (!answer.ok) {
      refused.push(`${kind}: ${answer.reason}`)
      continue
    }
    const print = pushed(outlineOf(form), ({ form: own }) => own?.overhang ?? 0)
    const edges = print.loops.map((loop): Polygon => ({ outer: loop.map(({ point }) => print.points[point]!), holes: [] }))
    const surface = edges.reduce((total, { outer: edge }) => total + signedArea(edge), 0)
    for (const planes of answer.made.surfaces) {
      expect(planes.reduce((total, { polygon }) => total + area(polygon), 0), `outline ${seed}`).toBeCloseTo(surface, 4)
      for (let i = 0; i < 25; i++) {
        const point: Point = [-1 + 22 * next(), -1 + 22 * next()]
        const isInside = edges.filter((edge) => contains(edge, point)).length % 2 === 1
        expect(planes.filter(({ polygon }) => contains(polygon, point)).length, `outline ${seed} at ${point.join(' ')}`).toBe(isInside ? 1 : 0)
      }
    }
    for (const solid of [...answer.made.layers, aboveCeiling(answer.made, 200)]) expect([isClosed(solid), volume(solid) > 0], `outline ${seed}`).toEqual([true, true])
  }
  // Overhangs of slopes and gables of all kinds that cover a courtyard of 2 m can have no edge in common.
  expect(refused.filter((reason) => reason !== 'everything: ses débords se rejoignent dans un endroit trop étroit')).toEqual([])
  expect(refused.length).toBeLessThan(5)
})

/** An L or a T at right angles, whose sides have one of two slopes, sometimes with a gable at each end. */
function house(next: () => number) {
  const halves = (from: number, to: number) => from + Math.floor(next() * (2 * (to - from) + 1)) / 2
  const [width, depth, start, wing] = [halves(12, 16), halves(5, 7), halves(2, 5), halves(3, 6)]
  const end = depth + halves(1, 6)
  const isT = next() < 0.5
  const points: Point[] = isT
    ? [[0, 0], [width, 0], [width, depth], [start + wing, depth], [start + wing, end], [start, end], [start, depth], [0, depth]]
    : [[0, 0], [width, 0], [width, depth], [wing, depth], [wing, end], [0, end]]
  const gables = isT && next() < 0.3 ? [1, 4, 7] : []
  const [flat, steep] = [[30, 45], [40, 60], [35, 50], [15, 45]][Math.floor(next() * 4)] as [number, number]
  const overhang = [0, 0.3, 0.5][Math.floor(next() * 3)]!
  return { points, sides: points.map((_, i) => ({ slope: gables.includes(i) ? null : next() < 0.5 ? flat : steep, overhang })) }
}

test('400 ordinary houses: none is refused, every side has its slope, and no layer is too thin or too thick', { timeout: 60_000 }, () => {
  for (let seed = 0; seed < 400; seed++) {
    const { points, sides } = house(numbers(seed))
    const roof = build(points, sides, { layers: [0.1, 0.2] })
    const sloped = sides.flatMap(({ slope }, i) => (slope === null ? [] : [{ side: i, upright: 0.3 / Math.cos((slope * Math.PI) / 180) }]))
    const [least, most] = thickness(roof)
    expect(least, `house ${seed}`).toBeGreaterThan(Math.min(...sloped.map(({ upright }) => upright)) - 1e-3)
    expect(most, `house ${seed}`).toBeLessThan(Math.max(...sloped.map(({ upright }) => upright)) + 1e-3)
    for (const surface of roof.surfaces) {
      expect([...new Set(surface.flatMap((plane) => plane.sides))].sort(), `house ${seed}`).toEqual(sloped.map(({ side }) => side))
    }
    expect(roof.layers.every((layer) => isClosed(layer) && volume(layer) > 0), `house ${seed}`).toBe(true)
  }
})
