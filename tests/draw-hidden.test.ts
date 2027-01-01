import { describe, expect, test } from 'vitest'
import { elevationDrawing, planDrawing, sectionDrawing, type Drawing } from '../src/draw'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { depthBuffer, drawn, facetsOf, segmentsOf, type Dot, type Facet, type Pixels } from './draw-reading'
import { cpuTime } from './cpu-time'

/** Every view of the villa, compared with a picture of it made of pixels of 3 cm that knows nothing of the drawing code. */

const PIXEL = 0.03
/** Depth between two neighbouring pixels that must have a line between them, in metres, besides what the slope of a surface gives. */
const JUMP = 0.3
const villa = sampleVilla()
/** So large that no two lines of the building are too close to be told apart: 0,18 mm of paper are 0,9 mm. */
const LARGE = 5
const atLarge = { ...villa, settings: { ...villa.settings, scales: { ...villa.settings.scales, section: LARGE, elevation: LARGE } } }
const shaper = await createShaper()
shaper.update(villa)
const shapes = shaper.all()

interface View {
  name: string
  drawing: Drawing
  /** As it is printed, at the scale of the project. */
  sheet: Drawing
  facets: Facet[]
  pixels: Pixels
}

const facades = Object.values(villa.elevations).map(({ id, name, towards }): View => {
  const angle = (towards * Math.PI) / 180
  const [dx, dy] = [Math.cos(angle), Math.sin(angle)]
  const facets = facetsOf([...shapes.values()].filter(({ type }) => type !== 'item'), (x, y, z) => [x * dy - y * dx, z, x * dx + y * dy])
  return { name, drawing: drawn(elevationDrawing(atLarge, id, shapes)), sheet: drawn(elevationDrawing(villa, id, shapes)), facets, pixels: depthBuffer(facets, PIXEL) }
})

/** The sections of the villa follow an axis: "looks to the left of the direction from `from` to `to`". */
const sections = Object.values(villa.sections).map(({ id, name, from, to }): View => {
  const length = Math.hypot(to[0] - from[0], to[1] - from[1])
  const [dx, dy] = [(to[0] - from[0]) / length, (to[1] - from[1]) / length]
  const depth = (x: number, y: number) => (y - from[1]) * dx - (x - from[0]) * dy
  const facets = [...shapes.values()].flatMap((shape) => {
    // Furniture that the plane goes through is not cut in two: from its nearest point to its back, it stands behind the plane.
    const depths = shape.type === 'item' ? shape.pieces.flatMap(({ positions }) => Array.from({ length: positions.length / 3 }, (_, i) => depth(positions[3 * i]!, positions[3 * i + 1]!))) : []
    const [near, far] = [Math.min(...depths), Math.max(...depths)]
    const squeeze = near < 0 && far > 0 ? Math.max(far, (far - near) / 2) / (far - near) : 1
    return facetsOf([shape], (x, y, z) => [x * dx + y * dy, z, near < 0 && far > 0 ? (depth(x, y) - near) * squeeze : depth(x, y)])
  })
  return { name, drawing: drawn(sectionDrawing(atLarge, id, shapes)), sheet: drawn(sectionDrawing(villa, id, shapes)), facets, pixels: depthBuffer(facets, PIXEL, 0) }
})

const views = [...facades, ...sections].map((view) => [view.name, view] as const)

/** An air gap of 3 cm between two layers that are cut: closed further along the wall, so that nothing is seen through it. */
const isGap = (inside: Pixels['inside'], pixel: number) => !inside[pixel] && [-1, -2].some((step) => inside[pixel + step]) && [1, 2].some((step) => inside[pixel + step])

test.each(sections.map((view) => [view.name, view] as const))('%s: the air gap of a cut wall is empty', (_, { drawing, pixels: { columns, rows, inside, at } }) => {
  const lines = segmentsOf(drawing, 'edge', 'far-edge', 'opening', 'furniture')
  const across = crossingsOf(lines, 0)
  let count = 0
  const wrong: string[] = []
  for (let pixel = 2 * columns; pixel < (rows - 2) * columns; pixel++) {
    if (!isGap(inside, pixel) || !isGap(inside, pixel + columns) || !isGap(inside, pixel - columns)) continue
    count++
    const [u, v] = at(pixel % columns, Math.floor(pixel / columns))
    if (across(u, v, v + PIXEL)) wrong.push(`${u.toFixed(2)} ${v.toFixed(2)}`)
  }
  // 3 cm wide and several storeys high: at least 5 m on both sides of the building.
  expect(count).toBeGreaterThan(5 / PIXEL)
  expect(wrong).toEqual([])
})

describe.each(views)('%s', (_, { drawing, sheet, facets, pixels }) => {
  const lines = segmentsOf(drawing, 'cut', 'edge', 'far-edge', 'opening', 'furniture')

  test('on the sheet a line is only left out beside another one that is less than 0,18 mm away', () => {
    const printed = segmentsOf(sheet, 'cut', 'edge', 'far-edge', 'opening', 'furniture')
    // Not the strokes under the ground, nor the ticks of the heights, which stand on the left of what is above the ground.
    const left = facets.flatMap(({ corners }) => corners).reduce((least, [u, v]) => (v > 0.01 ? Math.min(least, u) : least), Infinity)
    const own = segmentsOf(drawing, 'edge', 'far-edge', 'furniture').filter((ends) => ends.every(([u, v]) => u > left - 0.01 && v > 0.01))
    expect(own.length).toBeGreaterThan(100)
    const far = own.flatMap(([a, b]) => {
      const steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.1)
      return Array.from({ length: steps + 1 }, (_, i): Dot => [a[0] + ((b[0] - a[0]) * i) / steps, a[1] + ((b[1] - a[1]) * i) / steps])
    }).filter((place) => !printed.some((line) => (distance(place, line) * 1000) / sheet.scale < 0.18 + 1e-6))
    expect(far.map((place) => place.map((value) => value.toFixed(3)).join(' '))).toEqual([])
  })

  test('there is a line wherever the depth jumps, so nothing visible is missing', () => {
    const { columns, rows, depth, facet, inside, at } = pixels
    const slope = (pixel: number) => (facet[pixel]! < 0 ? 0 : PIXEL * slopeOf(facets[facet[pixel]!]!))
    const isUnder = (pixel: number) => facet[pixel]! >= 0 && facets[facet[pixel]!]!.isUnderStair
    const jumps = (a: number, b: number) =>
      !inside[a] && !inside[b] && !isGap(inside, a) && !isGap(inside, b) && !(isUnder(a) && isUnder(b)) && depth[a] !== depth[b] && !(Math.abs(depth[a]! - depth[b]!) < JUMP + Math.max(slope(a), slope(b)))
    const across = crossingsOf(lines, 1)
    const up = crossingsOf(lines, 0)
    const missing: string[] = []
    let count = 0
    for (let row = 0; row < rows - 1; row++) {
      for (let column = 0; column < columns - 1; column++) {
        const pixel = row * columns + column
        const [u, v] = at(column, row)
        if (jumps(pixel, pixel + 1) && ++count && !across(v, u, u + PIXEL)) missing.push(`${u.toFixed(2)} ${v.toFixed(2)} across`)
        if (jumps(pixel, pixel + columns) && ++count && !up(u, v, v + PIXEL)) missing.push(`${u.toFixed(2)} ${v.toFixed(2)} up`)
      }
    }
    expect(count).toBeGreaterThan(500)
    expect(missing).toEqual([])
  })

  test('there is no line where the surface goes on, so nothing hidden is drawn', () => {
    const inFront = finder(facets, drawing.id.startsWith('section') ? 0 : -Infinity)
    const own = segmentsOf(drawing, 'edge', 'far-edge', 'furniture').filter((ends) => ends.every(([u, v]) => u > pixels.at(3, 0)[0] - 0.01 && v > 0.01))
    expect(own.length).toBeGreaterThan(100)
    const wrong = own.flatMap(([a, b]) => {
      const length = Math.hypot(b[0] - a[0], b[1] - a[1])
      if (length < 0.02) return []
      const [nx, ny] = [(a[1] - b[1]) / length, (b[0] - a[0]) / length]
      const middle: Dot = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
      const sides = [0.001, -0.001].map((step) => inFront([middle[0] + nx * step, middle[1] + ny * step]))
      // The outlines of cut material are no edges of what is seen behind it.
      if (sides.some(({ isCut }) => isCut)) return []
      return isOneSurface(sides[0]!, sides[1]!) ? [`${middle.map((value) => value.toFixed(3)).join(' ')} length ${length.toFixed(3)}`] : []
    })
    expect(wrong).toEqual([])
  })
})

test.each(facades.map((view) => [view.name, view] as const))('%s: each finish covers exactly what is seen of it', (_, { drawing, facets, pixels }) => {
  const { columns, rows, facet, at } = pixels
  const metres = ([x, y]: Dot): Dot => [((x - drawing.origin[0]) * drawing.scale) / 1000, ((y - drawing.origin[1]) * drawing.scale) / 1000]
  const areas = drawing.marks.flatMap((mark) => {
    if (mark.kind !== 'area' || mark.ink !== 'finish') return []
    const sides = mark.rings.flatMap((ring) => ring.map((from, i): [Dot, Dot] => [metres(from), metres(ring[(i + 1) % ring.length]!)]))
    return [{ colour: mark.colour!, sides }]
  })
  const tones = new Map<string, Map<string, number>>()
  const wrong: string[] = []
  let count = 0
  for (let row = 1; row < rows - 1; row++) {
    const [, v] = at(0, row)
    const crossings = areas.map(({ sides }) => sides.filter(([a, b]) => a[1] > v !== b[1] > v)
      .map(([a, b]) => a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1])).sort((p, q) => p - q))
    for (let column = 1; column < columns - 1; column++) {
      const pixel = row * columns + column
      const look = facet[pixel]! < 0 ? 'sky' : facets[facet[pixel]!]!.look
      // Pixels on the border of a surface can belong to either side.
      if ([1, -1, columns, -columns].some((step) => (facet[pixel + step]! < 0 ? 'sky' : facets[facet[pixel + step]!]!.look) !== look)) continue
      const [u] = at(column, row)
      const colours = areas.flatMap(({ colour }, i) => (crossings[i]!.filter((place) => place < u).length % 2 === 1 ? [colour] : []))
      if (colours.length !== (look === 'sky' ? 0 : 1)) wrong.push(`${u.toFixed(2)} ${v.toFixed(2)} ${look}: ${colours.length} surfaces`)
      const found = tones.get(look) ?? new Map<string, number>()
      if (look !== 'sky') tones.set(look, found.set(colours[0]!, 1))
      count++
    }
  }
  expect(count).toBeGreaterThan(80_000)
  expect(wrong).toEqual([])
  // One look, one colour, all over the façade.
  expect([...tones.values()].map((colours) => colours.size)).toEqual([...tones].map(() => 1))
})

test('each drawing of the villa takes less than 300 ms', () => {
  const makers = [
    ...Object.keys(villa.storeys).map((id) => () => planDrawing(villa, id)),
    ...Object.keys(villa.sections).map((id) => () => sectionDrawing(villa, id, shapes)),
    ...Object.keys(villa.elevations).map((id) => () => elevationDrawing(villa, id, shapes)),
  ]
  for (const make of makers) {
    // The best of three: other programs share the computer.
    const times = [1, 2, 3].map(() => {
      const start = cpuTime()
      make()
      return cpuTime() - start
    })
    expect(Math.min(...times)).toBeLessThan(300)
  }
})

function distance([x, y]: Dot, [[a, b], [c, d]]: [Dot, Dot]): number {
  const along = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2 || 1)))
  return Math.hypot(x - a - along * (c - a), y - b - along * (d - b))
}

/** Whether a line passes between two places of a row (axis 1) or of a column (axis 0). */
function crossingsOf(lines: readonly [Dot, Dot][], axis: 0 | 1): (level: number, from: number, to: number) => boolean {
  const other = axis === 0 ? 1 : 0
  const kept = new Map<number, number[]>()
  return (level, from, to) => {
    let places = kept.get(level)
    if (!places) {
      places = lines.filter(([a, b]) => a[axis] > level !== b[axis] > level)
        .map(([a, b]) => a[other] + ((b[other] - a[other]) * (level - a[axis])) / (b[axis] - a[axis]))
      kept.set(level, places)
    }
    return places.some((place) => place > from - 1e-4 && place < to + 1e-4)
  }
}

/** All that is in front at an exact place, with the glass of railings both there and taken away. */
function finder(facets: readonly Facet[], from: number): (at: Dot) => Hits {
  const size = 0.1
  const cells = new Map<string, Facet[]>()
  for (const facet of facets) {
    const [us, vs] = [facet.corners.map(([u]) => u), facet.corners.map(([, v]) => v)]
    if (Math.max(...facet.corners.map(([, , depth]) => depth)) < from) continue
    for (let i = Math.floor(Math.min(...us) / size); i <= Math.max(...us) / size; i++) {
      for (let j = Math.floor(Math.min(...vs) / size); j <= Math.max(...vs) / size; j++) {
        const cell = cells.get(`${i} ${j}`)
        if (cell) cell.push(facet)
        else cells.set(`${i} ${j}`, [facet])
      }
    }
  }
  return ([u, v]) => {
    const hits = (cells.get(`${Math.floor(u / size)} ${Math.floor(v / size)}`) ?? []).flatMap((facet): Hit[] => {
      const { corners: [a, b, c] } = facet
      const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
      const s = ((u - a[0]) * (c[1] - a[1]) - (v - a[1]) * (c[0] - a[0])) / area
      const t = ((b[0] - a[0]) * (v - a[1]) - (b[1] - a[1]) * (u - a[0])) / area
      const depth = a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2])
      return Math.abs(area) > 1e-12 && s >= 0 && t >= 0 && s + t <= 1 && depth >= from ? [{ facet, depth, isEnd: area < 0 }] : []
    }).sort((p, q) => p.depth - q.depth)
    return { near: hits[0] ?? null, behindGlass: hits.find(({ facet }) => !facet.isClear) ?? null, isCut: 2 * hits.filter(({ isEnd }) => isEnd).length > hits.length }
  }
}

interface Hit {
  facet: Facet
  depth: number
  /** Whether a volume ends here. */
  isEnd: boolean
}

interface Hits {
  near: Hit | null
  behindGlass: Hit | null
  isCut: boolean
}

function isOneSurface(a: Hits, b: Hits): boolean {
  const same = (p: Hit | null, q: Hit | null) => {
    if (!p || !q) return p === q
    return p.facet.look === q.facet.look && Math.abs(p.depth - q.depth) < 0.001 && turnBetween(p.facet, q.facet) > 0.9999
  }
  return same(a.near, b.near) && same(a.behindGlass, b.behindGlass)
}

/** The steepest change of depth over one metre of the picture. */
function slopeOf({ corners: [a, b, c] }: Facet): number {
  const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
  const [p, q] = [b[2] - a[2], c[2] - a[2]]
  return Math.hypot(p * (c[1] - a[1]) - q * (b[1] - a[1]), q * (b[0] - a[0]) - p * (c[0] - a[0])) / Math.abs(area)
}

function turnBetween(...facets: [Facet, Facet]): number {
  const [n, m] = facets.map(({ corners: [a, b, c] }) => {
    const [p, q] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]] as [number[], number[]]
    const cross = [p[1]! * q[2]! - p[2]! * q[1]!, p[2]! * q[0]! - p[0]! * q[2]!, p[0]! * q[1]! - p[1]! * q[0]!]
    const size = Math.hypot(...cross)
    return cross.map((value) => value / size)
  }) as [number[], number[]]
  return n[0]! * m[0]! + n[1]! * m[1]! + n[2]! * m[2]!
}
