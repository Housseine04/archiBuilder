import { expect, test } from 'vitest'
import type { Roof } from '../src/core/types'
import type { Link, NewLink, Problem, Shared, Shows } from '../src/online/types'
import { analyse, apply, type Command, type Origin, type Project, type Value } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { planDrawing } from '../src/draw'
import { createBrowser, DAY, put, signedIn, type Browser } from './server-kit'

const ALL: Shows = { storeys: null, furniture: true, rooms: true, sections: true, elevations: true, views: true }
const link = (browser: Browser, project: string, shows: Partial<Shows> = {}, ends: number | null = null) =>
  browser.ask<NewLink & Partial<Problem>>(`POST /api/projects/${project}/links`, { title: 'Visite de la maison', ends, shows: { ...ALL, ...shows } })
const visit = (browser: Browser, token: string) => browser.send('GET /api/shared', undefined, { Authorization: `Bearer ${token}` })
const seen = async (browser: Browser, token: string) => (await visit(browser, token)).json() as Promise<Shared>

/** Nothing that a visitor must not learn. Each word is somewhere in the project below. */
const SECRET = 'SECRET'

/** The villa with a sheet, readings, notes and private names. */
function secretVilla(): Project {
  const at: Origin = { kind: 'written', sheet: 'sheet-SECRET', at: [12, 34], text: 'SECRET 3,20' }
  const villa = sampleVilla()
  const wall = Object.values(villa.elements).find((element) => element.type === 'wall')!
  const room = Object.values(villa.elements).find((element) => element.type === 'room')!
  const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
  const commands: Command[] = [
    { do: 'rename', name: 'Maison SECRET' },
    { do: 'settings', field: ['titleBlock'], to: { project: 'SECRET', client: 'SECRET', author: 'SECRET' } },
    { do: 'settings', field: ['location'], to: { latitude: 12.3456, longitude: 65.4321, name: 'SECRET' } },
    { do: 'add', to: 'sheets', entry: { id: 'sheet-SECRET', name: 'Feuille SECRET', shows: { kind: 'unknown' } } },
    { do: 'add', to: 'dimensions', entry: { id: 'dim-SECRET', sheet: 'sheet-SECRET', value: 3.2, measures: { kind: 'length', label: 'SECRET' } } },
    { do: 'set', in: 'globals', id: 'partition', field: ['name'], to: 'Cloisons SECRET' },
    { do: 'set', in: 'globals', id: 'partition', field: ['value'], to: { status: 'proposed', value: 0.1, origin: at, certainty: 0.4321 } satisfies Value },
    { do: 'set', in: 'elements', id: wall.id, field: ['name'], to: 'Mur SECRET' },
    { do: 'set', in: 'elements', id: room.id, field: ['printedArea'], to: { value: 21.9876, origin: at } },
    { do: 'set', in: 'elements', id: wall.id, field: ['seen'], to: { status: 'proposed', origin: at, certainty: 0.4321 } },
    { do: 'set', in: 'elements', id: 'roof', field: ['slopes'], to: { 0: given(30) } },
    { do: 'set', in: 'elements', id: 'roof', field: ['openings'], to: [
      { id: 'skylight', kind: 'window', name: 'Fenêtre SECRET', side: 0, position: given(1), up: given(1), width: given(0.8), length: given(1.2) },
      { id: 'dormer', kind: 'dormer', name: 'Lucarne SECRET', side: 0, position: given(4), up: given(1), width: given(2), height: given(1.5), walls: given(0.15), slopes: {} },
    ] },
    { do: 'settings', field: ['croquis'], to: { notes: { 'note-SECRET': { croquis: 'angle', on: {}, text: 'SECRET' } } } },
    { do: 'settings', field: ['style'], to: { lines: 1.5, block: { lines: [{ label: 'SECRET', text: 'SECRET' }] } } },
    { do: 'add', to: 'finishes', entry: { id: 'finish-SECRET', name: 'Jamais posée SECRET', pattern: 'wood', colour: '#123456' } },
    ...Object.keys(villa.assemblies).map((id): Command => ({ do: 'set', in: 'assemblies', id, field: ['name'], to: `Mur SECRET ${id}` })),
    // No screen of a visitor names a finish.
    ...Object.keys(villa.finishes).map((id): Command => ({ do: 'set', in: 'finishes', id, field: ['name'], to: `Devis SECRET ${id}` })),
  ]
  const result = apply(villa, commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  return { ...result.project, settled: { 'question-SECRET': { choice: 'keep', note: 'SECRET' } } }
}

test('a link opens without an account and shows the building', async () => {
  const { server, iPad } = await signedIn()
  const project = await put(iPad, sampleVilla(), [{ id: 'street', name: 'Rue' }])
  const { token, link: made } = await link(iPad, project)
  // 43 letters of 6 bits: 256 random bits.
  expect(token).toMatch(/^[\w-]{43}$/)
  const phone = createBrowser(server)
  const shared = await seen(phone, token)
  expect([shared.title, shared.project.name, shared.views]).toEqual(['Visite de la maison', 'Visite de la maison', [{ id: 'street', name: 'Rue' }]])
  // The visitor sees the same rooms and the same areas as the architect.
  const areas = (one: Project) => [...analyse(one).rooms].map(([id, { area }]) => [one.elements[id]!.name, area])
  expect(areas(shared.project)).toEqual(areas(sampleVilla()))
  expect((await iPad.ask<{ links: Link[] }>(`GET /api/projects/${project}/links`)).links).toEqual([made])
  expect((await phone.send('GET /api/projects')).status).toBe(401)
})

test('nothing private is in what a visitor receives', async () => {
  const { iPad } = await signedIn()
  const secret = secretVilla()
  expect(JSON.stringify(secret).split(SECRET).length).toBeGreaterThan(20)
  const project = await put(iPad, secret)
  await iPad.ask(`POST /api/projects/${project}/changes`, { id: crypto.randomUUID(), base: 1, operation: { do: 'save', name: 'SECRET' } })
  const text = await (await visit(iPad, (await link(iPad, project)).token)).text()
  for (const word of [SECRET, project, 'written', 'measured', '12.3456', '65.4321', '0.4321', '21.9876', 'printedArea', '"global"', 'croquis', 'around']) expect(text, word).not.toContain(word)
  const { project: shown } = JSON.parse(text) as Shared
  expect(shown).toMatchObject({ globals: {}, sheets: {}, dimensions: {}, settled: {}, settings: { location: null, titleBlock: null, style: { lines: 1.5 } } })
  // The windows of the roof are there, as they were drawn.
  expect((Object.values(shown.elements).find(({ name, type, ...one }) => type === 'roof' && 'openings' in one) as Roof).openings).toMatchObject([{ kind: 'window', width: { value: 0.8 } }, { kind: 'dormer', width: { value: 2 } }])
  // It is still a project that the core accepts, and an unconfirmed figure still says so.
  expect(apply(shown, [{ do: 'rename', name: 'Essai' }], 'architect').ok).toBe(true)
  expect(analyse(shown).rooms.size).toBe(analyse(secret).rooms.size)
  expect(text).toContain('"status":"proposed"')
})

test('what is not chosen is absent, with all that belongs to it', async () => {
  const { iPad } = await signedIn()
  const villa = sampleVilla()
  const project = await put(iPad, villa, [{ id: 'street' }])
  const shown = async (shows: Partial<Shows>) => seen(iPad, (await link(iPad, project, shows)).token)
  const types = (one: Shared) => new Set(Object.values(one.project.elements).map(({ type }) => type))

  expect(types(await shown({})).has('item')).toBe(true)
  expect(types(await shown({ furniture: false })).has('item')).toBe(false)
  const nameless = Object.values((await shown({ rooms: false })).project.elements).filter(({ type }) => type === 'room')
  expect(nameless.length).toBeGreaterThan(0)
  expect(nameless.every((room) => !('name' in room))).toBe(true)
  const closed = await shown({ sections: false, elevations: false, views: false })
  expect([closed.project.sections, closed.project.elevations, closed.views]).toEqual([{}, {}, []])
  // The names of the levels are written beside the sections and the façades only.
  const levels = (one: Shared) => Object.values(one.project.levels).map(({ name }) => name)
  expect(levels(await shown({ elevations: false }))).toEqual(expect.arrayContaining(Object.values(villa.storeys).map(({ level }) => villa.levels[level]!.name)))
  expect(new Set(levels(closed))).toEqual(new Set(['–']))

  const ground = await shown({ storeys: ['ground'] })
  expect(Object.values(ground.project.storeys).map(({ name }) => name)).toEqual([villa.storeys.ground!.name])
  const count = Object.values(villa.elements).filter(({ storey }) => storey === 'ground').length
  expect(Object.keys(ground.project.elements).length).toBe(count)
  expect(Object.keys((await shown({ storeys: [] })).project.elements)).toEqual([])
})

test('an identifier is a word that somebody chose: a visitor only gets numbers, and sees the same drawings', { timeout: 30_000 }, async () => {
  const { iPad } = await signedIn()
  const villa = sampleVilla()
  const storeyed = [{ id: 'v1', name: 'Étage', display: { storey: 'first', furniture: true } }, { id: 'v2', name: 'Tout', display: { storey: null } }]
  const project = await put(iPad, villa, storeyed)
  const text = await (await visit(iPad, (await link(iPad, project, { rooms: false })).token)).text()
  const chosen = [...Object.keys(villa.elements), ...Object.keys(villa.finishes), ...Object.keys(villa.assemblies), ...Object.keys(villa.levels)].filter((id) => id.includes('-'))
  expect(chosen).toContain('first-bedroom-1')
  for (const id of chosen) expect(text, id).not.toContain(`"${id}"`)

  const { project: shown, views } = (JSON.parse(text) as Shared)
  const [, first] = Object.values(shown.storeys)
  expect(views).toEqual([{ ...storeyed[0], display: { storey: first!.id, furniture: true } }, storeyed[1]])
  // Every reference still finds what it names, and what is drawn over what stays the same.
  expect(apply(shown, [{ do: 'move', ids: Object.values(shown.elements).filter(({ type }) => type !== 'opening').map(({ id }) => id), by: [1, 0] }], 'architect').ok).toBe(true)
  const named = (await seen(iPad, (await link(iPad, project)).token)).project
  const marks = (one: Project) => Object.keys(one.storeys).map((id) => {
    const drawing = planDrawing(one, id)
    return 'missing' in drawing ? drawing.missing : drawing.marks
  })
  // The architect also has the names of the windows, of the doors, of the layers and of the finishes.
  const elements = Object.fromEntries(Object.entries(villa.elements).map(([id, { name, ...one }]) => [id, one.type === 'room' ? { ...one, name } : one]))
  const finishes = Object.fromEntries(Object.entries(villa.finishes).map(([id, finish]) => [id, { ...finish, name: '–' }]))
  const assemblies = Object.fromEntries(Object.entries(villa.assemblies).map(([id, one]) => [id, { ...one, name: '–', layers: one.layers.map((layer) => ({ ...layer, name: '–' })) }]))
  expect(marks(named)).toEqual(marks({ ...villa, finishes, assemblies, elements: elements as Project['elements'] }))
})

test('what is incomplete for the architect is incomplete for the visitor', async () => {
  const { iPad } = await signedIn()
  const project = await put(iPad, incompleteVilla())
  const shown = await seen(iPad, (await link(iPad, project)).token)
  const unknown = (one: Project) => Object.values(one.levels).filter(({ elevation }) => elevation.status === 'unknown').length + JSON.stringify(one.globals).split('"unknown"').length - 1
  expect(unknown(incompleteVilla())).toBeGreaterThan(0)
  expect(JSON.stringify(shown.project)).toContain('"status":"unknown"')
})

test('a wrong, a revoked, an ended link and one to a deleted project give the same answer', async () => {
  const { server, iPad } = await signedIn()
  const project = await put(iPad, sampleVilla())
  const [revoked, ended, kept] = [await link(iPad, project), await link(iPad, project, {}, server.now() + DAY), await link(iPad, project)]
  expect((await visit(iPad, ended.token)).status).toBe(200)
  server.wait(DAY)
  await iPad.send(`DELETE /api/projects/${project}/links/${revoked.link.id}`)
  expect((await visit(iPad, kept.token)).status).toBe(200)
  await iPad.send(`DELETE /api/projects/${project}`)

  const answers = new Set<string>()
  for (const token of [revoked.token, ended.token, kept.token, 'A'.repeat(43), 'short', '', `${kept.token}x`, revoked.link.id]) {
    const answer = await visit(iPad, token)
    answers.add(`${answer.status} ${JSON.stringify([...answer.headers])} ${await answer.text()}`)
  }
  expect(answers.size).toBe(1)
  expect([...answers][0]).toContain("Ce lien ne fonctionne pas ou n'est plus valable. Demandez-en un nouveau à l'architecte.")
  // A project that is taken back has its links again.
  await iPad.send(`POST /api/projects/${project}/back`)
  expect((await visit(iPad, kept.token)).status).toBe(200)
})

test('a link that makes no sense is not made', async () => {
  const { server, iPad } = await signedIn()
  const project = await put(iPad, sampleVilla())
  expect((await link(iPad, project, {}, server.now())).text).toBe('La date de fin est déjà passée.')
  for (const shows of [null, {}, { ...ALL, furniture: 'yes' }, { ...ALL, sheets: true }, { ...ALL, storeys: [1] }]) {
    expect((await iPad.send(`POST /api/projects/${project}/links`, { title: 'Visite', ends: null, shows })).status).toBe(400)
  }
  const other = await put(iPad, sampleVilla())
  const { link: made } = await link(iPad, project)
  expect((await iPad.send(`DELETE /api/projects/${other}/links/${made.id}`)).status).toBe(404)
})
