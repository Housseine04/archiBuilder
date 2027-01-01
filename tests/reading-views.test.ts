import { inflateSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { elevationDrawing, pageOf, planDrawing, sectionDrawing } from '../src/draw'
import { newCode, pictureOf, sizeOf, tokensOf, viewsOf, partOf } from '../src/reading'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Grey } from '../src/sheets/raster'
import { drawn } from './draw-reading'
import { scanOf } from './reading-sheet'

/** The sheets are drawn and looked at pixel by pixel: longer than usual on a busy machine. */
const SLOW = { timeout: 60_000 }

const villa = sampleVilla()
/** The largest side of a straight sheet, in pixels. An A2 sheet has 5.05 pixels for 1 mm. */
const WIDE = 3000
const ground = scanOf(drawn(pageOf(villa, drawn(planDrawing(villa, 'ground')))), WIDE)
const views = viewsOf(ground, newCode)

describe('what Claude looks at on a sheet of the villa', () => {
  test('the plan takes at most six pictures and less than 10,000 tokens', SLOW, () => {
    const { parts } = views
    expect(parts.length).toBeGreaterThan(1)
    expect(parts.length).toBeLessThanOrEqual(6)
    // One block is 28 × 28 pixels, and a picture has at most 1,568 of them: 6 × 1,568 = 9,408.
    const tokens = parts.map((part) => {
      const { width, height } = sizeOf(part)
      expect(Math.ceil(width / 28) * 28).toBeLessThanOrEqual(1568)
      expect(Math.ceil(height / 28) * 28).toBeLessThanOrEqual(1568)
      expect(tokensOf(part)).toBe(Math.ceil(width / 28) * Math.ceil(height / 28))
      return tokensOf(part)
    })
    expect(Math.max(...tokens)).toBeLessThanOrEqual(1568)
    expect(tokens.reduce((sum, one) => sum + one, 0)).toBeLessThan(10_000)
  })

  test('every figure around the plan is on one of them, at least 10 pixels high', SLOW, () => {
    const { parts, legible } = views
    expect(legible).toBeGreaterThan(0.95)
    const figures = ground.texts.filter(({ text }) => /^\d+,\d+$/.test(text))
    expect(figures.length).toBeGreaterThan(40)
    const shown = figures.filter(({ at: [x, y], height }) => parts.some(({ box: [left, top, right, bottom], width }) =>
      x > left + 15 && x < right - 15 && y > top + 15 && y < bottom - 15 && (height * width) / (right - left) >= 10))
    expect(shown.length / figures.length).toBeGreaterThan(0.95)
  })

  test('the section and the façades stay within the same limits', SLOW, async () => {
    const shaper = await createShaper()
    shaper.update(villa)
    const sheets = [
      sectionDrawing(villa, 'A', shaper.all()), elevationDrawing(villa, 'south', shaper.all()), planDrawing(villa, 'first'), planDrawing(villa, 'second'),
    ].map((drawing) => scanOf(drawn(pageOf(villa, drawn(drawing))), WIDE))
    shaper.dispose()
    for (const sheet of sheets) {
      const { parts, legible } = viewsOf(sheet, newCode)
      expect(parts.length).toBeLessThanOrEqual(6)
      expect(parts.reduce((sum, part) => sum + tokensOf(part), 0)).toBeLessThan(10_000)
      expect(legible).toBeGreaterThan(0.9)
    }
  })

  test('each picture is a small PNG with its code written below the drawing', SLOW, async () => {
    const { parts } = views
    for (const part of parts.slice(0, 2)) {
      const png = await pictureOf(partOf(ground, part), part)
      // A result of a connector holds about 150,000 signs, and 3 bytes take 4 of them.
      expect((png.length * 4) / 3).toBeLessThan(150_000)
      const { width, height, rows } = readPng(png)
      expect([width, height]).toEqual([sizeOf(part).width, part.height + 28])
      const strip = rows.slice(part.height + 1)
      expect(strip.flat().filter((shade) => shade < 0.5).length).toBeGreaterThan(300)
    }
    expect(new Set(parts.map(({ code }) => code)).size).toBe(parts.length)
  })
})

describe('other sheets', () => {
  const blank = (width: number, height: number): Grey => ({ width, height, data: new Float32Array(width * height).fill(240) })

  test('an empty sheet takes one picture', () => {
    const { parts } = viewsOf(blank(1200, 800), newCode)
    expect(parts).toHaveLength(1)
  })

  test('a small sheet with large figures takes one picture too', () => {
    const sheet = blank(900, 600)
    // Three bars that are 24 pixels high and 9 wide, as large as figures can be.
    for (const x of [300, 315, 330]) for (let y = 200; y < 224; y++) sheet.data.fill(20, y * 900 + x, y * 900 + x + 9)
    expect(viewsOf(sheet, newCode).parts).toHaveLength(1)
  })

  test('codes have no letter that looks like another one', () => {
    for (let i = 0; i < 50; i++) expect(newCode()).toMatch(/^[ACDEFHJKLMNPRTXY3479]{4}$/)
  })
})

/** Shades from 0 to 1. */
function readPng(png: Uint8Array): { width: number; height: number; rows: number[][] } {
  const view = new DataView(png.buffer, png.byteOffset)
  const [width, height, bits] = [view.getUint32(16), view.getUint32(20), png[24]!]
  const start = 8 + 25
  const raw = inflateSync(png.subarray(start + 8, start + 8 + view.getUint32(start)))
  const line = Math.ceil((width * bits) / 8) + 1
  const rows = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => {
    const byte = raw[y * line + 1 + Math.floor((x * bits) / 8)]!
    return ((byte >> (8 - bits - ((x * bits) % 8))) & ((1 << bits) - 1)) / ((1 << bits) - 1)
  }))
  return { width, height, rows }
}
