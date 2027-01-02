import { expect, test } from 'vitest'
import type { Roof } from '../src/core/types'
import type { Link, NewLink, Problem, Shared, Shows } from '../src/online/types'
import { analyse, apply, type Command, type Origin, type Project, type Value } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { planDrawing } from '../src/draw'
import { landOf } from '../src/draw/land'
import { isPerson, people } from '../src/library/people'
import { createBrowser, DAY, put, signedIn, type Browser } from './server-kit'
import { wholeHouse } from './whole-house'

const ALL: Shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }
const link = (browser: Browser, project: string, shows: Partial<Shows> = {}, ends: number | null = null, id: string = crypto.randomUUID()) =>
  browser.ask<NewLink & Partial<Problem>>(`POST /api/projects/${project}/links`, { id, title: 'Visite de la maison', ends, shows: { ...ALL, ...shows } })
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
  const text = await (await visit(iPad, (await link(iPad, project, { finishes: false })).token)).text()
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
  // The architect also has the names of the windows, of the doors and of the layers.
  const elements = Object.fromEntries(Object.entries(villa.elements).map(([id, { name, ...one }]) => [id, one.type === 'room' ? { ...one, name } : one]))
  const assemblies = Object.fromEntries(Object.entries(villa.assemblies).map(([id, one]) => [id, { ...one, name: '–', layers: one.layers.map((layer) => ({ ...layer, name: '–' })) }]))
  expect(marks(named)).toEqual(marks({ ...villa, assemblies, elements: elements as Project['elements'] }))
})

test('finishes are shown with their names, or not at all', async () => {
  const { iPad } = await signedIn()
  const villa = sampleVilla()
  const project = await put(iPad, villa)
  const shown = async (shows: Partial<Shows>) => (await seen(iPad, (await link(iPad, project, shows)).token)).project
  const names = ({ finishes }: Project) => Object.values(finishes).map(({ name }) => name)
  // Only those that something carries: another one may be an idea that the architect has not shown yet.
  const carried = new Set(Object.values(villa.finishes).filter(({ id }) => JSON.stringify([villa.elements, villa.assemblies]).includes(`"${id}"`)).map(({ name }) => name))
  expect(carried.size).toBeGreaterThan(3)
  expect(new Set(names(await shown({})))).toEqual(carried)
  const plain = await shown({ finishes: false })
  expect(names(plain)).toEqual([])
  expect(Object.keys(plain.elements).length).toBe(Object.keys(villa.elements).length)
  // The core accepts it, so that nothing points to a finish that is not there.
  expect(apply(plain, [{ do: 'rename', name: 'Essai' }], 'architect').ok).toBe(true)
  expect(analyse(plain).rooms.size).toBe(analyse(villa).rooms.size)
})

test('people and furniture are chosen apart', async () => {
  const { iPad } = await signedIn()
  const villa = sampleVilla()
  const [room] = Object.values(villa.elements).filter((element) => element.type === 'room')
  const someone = apply(villa, [{ do: 'add', to: 'elements', entry: { id: 'someone', type: 'item', model: people[0]!.id, storey: room!.storey, at: room!.at, rotation: 0 } }], 'architect')
  if (!someone.ok) throw new Error(someone.reason)
  const project = await put(iPad, someone.project)
  const count = async (shows: Partial<Shows>) => {
    const items = Object.values((await seen(iPad, (await link(iPad, project, shows)).token)).project.elements).filter((element) => element.type === 'item')
    const persons = items.filter(({ model }) => isPerson(model)).length
    return { persons, furniture: items.length - persons }
  }
  const furniture = Object.values(villa.elements).filter(({ type }) => type === 'item').length
  expect(await count({})).toEqual({ persons: 1, furniture })
  expect(await count({ people: false })).toEqual({ persons: 0, furniture })
  expect(await count({ furniture: false })).toEqual({ persons: 1, furniture: 0 })
})

test('the surroundings tell where the building is: they only go with a link that shows them', async () => {
  const { iPad } = await signedIn()
  const given = { status: 'confirmed', value: 21, origin: { kind: 'architect' } }
  const around = { extract: crypto.randomUUID(), at: [0, 0], zero: given, heights: { storey: given, building: given, tree: given }, corrections: {}, credits: [{ text: 'Carte inventée', link: 'https://carte.example' }] }
  const placed = apply(sampleVilla(), [
    { do: 'settings', field: ['around'], to: around }, { do: 'settings', field: ['location'], to: { latitude: 12.3456, longitude: 65.4321, name: 'Rue inventée 1' } },
  ], 'architect')
  if (!placed.ok) throw new Error(placed.reason)
  const project = await put(iPad, placed.project)
  const shown = async (surroundings: boolean) => (await seen(iPad, (await link(iPad, project, { surroundings })).token)).project.settings
  expect((await shown(false)).around).toBeUndefined()
  expect((await shown(true)).around).toMatchObject({ extract: around.extract, credits: around.credits, zero: { value: 21 } })
  // The address in words is never sent, whatever the picture of the street shows.
  expect((await shown(true)).location).toBeNull()
})

test('a link that shows the surroundings sends the maps, and no drawing that the project would name in their place', async () => {
  const { server, iPad } = await signedIn()
  const unknown = { status: 'unknown' }
  const [drawing, maps] = [crypto.randomUUID(), crypto.randomUUID()]
  const around = (extract: string): Command => ({ do: 'settings', field: ['around'], to: { extract, at: [0, 0], zero: unknown, heights: { storey: unknown, building: unknown, tree: unknown }, corrections: {}, credits: [] } })
  const project = await put(iPad, sampleVilla())
  const contents = { [drawing]: new TextEncoder().encode('%PDF-1.7 un plan inventé'), [maps]: Uint8Array.from([0x1f, 0x8b, 8, 0, 1, 2, 3]) }
  for (const [id, bytes] of Object.entries(contents)) {
    await iPad.ask(`POST /api/projects/${project}/files`, { id, name: 'fichier', size: bytes.length })
    expect((await iPad.send(`PUT /api/projects/${project}/files/${id}/pieces/0`, bytes)).status).toBe(200)
  }
  const { token } = await link(iPad, project)
  const sent = async (extract: string, base: number) => {
    expect(await iPad.ask(`POST /api/projects/${project}/changes`, { id: crypto.randomUUID(), base, operation: { do: 'run', label: 'Alentours', commands: [around(extract)] } })).toMatchObject({ version: base + 1 })
    return createBrowser(server).send('GET /api/shared/surroundings', undefined, { Authorization: `Bearer ${token}` })
  }
  const shown = await sent(maps, 1)
  expect([shown.status, shown.headers.get('Content-Type')]).toEqual([200, 'application/vnd.archibuilder.surroundings'])
  const refused = await sent(drawing, 2)
  expect([refused.status, await refused.text()]).toEqual([404, expect.not.stringContaining('PDF')])
  // The architect still reads it.
  expect((await iPad.send(`GET /api/projects/${project}/files/${drawing}`)).status).toBe(200)
})

test('a house with roofs, a stair with a railing and a land has the same areas and the same ground', async () => {
  const { iPad } = await signedIn()
  const house = wholeHouse()
  const project = await put(iPad, house)
  const shown = async (shows: Partial<Shows>) => (await seen(iPad, (await link(iPad, project, { surroundings: false, ...shows })).token)).project
  const areas = (one: Project) => [...analyse(one).rooms].map(([id, { area }]) => [one.elements[id]!.name, area])

  const whole = await shown({})
  expect(areas(whole)).toEqual(areas(house))
  const terrainOf = (one: Project) => {
    const { walls, ...terrain } = landOf(one).land!.terrain
    return { ...terrain, walls: walls.map(({ dig, ...wall }) => wall) }
  }
  expect(terrainOf(whole)).toEqual(terrainOf(house))
  expect(apply(whole, [{ do: 'rename', name: 'Essai' }], 'architect').ok).toBe(true)
  // Nothing says what the architect called the parts of her land.
  const { marks, digs } = house.settings.ground!
  for (const { id } of [...marks, ...digs]) expect(JSON.stringify(whole), id).not.toContain(`"${id}"`)

  const inside = await shown({ sections: false, elevations: false })
  expect(inside.settings).not.toHaveProperty('ground')
  expect(areas(inside)).toEqual(areas(house))
})

test('heights above the sea stay with the architect, unless the surroundings are shown', async () => {
  const { iPad } = await signedIn()
  const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
  const ground = (above: 'zero' | 'sea', height: number) => ({
    outline: { points: [[-20, -20], [40, -20], [40, 40], [-20, 40]] }, digs: [], zero: given(123.5),
    marks: [{ id: 'street', name: 'Rue SECRET', kind: 'point', at: [-10, -10], height: { above, value: given(height) } }],
  })
  const villa = apply(sampleVilla(), [{ do: 'settings', field: ['ground'], to: ground('sea', 123) }], 'architect')
  if (!villa.ok) throw new Error(villa.reason)
  const project = await put(iPad, villa.project)
  const land = async (surroundings: boolean) => (await seen(iPad, (await link(iPad, project, { surroundings })).token)).project.settings.ground!
  const hidden = await land(false)
  expect(JSON.stringify(hidden)).not.toMatch(/12\d|SECRET|street/)
  expect(hidden.marks).toMatchObject([{ height: { above: 'zero', value: { value: -0.5 } } }])
  expect(await land(true)).toMatchObject({ zero: { value: 123.5 }, marks: [{ height: { above: 'sea', value: { value: 123 } } }] })
})

test('a link asked for twice, because the first answer was lost, is one link', async () => {
  const { iPad } = await signedIn()
  const project = await put(iPad, sampleVilla())
  const id = crypto.randomUUID()
  const [lost, kept] = [await link(iPad, project, {}, null, id), await link(iPad, project, { views: false }, null, id)]
  expect((await iPad.ask<{ links: Link[] }>(`GET /api/projects/${project}/links`)).links).toEqual([kept.link])
  expect([(await visit(iPad, lost.token)).status, (await visit(iPad, kept.token)).status]).toEqual([404, 200])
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
    expect((await iPad.send(`POST /api/projects/${project}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows })).status).toBe(400)
  }
  const other = await put(iPad, sampleVilla())
  const { link: made } = await link(iPad, project)
  expect((await iPad.send(`DELETE /api/projects/${other}/links/${made.id}`)).status).toBe(404)
})
