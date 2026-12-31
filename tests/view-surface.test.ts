import { inflateSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { box } from '../e2e/fixtures/house'
import { skinOf } from '../src/view/crease'
import { createPng } from '../src/view/png'

describe('the surface of a volume', () => {
  // A box has 6 faces of 4 corners, 12 edges, and no line across its faces.
  test('keeps the sharp corners of a box', () => {
    const { positions, indices } = box('body', null, [0, 0, 0], [2, 1, 3])
    const skin = skinOf(positions, indices)
    expect(skin.positions.length / 3).toBe(24)
    expect(skin.edges.length / 6).toBe(12)
    for (let i = 0; i < skin.normals.length; i += 4) {
      const parts = [...skin.normals.slice(i, i + 3)].map(Math.abs).sort((a, b) => a - b)
      expect(parts).toEqual([0, 0, 32764])
    }
  })

  // A round column of 24 sides turns by 15 degrees from one side to the next: only its two rims are edges.
  test('is smooth around a column', () => {
    const count = 24
    const spots = [0, 1].flatMap((z) => Array.from({ length: count }, (_, i) => [Math.cos((i / count) * 2 * Math.PI), Math.sin((i / count) * 2 * Math.PI), z]))
    const indices: number[] = []
    for (let i = 0; i < count; i++) {
      const next = (i + 1) % count
      indices.push(i, next, count + next, i, count + next, count + i)
      if (i > 0 && i < count - 1) indices.push(0, i + 1, i, count, count + i, count + i + 1)
    }
    const skin = skinOf(new Float32Array(spots.flat()), new Uint32Array(indices))
    expect(skin.edges.length / 6).toBe(2 * count)
    // Each rim point serves the side and one end.
    expect(skin.positions.length / 3).toBe(4 * count)
  })
})

test('a picture written strip by strip is a valid PNG', async () => {
  const png = createPng(3, 2)
  await png.rows(Uint8Array.of(255, 0, 0, 255, 0, 255, 0, 255, 0, 0, 255, 255))
  await png.rows(Uint8Array.of(10, 20, 30, 255, 40, 50, 60, 255, 70, 80, 90, 255))
  const bytes = Buffer.from(await (await png.finish()).arrayBuffer())
  expect([...bytes.subarray(0, 8)]).toEqual([137, 80, 78, 71, 13, 10, 26, 10])
  expect([bytes.readUInt32BE(16), bytes.readUInt32BE(20)]).toEqual([3, 2])
  // The packed rows can lie in several parts.
  const parts: Buffer[] = []
  for (let at = 8; at < bytes.length; at += bytes.readUInt32BE(at) + 12) {
    if (bytes.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(bytes.subarray(at + 8, at + 8 + bytes.readUInt32BE(at)))
  }
  const rows = inflateSync(Buffer.concat(parts))
  // Each row starts with 2: every value is the difference with the one above.
  expect([...rows.subarray(0, 10)]).toEqual([2, 255, 0, 0, 0, 255, 0, 0, 0, 255])
  expect([...rows.subarray(10)].map((value, i) => (i === 0 ? value : (value + rows[i]!) & 255))).toEqual([2, 10, 20, 30, 40, 50, 60, 70, 80, 90])
})
