import { deflateRawSync, gzipSync } from 'node:zlib'
import { describe, expect, test } from 'vitest'
import { Bytes, Writer } from '../src/around/read/bytes'
import { filesIn } from '../src/around/read/archive'
import { featuresOf, polygonsOf } from '../src/around/read/features'
import { get, NothingThere, type Ask } from '../src/around/read/net'
import { bandsOf, clipped, simpler } from '../src/around/read/outline'
import { solidsIn } from '../src/around/read/solids'
import { numberOf, openTiles, tilesOver } from '../src/around/read/tiles'
import { area } from '../src/plan/polygon'

/** A large file on a server that only gives parts, and counts what it gave. */
function served(file: Uint8Array): { ask: Ask; given: () => number } {
  let bytes = 0
  const ask: Ask = async (_url, init) => {
    const [, first, last] = /^bytes=(\d*)-(\d+)$/.exec(init?.headers?.Range ?? '') ?? []
    if (last === undefined) return new Response(null, { status: 200 })
    const part = first === '' ? file.slice(-Number(last)) : file.slice(Number(first), Number(last) + 1)
    bytes += part.length
    return new Response(part, { status: 206 })
  }
  return { ask, given: () => bytes }
}

/** An archive with the given files, packed as the official service packs them. */
function zipOf(files: Record<string, Uint8Array>): Uint8Array {
  const [parts, list]: [Buffer[], Buffer[]] = [[], []]
  let at = 0
  for (const [name, content] of Object.entries(files)) {
    const packed = deflateRawSync(content)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(name.length, 26)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(packed.length, 20)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(at, 42)
    parts.push(head, Buffer.from(name), packed)
    list.push(entry, Buffer.from(name))
    at += 30 + name.length + packed.length
  }
  const names = Buffer.concat(list)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(Object.keys(files).length, 10)
  end.writeUInt32LE(names.length, 12)
  end.writeUInt32LE(at, 16)
  return new Uint8Array(Buffer.concat([...parts, names, end]))
}

describe('numbers of variable length', () => {
  test('read what was written', () => {
    const out = new Writer()
    const values = [0, 1, -1, 127, 128, -300, 2 ** 31, -(2 ** 40)]
    values.forEach((value) => out.signed(value))
    const bytes = new Bytes(out.done())
    expect(values.map(() => bytes.signed())).toEqual(values)
    expect(bytes.hasMore).toBe(false)
  })
})

describe('an archive that stays on its server', () => {
  test('only the wanted file is fetched', async () => {
    const noise = Uint8Array.from({ length: 200_000 }, (_, i) => (i * 7919 + (i >> 3) * 104729) % 251)
    const { ask, given } = served(zipOf({ 'A_Other.shp': noise, 'A_Buildings.shp': new TextEncoder().encode('faces'), 'A_Buildings.dbf': new TextEncoder().encode('names') }))
    const files = await filesIn(ask, 'https://maps.test/a.zip', ['_Buildings.shp', '_Buildings.dbf'])
    expect(files.map((file) => new TextDecoder().decode(file))).toEqual(['faces', 'names'])
    expect(given()).toBeLessThan(10_000)
  })

  test('a service that gives the whole file instead of a part is refused in French', async () => {
    const ask: Ask = async () => new Response('everything', { status: 200 })
    await expect(filesIn(ask, 'https://maps.test/a.zip', ['.shp'])).rejects.toThrow('maps.test a répondu par une erreur (200). Réessayez plus tard.')
  })

  test('a service that is silent is named by what it gives, with what to do', async () => {
    const silent: Ask = () => Promise.reject(new TypeError('Failed to fetch'))
    await expect(get(silent, 'https://tiles.mapterhorn.com/14/8389/5495.webp')).rejects.toThrow('La carte du relief (tiles.mapterhorn.com) ne répond pas. Vérifiez la connexion et réessayez.')
    await expect(get(silent, 'https://maps.test/a.zip')).rejects.toThrow('maps.test ne répond pas. Vérifiez la connexion et réessayez.')
  })

  test('a file that does not exist is not taken for a failure of the service', async () => {
    await expect(filesIn(async () => new Response(null, { status: 404 }), 'https://maps.test/a.zip', ['.shp'])).rejects.toBeInstanceOf(NothingThere)
  })
})

/** A closed house of 10 × 8 m in the grid of Belgium: walls of 6 m, a ridge at 9 m, as the official file writes it, with its faces turned inwards. */
function house(): { shapes: Uint8Array<ArrayBuffer>; table: Uint8Array<ArrayBuffer> } {
  const [x, y, z] = [148_500, 170_500, 20]
  const corner = (dx: number, dy: number, dz: number) => [x + dx, y + dy, z + dz] as const
  const [a, b, c, d] = [corner(0, 0, 0), corner(10, 0, 0), corner(10, 8, 0), corner(0, 8, 0)]
  const [e, f, g, h] = [corner(0, 0, 6), corner(10, 0, 6), corner(10, 8, 6), corner(0, 8, 6)]
  const [r, s] = [corner(0, 4, 9), corner(10, 4, 9)]
  const faces = [[a, b, c, d], [a, e, f, b], [b, f, s, g, c], [c, g, h, d], [d, h, r, e, a], [e, r, s, f], [g, s, r, h]].map((face) => [...face, face[0]!])
  const points = faces.flat()
  const size = 44 + faces.length * 8 + points.length * 16 + 16 + points.length * 8
  const file = Buffer.alloc(100 + 8 + size)
  file.writeInt32LE(31, 32)
  file.writeInt32BE(1, 100)
  file.writeInt32BE(size / 2, 104)
  const at = 108
  file.writeInt32LE(31, at)
  ;[x, y, x + 10, y + 8].forEach((v, i) => file.writeDoubleLE(v, at + 4 + i * 8))
  file.writeInt32LE(faces.length, at + 36)
  file.writeInt32LE(points.length, at + 40)
  let first = 0
  faces.forEach((face, i) => {
    file.writeInt32LE(first, at + 44 + i * 4)
    file.writeInt32LE(4, at + 44 + faces.length * 4 + i * 4)
    first += face.length
  })
  const plan = at + 44 + faces.length * 8
  points.forEach(([px, py, pz], i) => {
    file.writeDoubleLE(px, plan + i * 16)
    file.writeDoubleLE(py, plan + i * 16 + 8)
    file.writeDoubleLE(pz, plan + points.length * 16 + 16 + i * 8)
  })
  const table = Buffer.alloc(32 + 32 + 1 + 1 + 60, ' ')
  table.writeUInt16LE(65, 8)
  table.writeUInt16LE(61, 10)
  table[32 + 16] = 60
  table.write('https://databrussels.be/id/buildingsolid/574241', 66)
  return { shapes: new Uint8Array(file), table: new Uint8Array(table) }
}

describe('the official 3D buildings of Brussels', () => {
  const place = ([x, y]: readonly [number, number]) => [x - 148_500, y - 170_500] as const
  const { shapes, table } = house()

  test('a house has its real roof, its height and its outline on the ground', () => {
    const [one, ...others] = solidsIn(shapes, table, place, () => true)
    expect(others).toEqual([])
    expect(one).toMatchObject({ id: 'u-574241', height: 9, storeys: null })
    // The ground floor is not drawn: it says where the house stands. 10 × 8 = 80 m².
    expect(one!.footprint.map(area)).toEqual([80])
    expect(one!.volume!.faces).toHaveLength(6)
  })

  test('every face looks outwards, whatever the file says', () => {
    const { points, faces } = solidsIn(shapes, table, place, () => true)[0]!.volume!
    const middle = [5, 4, 24]
    for (const face of faces) {
      const [a, b, c] = face.map((i) => [points[i * 3]!, points[i * 3 + 1]!, points[i * 3 + 2]!]) as [number[], number[], number[]]
      const [u, v] = [b.map((n, i) => n - a[i]!), c.map((n, i) => n - b[i]!)] as [number[], number[]]
      const normal = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!]
      expect(normal.reduce((sum, n, i) => sum + n * (a[i]! - middle[i]!), 0)).toBeGreaterThan(0)
    }
  })

  test('what lies outside the circle stays out', () => {
    expect(solidsIn(shapes, table, place, ([x]) => x > 50)).toEqual([])
  })
})

describe('the tiles of the world', () => {
  test('their numbers follow the format: one tile at zoom 0, then four, then sixteen', () => {
    expect(numberOf({ zoom: 0, column: 0, row: 0 })).toBe(0)
    // The curve of zoom 1 goes down, right, then up.
    expect([[0, 0], [0, 1], [1, 1], [1, 0]].map(([column, row]) => numberOf({ zoom: 1, column: column!, row: row! }))).toEqual([1, 2, 3, 4])
    const second = Array.from({ length: 16 }, (_, i) => numberOf({ zoom: 2, column: i % 4, row: Math.floor(i / 4) }))
    expect([...second].sort((a, b) => a - b)).toEqual(Array.from({ length: 16 }, (_, i) => 5 + i))
  })

  test('the Grand-Place lies in the tile that every map gives for it', () => {
    const at = { latitude: 50.8467, longitude: 4.3525 }
    // (4,3525 + 180) / 360 × 2^14 = 8390,09. To the south: tan 50,8467° = 1,22797, and (1 − ln(1,22797 + 1,58364) / π) / 2 × 2^14 = 5496,4.
    expect(tilesOver(at, at, 14)).toEqual([{ zoom: 14, column: 8390, row: 5496 }])
  })

  test('a tile is found through two lists, and nothing else is fetched', async () => {
    const entries = (rows: number[][]) => {
      const out = new Writer()
      out.number(rows.length)
      rows.forEach(([first], i) => out.number(first! - (rows[i - 1]?.[0] ?? 0)))
      for (const column of [1, 3]) rows.forEach((row) => out.number(row[column]!))
      rows.forEach((row) => out.number(row[2]! + 1))
      return gzipSync(out.done())
    }
    const tile = gzipSync('streets')
    // Number 3 is at zoom 1. Columns: first number, run, place, size.
    const leaf = entries([[3, 1, 0, tile.length]])
    const root = entries([[0, 0, 0, leaf.length]])
    const head = Buffer.alloc(127)
    const fields: Array<[number, number]> = [[8, 127], [16, root.length], [40, 20_000], [56, 21_000]]
    for (const [at, value] of fields) head.writeBigUInt64LE(BigInt(value), at)
    const file = Buffer.alloc(300_000)
    for (const [at, bytes] of [[0, head], [127, root], [20_000, leaf], [21_000, tile]] as const) bytes.copy(file, at)
    const { ask, given } = served(new Uint8Array(file))
    const tiles = openTiles(ask, 'https://maps.test/world.pmtiles')
    expect(new TextDecoder().decode((await tiles.tile({ zoom: 1, column: 1, row: 1 }))!)).toBe('streets')
    expect(await tiles.tile({ zoom: 1, column: 1, row: 0 })).toBeNull()
    // The beginning of the file, one list and one tile.
    expect(given()).toBe(16_384 + leaf.length + tile.length)
  })

  test('a street and a courtyard are read from a tile', () => {
    const block = (number: number, content: Uint8Array | string) => {
      const out = new Writer()
      out.number(number * 8 + 2)
      out.block(typeof content === 'string' ? new TextEncoder().encode(content) : content)
      return out.done()
    }
    const numbers = (values: number[]) => values.reduce((out, value) => (out.number(value), out), new Writer()).done()
    const join = (...parts: Uint8Array[]) => new Uint8Array(Buffer.concat(parts))
    const places = (...points: number[]) => points.map((value) => (value < 0 ? -value * 2 - 1 : value * 2))
    // A square of 4 × 4 with a hole of 2 × 2, in a tile 8 wide. 9 is « move once », 26 « three lines », 15 « close ».
    const shape = numbers([9, ...places(2, 2), 26, ...places(4, 0, 0, 4, -4, 0), 15, 9, ...places(1, -3), 26, ...places(0, 2, 2, 0, 0, -2), 15])
    const feature = join(block(2, numbers([0, 0])), numbers([3 * 8, 3]), block(4, shape))
    const layer = join(block(1, 'building'), block(2, feature), block(3, 'num_floors'), block(4, numbers([5 * 8, 4])), numbers([5 * 8, 8]))
    const [one] = featuresOf(block(3, layer), ['building']).get('building')!
    expect(one!.properties).toEqual({ num_floors: 4 })
    // Half of the tile wide: 0,5 × 0,5 − 0,25 × 0,25 = 0,1875.
    expect(polygonsOf(one!.parts).map(area)).toEqual([0.1875])
  })
})

describe('outlines', () => {
  test('points on a straight side are left out, corners stay', () => {
    const ring = [[0, 0], [5, 0.01], [10, 0], [10, 8], [5, 8.01], [0, 8]] as const
    expect(simpler(ring, 0.04)).toEqual([[0, 0], [10, 0], [10, 8], [0, 8]])
  })

  test('a park that goes on outside is cut at the edge', () => {
    // 100 × 20 m, of which 60 m lie inside a square of half-width 50 that it enters at x = −10.
    const park = { outer: [[-10, 0], [90, 0], [90, 20], [-10, 20]] as Array<[number, number]>, holes: [] }
    expect(clipped([park], 50).map(area)).toEqual([60 * 20])
    expect(clipped([park], 5).map(area)).toEqual([10 * 5])
  })

  test('a street drawn from its line has the width asked', () => {
    const [band] = bandsOf([[0, 0], [30, 0]], 6)
    // 30 m, and 0,4 × 3 m more at each end to fill the turns: 32,4 × 6 = 194,4 m².
    expect(area(band!)).toBeCloseTo(194.4, 6)
  })
})
