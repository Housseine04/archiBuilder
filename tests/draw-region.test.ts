import { describe, expect, it } from 'vitest'
import type { Point } from '../src/core/types'
import { partsOf, region } from '../src/draw/region'
import type { Polygon } from '../src/plan/polygon'

/** Areas with parts thinner than a hair, as round walls and nearly parallel faces give them. Lengths in metres. */

const box = (left: number, bottom: number, right: number, top: number): Point[] => [[left, bottom], [right, bottom], [right, top], [left, top]]
const solid = (outer: Point[], ...holes: Point[][]): Polygon => ({ outer, holes })
const signed = (ring: readonly Point[]) => ring.reduce((sum, [x, y], i) => sum + x * ring.at(i - 1)![1] - y * ring.at(i - 1)![0], 0) / -2
const areaOf = (polygons: readonly Polygon[]) => polygons.reduce((sum, { outer, holes }) => sum + Math.abs(signed(outer)) - holes.reduce((gone, hole) => gone + Math.abs(signed(hole)), 0), 0)
const HAIR = 0.00005

describe('a part thinner than a hair', () => {
  it('leaves the rectangle that carries it', () => {
    // 10 × 4 = 40 m², and a spike of 0,05 mm × 2 m.
    const spike: Point[] = [[0, 0], [10, 0], [10, 4], [6 + HAIR, 4], [6 + HAIR, 6], [6, 6], [6, 4], [0, 4]]
    expect(areaOf(region([solid(spike)]))).toBeCloseTo(40.0001, 6)
  })

  it.each([0.00002, 0.00005, 0.0001])('leaves a gap of %f m between two walls, open at both ends', (gap) => {
    const walls = region([solid(box(0, 0, 3, 4)), solid(box(3 + gap, 0, 5, 4))])
    expect(walls).toHaveLength(2)
    expect(areaOf(walls)).toBeCloseTo(12 + 4 * (2 - gap), 6)
  })

  it('makes one area of walls less than 0,01 mm apart', () => {
    const [wall, ...others] = region([solid(box(0, 0, 3, 4)), solid(box(3.000005, 0, 5, 4))])
    expect(others).toEqual([])
    expect(wall!.holes).toEqual([])
    expect(areaOf([wall!])).toBeCloseTo(20, 4)
  })

  it('takes a strip of 0,05 mm out of a floor', () => {
    const halves = region([solid(box(0, 0, 10, 4))], [solid(box(6, -1, 6 + HAIR, 5))])
    expect(halves).toHaveLength(2)
    expect(areaOf(halves)).toBeCloseTo(40 - 4 * HAIR, 6)
  })

  it('leaves a yard whose corner touches another one', () => {
    // 10 × 10 less 2 × 2 and 3 × 3. The yards share the corner (4 ; 4), or miss it by a hair.
    for (const miss of [0, HAIR, -HAIR]) {
      const floor = region([solid(box(0, 0, 10, 10))], [solid(box(2, 2, 4, 4)), solid(box(4 + miss, 4 + miss, 7, 7))])
      expect(areaOf(floor)).toBeCloseTo(100 - 4 - (3 - miss) ** 2 + (miss < 0 ? miss ** 2 : 0), 5)
    }
  })

  it('leaves a round wall whose two faces follow other chords of the same circle', () => {
    const arc = (radius: number, pieces: number) => Array.from({ length: pieces + 1 }, (_, i): Point => [radius * Math.cos((i / pieces) * 2), radius * Math.sin((i / pieces) * 2)])
    const sector = (radius: number, pieces: number) => (radius ** 2 * pieces * Math.sin(2 / pieces)) / 2
    const ring = (outer: number, pieces: number) => solid([...arc(outer, pieces), ...arc(5, 60).reverse()])
    // The chords of 60 and 61 pieces of 5,30 m are never further apart than 5,30 × (1 − cos(1/60)) = 0,7 mm, and cross 120 times.
    const [both, ...others] = region([ring(5.3, 60), ring(5.3, 61)])
    expect(others).toEqual([])
    expect(areaOf([both!])).toBeGreaterThan(sector(5.3, 61) - sector(5, 60))
    expect(areaOf([both!])).toBeLessThan(5.3 ** 2 - sector(5, 60))
  })
})

describe('a line', () => {
  it('runs along a side from corner to corner, and is in one piece over points that do not turn it', () => {
    // The side of the second wall is 0,005 mm off the line: still the same line.
    const walls = [solid(box(2, 0, 5, 1)), solid(box(5, 0.000005, 7, 1))]
    expect(partsOf([[0, 0], [10, 0]], walls, 'inside')).toEqual([[[2, 0], [7, 0]]])
    expect(partsOf([[0, 0], [10, 0]], walls, 'outside')).toEqual([[[0, 0], [2, 0]], [[7, 0], [10, 0]]])
  })

  it('ends with the side that it follows, also when it is a little further from the corner than from the side', () => {
    // It crosses the middle of the side, and passes its two corners 0,013 mm above and below.
    const [from, to]: Point[] = [[0, 0.000013 * (5 / 3)], [10, -0.000013 * (5 / 3)]]
    const places = (side: 'inside' | 'outside') => partsOf([from!, to!], [solid(box(2, -1, 8, 0))], side).map((part) => [part[0]![0], part.at(-1)![0]])
    expect(places('inside').flat().map((x) => Number(x.toFixed(6)))).toEqual([2, 8])
    expect(places('outside').flat().map((x) => Number(x.toFixed(6)))).toEqual([0, 2, 8, 10])
  })
})

/** The same numbers at each run. */
function randomFrom(seed: number): (from: number, to: number) => number {
  let state = seed
  return (from, to) => {
    state = (state + 0x6d2b79f5) | 0
    let t = Math.imul(state ^ (state >>> 15), 1 | state)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return from + (((t ^ (t >>> 14)) >>> 0) / 2 ** 32) * (to - from)
  }
}

type Scene = { all: Polygon[]; taken: Polygon[] }
type Random = ReturnType<typeof randomFrom>
/** From 0,005 to 0,5 mm, as often near one as near the other, on either side. */
const thin = (random: Random) => 10 ** random(-5.3, -3.3) * Math.sign(random(-1, 1))

const scenes: Record<string, (random: Random) => Scene> = {
  'spikes and a bar across them': (random) => {
    const [x, width, height] = [random(1, 9), Math.abs(thin(random)), random(0.5, 4)]
    return { all: [solid([[0, 0], [10, 0], [10, 4], [x + width, 4], [x + width * random(0, 1), 4 + height], [x, 4], [0, 4]]), solid(box(x - 1, 4 + height / 2, x + 2, 9))], taken: [] }
  },
  'walls side by side': (random) => {
    let x = 0
    const all = Array.from({ length: 5 }, () => {
      const from = x + thin(random)
      x = from + random(0.1, 3)
      return solid(box(from, random(0, 1) < 0.5 ? 0 : thin(random), x, 4 + thin(random)))
    })
    return { all, taken: [solid(box(-1, 1 + thin(random), x + 1, 1 + thin(random) + 0.001))] }
  },
  'sides that are nearly parallel': (random) => ({
    all: Array.from({ length: 4 }, (_, y) => solid([[0, y], [10, y + thin(random)], [10, y + 1 + thin(random)], [random(0, 9), y + 1 + thin(random)], [0, y + 1]])),
    taken: [solid(box(2, -1, 2 + Math.abs(thin(random)), 6))],
  }),
  'corners that touch': (random) => {
    const square = () => {
      const [x, y, miss] = [Math.floor(random(0, 4)), Math.floor(random(0, 4)), random(0, 1) < 0.5 ? 0 : thin(random)]
      return solid(box(x + miss, y + miss, x + 1, y + 1))
    }
    return { all: [square(), square(), square(), square()], taken: [square()] }
  },
  'round walls on nearly the same circle': (random) => {
    const [radius, start] = [random(2, 9), random(0, 6)]
    const arc = (r: number, from: number, to: number, pieces: number) => Array.from({ length: pieces + 1 }, (_, i): Point => {
      const angle = start + from + ((to - from) * i) / pieces
      return [r * Math.cos(angle), r * Math.sin(angle)]
    })
    const wall = (outer: number, from: number) => solid([...arc(outer, from, 3, Math.floor(random(8, 50))), ...arc(radius - 0.3, 3, from, 12)])
    return { all: [wall(radius, 0), wall(radius + thin(random), random(0, 0.3))], taken: [solid([[0, 0], ...arc(radius, 0.5, 2, Math.floor(random(8, 30)))])] }
  },
}

type Side = readonly [from: Point, to: Point]
const sidesOf = (ring: readonly Point[]): Side[] => ring.map((to, i) => [ring.at(i - 1)!, to])
const allSides = ({ all, taken }: Scene) => [...all, ...taken].flatMap(({ outer, holes }) => [outer, ...holes].flatMap(sidesOf))
const isIn = ({ outer, holes }: Polygon, x: number, y: number) => [outer, ...holes].filter((ring) =>
  sidesOf(ring).filter(([a, b]) => a[1] > y !== b[1] > y && x < a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])).length % 2 === 1).length === 1
const isWanted = ({ all, taken }: Scene, x: number, y: number) => all.some((one) => isIn(one, x, y)) && !taken.some((one) => isIn(one, x, y))

/** The same area by another way: bands between the heights of all corners and crossings, in which every side is straight. */
function byBands(scene: Scene): number {
  const sides = allSides(scene)
  const heights = sides.flatMap(([a, b], i) => [a[1], ...sides.slice(i + 1).flatMap(([c, d]) => {
    const across = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])
    const t = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / across
    return t > 0 && t < 1 ? [a[1] + (b[1] - a[1]) * t] : []
  })]).sort((p, q) => p - q)
  let sum = 0
  for (let i = 1; i < heights.length; i++) {
    const height = heights[i]! - heights[i - 1]!
    if (height < 1e-12) continue
    const y = (heights[i]! + heights[i - 1]!) / 2
    const places = sides.filter(([a, b]) => a[1] > y !== b[1] > y).map(([a, b]) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])).sort((p, q) => p - q)
    for (let k = 1; k < places.length; k++) {
      const [from, to] = [places[k - 1]!, places[k]!]
      if (to - from > 1e-12 && isWanted(scene, (from + to) / 2, y)) sum += (to - from) * height
    }
  }
  return sum
}

describe.each(Object.entries(scenes))('a thousand areas with %s', (_, make) => {
  it('have the area that bands give, and hold the same places', () => {
    const wrong: string[] = []
    for (let seed = 0; seed < 1000; seed++) {
      const random = randomFrom(seed)
      const scene = make(random)
      const found = region(scene.all, scene.taken)
      const sides = allSides(scene)
      const length = sides.reduce((sum, [a, b]) => sum + Math.hypot(b[0] - a[0], b[1] - a[1]), 0)
      // Sides up to 0,01 mm apart are one side, so each metre of them can be off by 0,01 mm × 1 m.
      if (Math.abs(areaOf(found) - byBands(scene)) > 1e-5 * length) wrong.push(`${seed}: ${areaOf(found)} m²`)
      if (found.some(({ outer, holes }) => signed(outer) <= 0 || holes.some((hole) => signed(hole) >= 0))) wrong.push(`${seed}: a ring runs the wrong way`)
      for (let i = 0; i < 20; i++) {
        const [x, y] = [random(-2, 12), random(-2, 10)]
        const isNear = sides.some(([a, b]) => {
          const [dx, dy] = [b[0] - a[0], b[1] - a[1]]
          const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1)))
          return Math.hypot(a[0] + dx * t - x, a[1] + dy * t - y) < 2e-5
        })
        if (!isNear && found.some((one) => isIn(one, x, y)) !== isWanted(scene, x, y)) wrong.push(`${seed}: ${x} ${y}`)
      }
    }
    expect(wrong).toEqual([])
  }, 60_000)
})
