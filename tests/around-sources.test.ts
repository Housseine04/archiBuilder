import { describe, expect, test } from 'vitest'
import { findAddress } from '../src/around/address'
import { collect } from '../src/around/collect'
import { MAP_HOSTS } from '../src/around/disclose'
import type { Ask } from '../src/around/read/net'
import { passed, relay } from '../src/around/relay'
import { squaresAround } from '../src/around/sources/urbis'

const GRAND_PLACE = { latitude: 50.8467, longitude: 4.3525 }

describe('the files of Brussels through our own server', () => {
  const asked = (path: string, range: string | null = 'bytes=0-99', method = 'GET') =>
    relay(new Request(`https://archi.test/api/around${path}`, { method, headers: { Cookie: 'session=secret', ...(range && { Range: range }) } }), path)

  test('a part of one square is asked, without anything that says who asks', () => {
    const sent = asked('/148170/20261205')
    expect(sent).toBeInstanceOf(Request)
    expect((sent as Request).url).toBe('https://urbisdownload.datastore.brussels/UrbIS/Vector/M8/UrbIS-Buildings3D/SHP/UrbISBuildings3D_31370_SHP_148170_20261205.zip')
    expect([...(sent as Request).headers]).toEqual([['range', 'bytes=0-99']])
    expect((asked('/148170/20261205', 'bytes=-8192') as Request).headers.get('Range')).toBe('bytes=-8192')
  })

  test('nothing else can be reached through it', () => {
    for (const path of ['/148170/../../secret', '/148170/20261205/more', '/https://example.org', '/1481700/20261205', '', '/']) expect((asked(path) as Response).status).toBe(404)
    for (const range of [null, 'bytes=0-', 'bytes=5-1', 'bytes=0-99,200-300', 'bytes=0-999999999']) expect((asked('/148170/20261205', range) as Response).status).toBe(416)
    expect((asked('/editions', 'bytes=0-99', 'POST') as Response).status).toBe(405)
  })

  test('only bytes come back', async () => {
    const back = passed(new Response('part', { status: 206, headers: { 'Set-Cookie': 'a=b', 'Content-Range': 'bytes 0-3/8', Server: 'nginx' } }))
    expect(back.status).toBe(206)
    expect([...back.headers.keys()].sort()).toEqual(['cache-control', 'content-range', 'content-type'])
    expect(await back.text()).toBe('part')
    expect(passed(new Response('<html>', { status: 500 })).status).toBe(502)
    expect(passed(new Response('<html>', { status: 200 })).status).toBe(502)
  })

  test('the circle around the Grand-Place touches four squares of a kilometre', () => {
    // Its first house lies at x = 148 820, y = 170 751: 300 m to the east and to the north pass 149 000 and 171 000.
    expect(squaresAround({ latitude: 50.847168, longitude: 4.352007 })).toEqual(['148170', '149170', '148171', '149171'])
  })
})

describe('an address', () => {
  const item = (status: string, box?: string) => ({
    hasStreetName: { name: { fr: 'Grand-Place', nl: 'Grote Markt' } }, hasMunicipality: { name: { fr: 'Bruxelles' } }, hasPostalInfo: { postCode: '1000' },
    houseNumber: '1', ...(box && { boxNumber: box }), status, addressPosition: { wgs84: { lat: 50.8467, long: 4.3525 } },
  })

  test('three words leave the device, and letter boxes make one place', async () => {
    const urls: string[] = []
    const ask: Ask = async (url) => {
      urls.push(url)
      return Response.json({ items: [item('current'), item('current', '2'), item('retired')] })
    }
    expect(await findAddress(ask, { street: ' Grand-Place ', number: '1', postCode: '1000' })).toEqual([{ label: 'Grand-Place 1, 1000 Bruxelles', at: GRAND_PLACE }])
    expect(urls).toHaveLength(1)
    expect(Object.fromEntries(new URL(urls[0]!).searchParams)).toEqual({ postCode: '1000', streetName: 'Grand-Place', houseNumber: '1' })
  })

  test('an unknown address gives nothing, never another street', async () => {
    expect(await findAddress(async () => Response.json({ items: [] }), { street: 'Rue inventée', number: '1', postCode: '1000' })).toEqual([])
  })
})

describe('a collection', () => {
  test('a service that fails is named, and the exact place is told to nobody', async () => {
    const urls: string[] = []
    const ask: Ask = async (url) => {
      urls.push(decodeURIComponent(url))
      if (url.includes('catalog.json')) return Response.json({ latest: '2026-12-16.0' })
      if (url.includes('resultType=hits')) return new Response('<wfs numberMatched="0"/>')
      if (url.includes('INTERSECTS')) return Response.json({ features: [] })
      return new Response(null, { status: 503 })
    }
    const order = { id: 'x', centre: GRAND_PLACE, today: '2027-01-01', relay: null }
    await expect(collect(ask, async () => ({ width: 1, data: [] }), order)).rejects.toThrow(/a répondu par une erreur \(503\)\. Réessayez plus tard\.$/)
    for (const url of urls) {
      expect(MAP_HOSTS).toContain(new URL(url).origin)
      // Brussels only learns a square whose corners are whole hundreds of metres.
      expect(url).not.toMatch(/50[.,]84|4[.,]35|1488\d[1-9]|170[67]\d[1-9]/)
    }
  })
})
