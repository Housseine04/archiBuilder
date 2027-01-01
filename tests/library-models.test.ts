import { describe, expect, test } from 'vitest'
import { modelOf, models, sizeOf, type LibraryPiece } from '../src/library'
import { projectRooms, type Item, type Point } from '../src/project'
import { sampleVilla } from '../src/samples/villa'

const all = models.flatMap((model) => model.variants.map(({ id }) => ({ name: `${model.id}, ${id}`, model, variant: id })))

const corner = ({ positions }: LibraryPiece, i: number) => [positions[3 * i]!, positions[3 * i + 1]!, positions[3 * i + 2]!] as const

/** Sides of triangles that have no neighbour turning the other way. A closed volume has none. */
function openSides({ indices }: LibraryPiece): number {
  const sides = new Set<string>()
  let open = 0
  for (let i = 0; i < indices.length; i += 3) for (let k = 0; k < 3; k++) {
    const side = `${indices[i + k]}-${indices[i + ((k + 1) % 3)]}`
    if (sides.has(side)) open++
    sides.add(side)
  }
  for (const side of sides) if (!sides.has(side.split('-').reverse().join('-'))) open++
  return open
}

/** Volume of each separate body of a piece, positive when its faces look outwards. */
function volumes(piece: LibraryPiece): number[] {
  const parent = Array.from({ length: piece.positions.length / 3 }, (_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i]!)))
  for (let i = 0; i < piece.indices.length; i += 3) for (const k of [1, 2]) parent[root(piece.indices[i]!)] = root(piece.indices[i + k]!)
  const bodies = new Map<number, number>()
  for (let i = 0; i < piece.indices.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => corner(piece, piece.indices[i + k]!)) as [Triple, Triple, Triple]
    const volume = (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6
    const body = root(piece.indices[i]!)
    bodies.set(body, (bodies.get(body) ?? 0) + volume)
  }
  return [...bodies.values()]
}
type Triple = readonly [number, number, number]

/** How far the object goes from the centre of its place: sideways, forwards or backwards, and up. */
function reach(pieces: LibraryPiece[]): { side: number; depth: number; top: number; bottom: number } {
  const found = { side: 0, depth: 0, top: 0, bottom: Infinity }
  for (const piece of pieces) for (let i = 0; i < piece.positions.length / 3; i++) {
    const [x, y, z] = corner(piece, i)
    found.side = Math.max(found.side, Math.abs(x))
    found.depth = Math.max(found.depth, Math.abs(y))
    found.top = Math.max(found.top, z)
    found.bottom = Math.min(found.bottom, z)
  }
  return found
}

const triangles = (id: string, variant?: string) => modelOf(id)!.build(variant).reduce((sum, { indices }) => sum + indices.length / 3, 0)

describe('every object of the library', () => {
  test.each(all)('$name is made of closed volumes that face outwards', ({ model, variant }) => {
    for (const piece of model.build(variant)) {
      expect(openSides(piece)).toBe(0)
      expect(Math.min(...volumes(piece))).toBeGreaterThan(0)
      expect(Math.max(...piece.indices)).toBeLessThan(piece.positions.length / 3)
    }
  })

  test.each(all)('$name fills the size it announces, and no more', ({ model, variant }) => {
    const [width, depth, height] = sizeOf(model, variant)
    const { side, depth: deep, top, bottom } = reach(model.build(variant))
    const millimetre = 0.001
    expect(bottom).toBeGreaterThanOrEqual(-millimetre)
    for (const [real, announced] of [[2 * side, width], [2 * deep, depth], [top, height]] as const) {
      expect(real).toBeLessThanOrEqual(announced + millimetre)
      expect(real).toBeGreaterThan(announced * 0.95)
    }
  })

  test.each(all)('$name has a symbol in plan that stays inside its size', ({ model, variant }) => {
    const [width, depth] = sizeOf(model, variant)
    const lines = model.symbol(variant)
    expect(lines.length).toBeGreaterThan(0)
    for (const { points } of lines) for (const [x, y] of points) {
      expect(Math.abs(x)).toBeLessThanOrEqual(width / 2 + 1e-9)
      expect(Math.abs(y)).toBeLessThanOrEqual(depth / 2 + 1e-9)
    }
  })

  test.each(all)('$name takes the colour of the architect on a part of it only', ({ model, variant }) => {
    const pieces = model.build(variant)
    expect(pieces.some(({ tint }) => tint)).toBe(true)
    for (const { colour } of pieces) expect(colour).toMatch(/^#[0-9a-f]{6}$/)
  })

  test('has its own name, and shapes with their own names', () => {
    expect(new Set(models.map(({ id }) => id)).size).toBe(models.length)
    expect(new Set(models.map(({ name }) => name)).size).toBe(models.length)
    for (const { id, variants } of models) {
      expect(new Set(variants.map(({ id }) => id)).size, id).toBe(variants.length)
      expect(new Set(variants.map(({ name }) => name)).size, id).toBe(variants.length)
    }
  })
})

describe('what the architect chooses', () => {
  test('the first shape is the usual one, and replaces one that is not known any more', () => {
    const chair = modelOf('chair')!
    expect(chair.build()).toEqual(chair.build(chair.variants[0]!.id))
    expect(chair.build('gone')).toEqual(chair.build())
    expect(sizeOf(chair, 'gone')).toEqual(chair.size)
  })

  test('a table can become round, and a round one rectangular', () => {
    expect(sizeOf(modelOf('table-rect')!, 'round')).toEqual([1.1, 1.1, 0.75])
    expect(sizeOf(modelOf('table-round')!, 'rect')).toEqual([1.6, 0.9, 0.75])
  })

  test('a blue sofa keeps its black legs', () => {
    const [fabric, , legs] = modelOf('sofa')!.build()
    expect(fabric!.tint).toBe(true)
    expect(reach([fabric!]).side).toBeCloseTo(1.1, 3)
    expect(legs!.tint).toBe(false)
    expect(reach([legs!]).bottom).toBe(0)
  })

  test('a corner sofa on the left is the mirror of the one on the right', () => {
    const chaise = (variant: string) => {
      const points = modelOf('sofa')!.symbol(variant)[0]!.points
      const front = Math.min(...points.map(([, y]) => y))
      return points.filter(([, y]) => y === front).map(([x]) => x).sort((a, b) => a - b)
    }
    // The chaise longue is 0.92 m wide at the end of a sofa of 2.60 m: from 1.30 - 0.92 = 0.38 m to 1.30 m.
    expect(chaise('corner-right')[0]).toBeCloseTo(0.38)
    expect(chaise('corner-right')[1]).toBeCloseTo(1.3)
    expect(chaise('corner-left')[0]).toBeCloseTo(-1.3)
    expect(chaise('corner-left')[1]).toBeCloseTo(-0.38)
  })

  test('a bed shows its pillows at its back, one for each sleeper', () => {
    const pillows = (id: string) => modelOf(id)!.symbol().slice(1).filter(({ closed, points }) => closed && points.every(([, y]) => y > 0.5))
    expect(pillows('bed-double')).toHaveLength(2)
    expect(pillows('bed-single')).toHaveLength(1)
  })

  test('a stool goes under the top of the bar counter, and its seat is 0.34 m below it', () => {
    const [, , counter] = sizeOf(modelOf('bar-counter')!)
    const [, , stool] = sizeOf(modelOf('bar-stool')!)
    expect([counter, stool]).toEqual([1.1, 0.76])
    // A worktop of 0.04 m: 1.06 m are free under it.
    expect(reach([modelOf('bar-counter')!.build()[0]!]).bottom).toBeCloseTo(1.06, 3)
  })

  test('a bar counter shows neither a hob nor a sink: its top, and the line of the front under it', () => {
    expect(modelOf('bar-counter')!.symbol().map(({ closed }) => closed)).toEqual([true, false])
  })

  test('a washing machine and a dryer take the same place, one on the other or side by side', () => {
    expect(sizeOf(modelOf('washing-machine')!)).toEqual(sizeOf(modelOf('dryer')!))
    expect(sizeOf(modelOf('washing-machine')!, 'stacked')).toEqual([0.6, 0.6, 1.7])
  })

  test('chairs and sofas are light enough to furnish a whole building', () => {
    expect(triangles('chair')).toBeLessThan(300)
    for (const { id } of modelOf('sofa')!.variants) expect(triangles('sofa', id)).toBeLessThan(600)
  })
})

describe('the furniture of the sample villa', () => {
  const villa = sampleVilla()
  const items = Object.values(villa.elements).filter((element): element is Item => element.type === 'item')
  const rooms = projectRooms(villa)

  /** The rectangle of an item on the floor, 1 cm smaller all around, since furniture may touch a wall. */
  function outline(item: Item): Point[] {
    const [width, depth] = sizeOf(modelOf(item.model)!, item.variant)
    const [a, b] = [width / 2 - 0.01, depth / 2 - 0.01]
    const [cos, sin] = [Math.cos((item.rotation * Math.PI) / 180), Math.sin((item.rotation * Math.PI) / 180)]
    return [[-a, -b], [0, -b], [a, -b], [a, 0], [a, b], [0, b], [-a, b], [-a, 0]].map(([x, y]) => [item.at[0] + x! * cos - y! * sin, item.at[1] + x! * sin + y! * cos])
  }

  const inside = ([x, y]: Point, ring: readonly Point[]) => ring.reduce((odd, [x1, y1], i) => {
    const [x2, y2] = ring[(i + 1) % ring.length]!
    return y1 > y !== y2 > y && x < x1 + ((y - y1) * (x2 - x1)) / (y2 - y1) ? !odd : odd
  }, false)

  test('comes from the library', () => {
    expect(items.length).toBeGreaterThan(50)
    expect(items.filter(({ model }) => !modelOf(model))).toEqual([])
  })

  test('stands inside one room, without entering a wall', () => {
    const outside = items.filter((item) => {
      const onStorey = [...rooms.values()].filter(({ id, boundary }) => boundary && villa.elements[id]!.storey === item.storey)
      return !onStorey.some(({ boundary }) => outline(item).every((point) => inside(point, boundary!.outer)))
    })
    expect(outside.map(({ id, model }) => `${id}: ${model}`)).toEqual([])
  })

  test('does not overlap, except the chairs pushed under a table', () => {
    const box = (item: Item) => {
      const points = outline(item)
      return [Math.min(...points.map(([x]) => x)), Math.max(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y)), Math.max(...points.map(([, y]) => y))] as const
    }
    const solid = items.filter(({ model }) => model !== 'chair')
    const clashes = solid.flatMap((a, i) => solid.slice(i + 1).filter((b) => {
      if (a.storey !== b.storey) return false
      const [p, q] = [box(a), box(b)]
      return p[0] < q[1] && q[0] < p[1] && p[2] < q[3] && q[2] < p[3]
    }).map((b) => `${a.id} ${a.model} / ${b.id} ${b.model}`))
    expect(clashes).toEqual([])
  })
})
