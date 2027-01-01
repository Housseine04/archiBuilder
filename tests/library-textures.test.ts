import { describe, expect, test } from 'vitest'
import { finishLibrary, textureOf, type Texture } from '../src/library'
import { sampleVilla } from '../src/samples/villa'
import { cpuTime } from './cpu-time'

const PIXELS = 512
const look = (id: string, pixels = PIXELS): Texture => textureOf(finishLibrary.find((finish) => finish.id === id)!, pixels)
const chosen = (colour: string) => [1, 3, 5].map((i) => parseInt(colour.slice(i, i + 2), 16))
const lightAt = ({ colour, pixels }: Texture, x: number, y: number) => {
  const i = 4 * (y * pixels + x)
  return (colour[i]! + colour[i + 1]! + colour[i + 2]!) / 3
}

/** Average difference between two neighbouring columns or rows. */
function step(texture: Texture, from: number, to: number, along: 'columns' | 'rows'): number {
  let sum = 0
  for (let k = 0; k < texture.pixels; k++) {
    sum += Math.abs(along === 'columns' ? lightAt(texture, from, k) - lightAt(texture, to, k) : lightAt(texture, k, from) - lightAt(texture, k, to))
  }
  return sum / texture.pixels
}

/** Lengths of the runs of values above a limit, in a line that closes on itself. */
function runs(line: number[], limit: number): number[] {
  const start = line.findIndex((value, i) => value > limit && line.at(i - 1)! <= limit)
  const found: number[] = []
  let length = 0
  for (let i = 0; i < line.length; i++) {
    if (line[(start + i) % line.length]! > limit) length++
    else if (length) { found.push(length); length = 0 }
  }
  return length ? [...found, length] : found
}

describe('the finishes offered to the architect', () => {
  test('each has its own name and a colour', () => {
    expect(new Set(finishLibrary.map(({ id }) => id)).size).toBe(finishLibrary.length)
    expect(new Set(finishLibrary.map(({ name }) => name)).size).toBe(finishLibrary.length)
    for (const { colour } of finishLibrary) expect(colour).toMatch(/^#[0-9a-f]{6}$/)
  })

  test('cover façades, frames, floors and walls', () => {
    const count = (pattern: string) => finishLibrary.filter((finish) => finish.pattern === pattern).length
    expect({ brick: count('brick'), concrete: count('concrete'), render: count('render'), wood: count('wood'), metal: count('metal'), glass: count('glass'), tiles: count('tiles'), paint: count('plain') })
      .toEqual({ brick: 4, concrete: 2, render: 3, wood: 3, metal: 4, glass: 2, tiles: 3, paint: 3 })
  })

  test('a finish of the sample villa with the same identifier looks the same', () => {
    const shared = finishLibrary.filter(({ id }) => sampleVilla().finishes[id])
    expect(shared.length).toBeGreaterThan(5)
    for (const { id, pattern, colour } of shared) expect(sampleVilla().finishes[id]).toMatchObject({ pattern, colour })
  })
})

describe('every texture', () => {
  const all = finishLibrary.map((finish) => ({ id: finish.id, finish, texture: textureOf(finish, PIXELS) }))

  test.each(all)('$id repeats without a seam', ({ texture }) => {
    const last = texture.pixels - 1
    for (const along of ['columns', 'rows'] as const) {
      const inside = Math.max(...Array.from({ length: last }, (_, i) => step(texture, i, i + 1, along)))
      expect(step(texture, last, 0, along)).toBeLessThanOrEqual(inside + 0.5)
    }
  })

  test.each(all)('$id keeps the colour chosen by the architect', ({ finish, texture }) => {
    // Joints change the average of a brick wall, so a brick is measured on its own, below.
    if (finish.pattern === 'brick') return
    const sum = [0, 0, 0]
    for (let i = 0; i < texture.colour.length; i++) if (i % 4 < 3) sum[i % 4]! += texture.colour[i]!
    chosen(finish.colour).forEach((value, k) => expect(Math.abs(sum[k]! / texture.pixels ** 2 - value)).toBeLessThan(2))
  })

  test.each(all)('$id has no light or dark area that would show its repeats from afar', ({ texture }) => {
    // The square cut in 4 x 4 parts: each is as light as the whole, within 2.5 %.
    const part = texture.pixels / 4
    const sums = new Array<number>(16).fill(0)
    for (let y = 0; y < texture.pixels; y++) for (let x = 0; x < texture.pixels; x++) sums[Math.floor(y / part) * 4 + Math.floor(x / part)]! += lightAt(texture, x, y)
    const average = sums.reduce((a, b) => a + b) / 16
    for (const sum of sums) expect(Math.abs(sum / average - 1)).toBeLessThan(0.025)
  })

  test.each(all)('$id has a relief that faces the viewer', ({ texture: { normal, colour } }) => {
    if (!normal) return
    expect(normal.length).toBe(colour.length)
    for (let i = 0; i < normal.length; i += 400) {
      const [x, y, z] = [0, 1, 2].map((k) => normal[i + k]! / 127.5 - 1) as [number, number, number]
      expect(z).toBeGreaterThan(0)
      expect(Math.hypot(x, y, z)).toBeCloseTo(1, 1)
    }
  })

  test('is the same each time', () => {
    expect(look('brick-red')).toEqual(look('brick-red'))
  })
})

describe('at real size', () => {
  test('a brick measures 21 x 6.5 cm, with its joint', () => {
    const red = look('brick-red', 1024)
    const metre = red.pixels / red.size
    const across = (y: number) => Array.from({ length: red.pixels }, (_, x) => lightAt(red, x, y))
    const rowAverage = Array.from({ length: red.pixels }, (_, y) => across(y).reduce((a, b) => a + b) / red.pixels)
    const middle = (line: number[]) => (Math.max(...line) + Math.min(...line)) / 2

    // On red bricks the joints are lighter. 1.98 m / 26 courses = 7.6 cm, of which 6.5 cm of brick and 1.1 cm of joint.
    expect(red.size).toBeCloseTo(1.98)
    const beds = runs(rowAverage, middle(rowAverage))
    expect(beds).toHaveLength(26)
    const joint = beds.reduce((a, b) => a + b) / 26 / metre
    expect(joint).toBeGreaterThan(0.008)
    expect(joint).toBeLessThan(0.014)
    expect(red.size / 26 - joint).toBeCloseTo(0.065, 2)

    // 1.98 m / 9 bricks = 22 cm, of which 21 cm of brick and 1 cm of joint. Read over the middle of one course.
    const course = Array.from({ length: 20 }, (_, i) => across(Math.round((red.size / 26 / 2) * metre) - 10 + i))
    const line = course[0]!.map((_, x) => course.reduce((sum, row) => sum + row[x]!, 0) / course.length)
    const ends = runs(line, middle(line))
    expect(ends).toHaveLength(9)
    expect(red.size / 9 - ends.reduce((a, b) => a + b) / 9 / metre).toBeCloseTo(0.21, 2)
  })

  test('the face of the bricks has the colour chosen by the architect', () => {
    const { colour } = finishLibrary.find(({ id }) => id === 'brick-red')!
    const red = look('brick-red')
    const [courses, metre] = [26, red.pixels / red.size]
    const sum = [0, 0, 0]
    let count = 0
    for (let course = 0; course < courses; course++) {
      const y = Math.round((course + 0.5) * (red.size / courses) * metre)
      for (let brick = 0; brick < 9; brick++) for (let dx = -20; dx <= 20; dx++) {
        const x = Math.round((brick + (course % 2 ? 1 : 0.5)) * (red.size / 9) * metre) + dx
        const i = 4 * (y * red.pixels + (x % red.pixels))
        for (let k = 0; k < 3; k++) sum[k]! += red.colour[i + k]!
        count++
      }
    }
    chosen(colour).forEach((value, k) => expect(Math.abs(sum[k]! / count - value)).toBeLessThan(4))
  })

  test('tiles are 60 cm wide and formwork ties 60 cm apart', () => {
    // 2.40 m / 4 = 0.60 m.
    const white = look('tiles-white')
    const line = Array.from({ length: white.pixels }, (_, x) => -lightAt(white, x, Math.round(white.pixels / 8)))
    expect(white.size / runs(line, (Math.max(...line) + Math.min(...line)) / 2).length).toBeCloseTo(0.6)
    const concrete = look('concrete-light', 1024)
    const ties = Array.from({ length: concrete.pixels }, (_, x) => -lightAt(concrete, x, Math.round(concrete.pixels / 8)))
    expect(concrete.size / runs(ties, (Math.max(...ties) + Math.min(...ties)) / 2).length).toBeCloseTo(0.6)
  })
})

describe('light on the material', () => {
  test('paint and glass are flat, and glass lets the light through', () => {
    expect(look('paint-white').normal).toBeNull()
    expect(look('glass').normal).toBeNull()
    expect(look('paint-white').colour[3]).toBe(255)
    expect(look('glass').colour[3]).toBeLessThan(128)
  })

  test('zinc shines like metal, black and white metal like paint', () => {
    expect(look('zinc').metalness).toBeGreaterThan(0.5)
    expect(look('aluminium').metalness).toBeGreaterThan(0.5)
    expect(look('metal-black').metalness).toBe(0)
    expect(look('metal-white').metalness).toBe(0)
  })
})

test.each(['brick-red', 'concrete-light', 'render-white', 'oak', 'stone', 'zinc'])('%s takes less than 60 ms', (id) => {
  const times = Array.from({ length: 6 }, () => {
    const start = cpuTime()
    look(id)
    return cpuTime() - start
  })
  expect(Math.min(...times)).toBeLessThan(60)
})
