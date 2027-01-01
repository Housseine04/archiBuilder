import { expect, test } from 'vitest'
import { VERSION } from '../src/app/version'
import { FORMAT, LIVE, type Me, type News, type NewLink, type Opened, type ProjectCard, type Shared, type Upload } from '../src/online/types'
import type { Project, Value } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createBrowser, put, type Browser } from './server-kit'
import { createPasskey } from './server-passkey'

/**
 * The same server, really running, asked through the network:
 *   SERVER=http://localhost:8787 INVITATION=... npx vitest run tests/server-real.test.ts
 * Only for a copy that nobody uses: it registers itself as its owner, and no other device can then come in.
 */
const { SERVER, INVITATION } = process.env

const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/** A building of about that many elements: copies of the villa, side by side. */
function large(count: number): Project {
  const villa = sampleVilla()
  const elements: Project['elements'] = {}
  for (let copy = 0; Object.keys(elements).length < count; copy++) {
    for (const element of Object.values(villa.elements)) {
      const id = `${element.id}-${copy}`
      const shift = (points: unknown): unknown => (Array.isArray(points) && typeof points[0] === 'number' ? [points[0] + copy * 60, points[1]] : points)
      const moved = JSON.parse(JSON.stringify(element), (key, data: unknown) => (key === 'points' ? (data as unknown[]).map(shift) : key === 'at' ? shift(data) : data)) as typeof element
      elements[id] = { ...moved, id, ...(moved.type === 'opening' && { wall: `${moved.wall}-${copy}` }) } as typeof element
    }
  }
  return { ...villa, elements }
}

/** A screen that stays open, as the app keeps it. */
async function screen(browser: Browser, project: string, since: number) {
  const news: News[] = []
  const words: string[] = []
  const url = `${SERVER!.replace(/^http/, 'ws')}/api/projects/${project}/live?since=${since}`
  const socket = new WebSocket(url, { headers: { Origin: SERVER!, Cookie: `__Host-session=${browser.cookie}`, [FORMAT.header]: String(VERSION) } } as never)
  socket.onmessage = ({ data }) => { if (data === LIVE.pong) words.push(data); else news.push(JSON.parse(data as string) as News) }
  const closed = new Promise<number>((resolve) => { socket.onclose = ({ code }) => resolve(code) })
  await new Promise((resolve, reject) => { [socket.onopen, socket.onerror] = [resolve, reject] })
  return { news, words, socket, closed }
}

test.skipIf(!SERVER)('a real server: account, project, live change, files, link, revoked device', { timeout: 110_000 }, async () => {
  const server = { answer: (request: Request) => fetch(request) }
  const browser = () => createBrowser(server, { origin: SERVER! })
  const [iPad, passkey] = [browser(), createPasskey()]
  const registered = await iPad.register({ invitation: INVITATION! }, passkey)
  expect(registered.codes, registered.text).toHaveLength(10)

  // A building of 1200 elements goes up, and a change of it reaches the other screen.
  const building = large(1200)
  const id = await put(iPad, building)
  const laptop = browser()
  expect((await laptop.signIn(passkey)).status).toBe(200)
  const live = await screen(laptop, id, 1)
  live.socket.send(LIVE.ping)
  const change = (who: Browser, base: number, width: number) => who.ask<News & { code?: string; news?: News }>(`POST /api/projects/${id}/changes`, {
    id: crypto.randomUUID(), base, operation: { do: 'run', label: 'Cloisons', commands: [{ do: 'set', in: 'globals', id: 'partition', field: ['value'], to: given(width) }] },
  })
  const times: number[] = []
  for (let n = 1; n <= 5; n++) {
    const start = performance.now()
    expect((await change(iPad, n, 0.1 + n / 100)).version).toBe(n + 1)
    times.push(Math.round(performance.now() - start))
  }
  console.info(`${Object.keys(building.elements).length} elements, a change of 5 shared walls: ${times.join(', ')} ms`)
  await expect.poll(() => live.news.map(({ version }) => version)).toEqual([2, 3, 4, 5, 6])
  expect(live.words).toEqual([LIVE.pong])

  // Two writers at the same moment.
  const both = await Promise.all([change(iPad, 6, 0.2), change(laptop, 6, 0.3)])
  expect(both.map(({ code }) => code).sort()).toEqual(['behind', undefined])
  expect((await iPad.ask<Opened>(`GET /api/projects/${id}`)).version).toBe(7)

  // A screen that comes back after a while, in an object that may have slept.
  const back = await screen(laptop, id, 3)
  await expect.poll(() => back.news).toMatchObject([{ version: 7, changes: [{ in: 'globals', id: 'partition' }] }])

  // A drawing in pieces, then the copy of everything.
  const bytes = Uint8Array.from({ length: 2_600_000 }, (_, i) => (i * 31) & 255)
  bytes.set(new TextEncoder().encode('%PDF-1.7'))
  const upload = await iPad.ask<Upload>(`POST /api/projects/${id}/files`, { id: crypto.randomUUID(), name: 'plan é.pdf', size: bytes.length })
  const path = `/api/projects/${id}/files/${upload.file.id}`
  for (const n of upload.missing) expect((await iPad.send(`PUT ${path}/pieces/${n}`, bytes.slice(n * upload.pieceSize, (n + 1) * upload.pieceSize))).status).toBe(200)
  expect(Buffer.from(await (await iPad.send(`GET ${path}`)).arrayBuffer()).equals(Buffer.from(bytes))).toBe(true)
  const copy = Buffer.from(await (await iPad.send(`GET /api/projects/${id}/copy`)).arrayBuffer())
  expect([copy.subarray(0, 4).toString('latin1'), copy.includes(Buffer.from(bytes))]).toEqual(['PK\u0003\u0004', true])
  const duplicate = await iPad.ask<ProjectCard>(`POST /api/projects/${id}/duplicate`, { id: crypto.randomUUID(), name: 'Variante' })
  expect(duplicate.used).toBe(bytes.length)
  expect(Buffer.from(await (await iPad.send(`GET /api/projects/${duplicate.id}/files/${upload.file.id}`)).arrayBuffer()).equals(Buffer.from(bytes))).toBe(true)

  // A link, then the same link revoked.
  const { token, link } = await iPad.ask<NewLink>(`POST /api/projects/${id}/links`, {
    id: crypto.randomUUID(), title: 'Visite', ends: null,
    shows: { storeys: ['ground'], furniture: false, people: false, finishes: false, surroundings: false, rooms: true, sections: false, elevations: false, views: false },
  })
  const visit = () => browser().send('GET /api/shared', undefined, { Authorization: `Bearer ${token}` })
  expect(Object.values(((await (await visit()).json()) as Shared).project.elements).every(({ type }) => type !== 'item')).toBe(true)
  await iPad.send(`DELETE /api/projects/${id}/links/${link.id}`)
  expect((await visit()).status).toBe(404)

  // A session that is ended: its screens close, and its cookie is worth nothing.
  expect((await laptop.send('POST /api/sign-out')).status).toBe(200)
  expect([await live.closed, await back.closed]).toEqual([LIVE.signedOut, LIVE.signedOut])
  const last = await screen(iPad, id, 7)
  for (const project of [id, duplicate.id]) expect((await iPad.send(`DELETE /api/projects/${project}`)).status).toBe(200)
  expect(await last.closed).toBe(LIVE.gone)
  expect(await iPad.ask<Me>('GET /api/me')).toMatchObject({ isSignedIn: true })
})
