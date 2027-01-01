import { gzipSync } from 'node:zlib'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { POLICY } from '../hosting/headers'
import { keepingOf } from '../src/app/around/keeping'
import { onlineExtracts, type ExtractStore } from '../src/app/around/extracts'
import { hide } from '../src/around/commands'
import { readExtract, writeExtract } from '../src/around/file'
import type { Extract } from '../src/around/types'
import { createClient } from '../src/online/api'
import { createFiles } from '../src/online/files'
import type { Online } from '../src/online/online'
import type { NewLink, Problem, Shows, StoredFile, Upload } from '../src/online/types'
import { apply } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { around, box, neighbour, town } from './around-town'
import { createBrowser, put, signedIn, type Browser } from './server-kit'

afterEach(() => { vi.unstubAllGlobals() })

/** An invented extract: only its first bytes matter to the server. */
const extract = (text = 'Voisins inventés') => new Blob([new Uint8Array(gzipSync(text))])
const bytesOf = async (blob: Blob | undefined) => Buffer.from(await blob!.arrayBuffer())

/** The files of the app, asked to the server of the tests through a browser that is signed in. */
function filesOf(browser: Browser) {
  const client = createClient(async (address, { method, body, headers }) => browser.send(`${method} ${address}`,
    body instanceof Blob ? new Uint8Array(await body.arrayBuffer()) : body ?? undefined, Object.fromEntries(new Headers(headers))))
  const nothing = async () => undefined
  const connection = { state: { get: () => ({ isLost: false }), set: () => undefined, subscribe: () => () => undefined }, failed: () => undefined, check: async () => undefined, onBack: () => () => undefined, dispose: () => undefined }
  return createFiles(client, { file: nothing, keepFile: nothing, forgetFile: nothing }, connection)
}

describe('the maps of an online project', () => {
  async function withExtract(made: (id: string) => Blob | Promise<Blob> = () => extract()) {
    const { server, iPad } = await signedIn()
    const id = crypto.randomUUID()
    const placed = apply(sampleVilla(), [{ do: 'settings', field: ['around'], to: around({ extract: id, credits: [{ text: 'Carte inventée', link: 'https://carte.example' }] }) }], 'architect')
    if (!placed.ok) throw new Error(placed.reason)
    const project = await put(iPad, placed.project)
    const kept = onlineExtracts(filesOf(iPad), project)
    const file = await made(id)
    await kept.keep(id, file)
    return { server, iPad, project, kept, id, file, around: placed.project.settings.around! }
  }

  test('are kept on the server under their own name, and come back unchanged on another device', async () => {
    const { iPad, project, kept, id, file } = await withExtract()
    const { files } = await iPad.ask<{ files: StoredFile[] }>(`GET /api/projects/${project}/files`)
    expect(files).toMatchObject([{ id, name: 'alentours.gz', type: 'application/vnd.archibuilder.surroundings', isComplete: true }])
    expect((await bytesOf(await kept.read(id))).equals(await bytesOf(file))).toBe(true)
    // A step that is taken back can need the maps of before: nothing is removed.
    await kept.keepOnly(null)
    expect(await kept.read(id)).toBeDefined()
    expect(await kept.read(crypto.randomUUID())).toBeUndefined()
  })

  test('only go with a link that shows the surroundings', async () => {
    const { server, iPad, project, file } = await withExtract()
    const shows: Shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }
    const visit = async (surroundings: boolean) => {
      const { token } = await iPad.ask<NewLink>(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows: { ...shows, surroundings } })
      return createBrowser(server).send('GET /api/shared/surroundings', undefined, { Authorization: `Bearer ${token}` })
    }
    const shown = await visit(true)
    expect(shown.headers.get('Content-Type')).toBe('application/vnd.archibuilder.surroundings')
    expect((await bytesOf(await shown.blob())).equals(await bytesOf(file))).toBe(true)
    expect((await visit(false)).status).toBe(404)
    expect((await createBrowser(server).send('GET /api/shared/surroundings')).status).not.toBe(200)
  })

  test('go to a visitor without the neighbours and the trees that the architect hid', async () => {
    const maps = (id: string) => writeExtract(town({
      id, neighbours: [neighbour('o-shop', box(20, -4, 10, 8), { height: 9 }), neighbour('u-hall', box(40, -4, 10, 8), { height: 11 })],
      trees: [{ id: 't-oak', at: [0, 30], height: 9 }, { id: 't-lime', at: [5, 30], height: null }],
    }))
    const { server, iPad, project, kept, id, file, around: placed } = await withExtract(maps)
    const shows: Shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }
    const { token } = await iPad.ask<NewLink>(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows })
    const visit = async () => readExtract(await (await createBrowser(server).send('GET /api/shared/surroundings', undefined, { Authorization: `Bearer ${token}` })).blob())
    const namesOf = ({ neighbours, trees }: Extract) => [...neighbours, ...trees].map((one) => one.id)
    expect(namesOf(await visit())).toEqual(['o-shop', 'u-hall', 't-oak', 't-lime'])

    const change = { id: crypto.randomUUID(), base: 1, operation: { do: 'run', label: 'Voisins masqués', commands: hide(placed, ['u-hall', 't-oak']) } }
    expect(await iPad.ask(`POST /api/projects/${project}/changes`, change)).toMatchObject({ version: 2 })
    const shown = await visit()
    expect(namesOf(shown)).toEqual(['o-shop', 't-lime'])
    expect(shown.neighbours[0]).toMatchObject({ footprint: [{ outer: box(20, -4, 10, 8), holes: [] }], height: 9 })
    expect(shown.trees[0]!.at).toEqual([5, 30])
    expect(shown.relief.heights).toEqual((await readExtract(file)).relief.heights)
    // The architect still has everything, to show them again.
    expect((await bytesOf(await kept.read(id))).equals(await bytesOf(file))).toBe(true)
  })

  test('do not go to a visitor when something is hidden and they cannot be read', async () => {
    const { server, iPad, project, around: placed } = await withExtract()
    const shows: Shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }
    const { token } = await iPad.ask<NewLink>(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows })
    await iPad.ask(`POST /api/projects/${project}/changes`, { id: crypto.randomUUID(), base: 1, operation: { do: 'run', label: 'Voisin masqué', commands: hide(placed, ['u-hall']) } })
    expect((await createBrowser(server).send('GET /api/shared/surroundings', undefined, { Authorization: `Bearer ${token}` })).status).toBe(404)
  })
})

describe('on this device', () => {
  const memory = () => {
    const kept = new Map<string, ArrayBuffer>()
    const store: ExtractStore = {
      get: async (name) => kept.get(name), put: async (name, bytes) => void kept.set(name, bytes), delete: async (name) => void kept.delete(name),
      names: async (start) => [...kept.keys()].filter((name) => name.startsWith(start)),
    }
    return { kept, store }
  }

  test('the maps follow their project: duplicated, brought online, erased', async () => {
    const { kept, store } = memory()
    const { copied, brought, erased } = keepingOf(store)
    const id = crypto.randomUUID()
    const file = extract()
    await store.put(`villa/${id}`, await file.arrayBuffer())
    await store.put('villa-2/other', new ArrayBuffer(1))

    await copied('villa', 'copie')
    expect([...kept.keys()].sort()).toEqual([`copie/${id}`, 'villa-2/other', `villa/${id}`].sort())

    const { iPad } = await signedIn()
    const project = await put(iPad, sampleVilla())
    const files = filesOf(iPad)
    await brought('villa', project, { files } as Online)
    expect((await bytesOf(await onlineExtracts(files, project).read(id))).equals(await bytesOf(file))).toBe(true)

    await erased('villa')
    expect([...kept.keys()].sort()).toEqual([`copie/${id}`, 'villa-2/other'].sort())
  })
})

describe('the 3D buildings of Brussels, through our server', () => {
  const RANGE = { Range: 'bytes=0-99' }
  const service = (answer: () => Response) => {
    const asked: Request[] = []
    vi.stubGlobal('fetch', async (request: Request) => {
      asked.push(request)
      return answer()
    })
    return asked
  }

  test('are only passed on to an architect who is signed in', async () => {
    const asked = service(() => new Response(new Uint8Array(100), { status: 206, headers: { 'Content-Range': 'bytes 0-99/500', Server: 'theirs', 'Set-Cookie': 'theirs=1' } }))
    const { server, iPad } = await signedIn()
    const refused = await createBrowser(server).send('GET /api/around/148170/20261205', undefined, RANGE)
    expect([refused.status, asked.length]).toEqual([401, 0])

    const answer = await iPad.send('GET /api/around/148170/20261205', undefined, RANGE)
    expect([answer.status, (await answer.arrayBuffer()).byteLength, answer.headers.get('Content-Range')]).toEqual([206, 100, 'bytes 0-99/500'])
    expect([answer.headers.get('Server'), answer.headers.get('Set-Cookie')]).toEqual([null, null])
    // The service learns what is asked, and nothing of who asks.
    expect(asked[0]!.url).toBe('https://urbisdownload.datastore.brussels/UrbIS/Vector/M8/UrbIS-Buildings3D/SHP/UrbISBuildings3D_31370_SHP_148170_20261205.zip')
    expect([...asked[0]!.headers.keys()]).toEqual(['range'])
  })

  test('nothing else can be asked through it', async () => {
    const asked = service(() => new Response(null, { status: 206 }))
    const { iPad } = await signedIn()
    for (const path of ['autre', '148170/20261205/../x', '148170', 'https://example.org/', '%2e%2e/editions']) expect((await iPad.send(`GET /api/around/${path}`, undefined, RANGE)).status, path).toBe(404)
    expect((await iPad.send('GET /api/around/editions')).status).toBe(416)
    expect(asked).toEqual([])
  })

  test('a service that answers anything but a part of the file is refused', async () => {
    const { iPad } = await signedIn()
    for (const [given, status] of [[200, 502], [302, 502], [404, 404], [500, 502]] as const) {
      service(() => new Response(null, { status: given, ...(given === 302 && { headers: { Location: 'https://example.org/' } }) }))
      const answer = await iPad.send('GET /api/around/editions', undefined, RANGE)
      expect([answer.status, answer.headers.get('Location')], String(given)).toEqual([status, null])
    }
  })
})

test('the page may only ask its own server and the services of maps that the screens name', () => {
  expect(POLICY['connect-src'].split(' ')).toEqual([
    "'self'", 'https://best.pr.fedservices.be', 'https://nominatim.openstreetmap.org', 'https://geoservices-vector.irisnet.be', 'https://stac.overturemaps.org',
    'https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com', 'https://tiles.mapterhorn.com',
  ])
})
