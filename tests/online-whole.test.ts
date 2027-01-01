import { expect, test } from 'vitest'
import { createClient } from '../src/online/api'
import { createOnline } from '../src/online/online'
import type { NewLink, News, Opened, Shared, Shows } from '../src/online/types'
import { analyse, apply, type Command, type Project, type Value } from '../src/project'
import { people } from '../src/library/people'
import { connected } from './connector-kit'
import { add, given } from './core-sample'
import { FakeSignals, memory } from './online-server'
import { createBrowser, type Browser, type Server } from './server-kit'
import { createPasskey } from './server-passkey'
import { wholeHouse } from './whole-house'

/** One project with everything that the app knows goes online, to a second device, to a client and to Claude. */

/** Every private word and identifier has it. */
const SECRET = 'SECRET'
const SHEETS = ['plan-SECRET', 'coupe-SECRET'] as const
const disputed: Value = {
  status: 'proposed', value: 1.5, certainty: 0.4321, origin: { kind: 'written', sheet: SHEETS[0], at: [12, 34], text: '1,50 SECRET' },
  candidates: [{ value: 1.55, origin: { kind: 'measured', sheet: SHEETS[1], precision: 0.02 }, certainty: 0.4 }, { value: 1.6, origin: { kind: 'written', sheet: SHEETS[1] }, certainty: 0.3 }],
}
const settings = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to })
const rename = (id: string, name: string): Command => ({ do: 'set', in: 'elements', id, field: ['name'], to: name })

const everything = (): Project => wholeHouse(
  { do: 'rename', name: 'Maison SECRET' },
  settings('titleBlock', { project: SECRET, client: SECRET, author: SECRET }),
  settings('location', { latitude: 12.3456, longitude: 65.4321, name: SECRET }),
  settings('around', {
    extract: 'b5f0e2c4-1111-4222-8333-444455556666', at: [3, 4], zero: given(21.5), heights: { storey: given(3), building: given(9), tree: given(8) },
    corrections: { way1: { hidden: true }, way2: { height: 7 }, way3: { hidden: true, height: 5, outline: [{ outer: [[40, 0], [52, 0], [52, 9], [40, 9]], holes: [] }] }, tree1: { moved: [2, -1] } },
    own: { 'a-shed': { outline: [{ outer: [[-30, 5], [-24, 5], [-24, 9], [-30, 9]], holes: [] }], height: 3.2 }, 'a-elm': { at: [18, -22] } },
    credits: [{ text: 'Carte inventée', link: 'https://carte.example' }],
  }),
  settings('croquis', {
    hand: { tool: 'ink', looseness: 0.6 }, people: true, serving: { bedroom: true }, facts: { area: { text: { now: SECRET, was: 'Surface' } } },
    notes: { 'note-SECRET': { croquis: 'section', on: { element: 'chimney', at: [8, 5, 9] }, text: SECRET, strokes: [[[0, 0, 0.5], [4, 2, 0.9]]] } },
  }),
  add('sheets', { id: SHEETS[0], name: 'Feuille SECRET', shows: { kind: 'plan', storey: 'ground' }, size: [1600, 1200], file: { id: 'file-SECRET', name: 'SECRET.pdf' }, placed: { at: [0, 0], rotation: 0, metresPerPixel: 0.01 } }),
  add('sheets', { id: SHEETS[1], name: 'Coupe SECRET', shows: { kind: 'unknown' } }),
  add('dimensions', { id: 'dim-SECRET', sheet: SHEETS[0], value: 1.5, at: [[12, 34], [20, 34]], measures: { kind: 'length', label: SECRET, between: { from: { kind: 'opening', opening: 'F2', edge: 'start' }, to: { kind: 'opening', opening: 'F2', edge: 'end' } } } }),
  { do: 'set', in: 'elements', id: 'F2', field: ['width'], to: disputed },
  { do: 'set', in: 'elements', id: 'chimney', field: ['seen'], to: { status: 'proposed', origin: disputed.origin, certainty: 0.4321 } },
  ...['roof', 'ramp', 'chimney'].map((id) => rename(id, `${id} SECRET`)),
  ...['facade', 'partition', 'floor', 'cover', 'crest'].map((id): Command => ({ do: 'set', in: 'assemblies', id, field: ['name'], to: `${id} SECRET` })),
  ...['living', 'mezzanine'].map((storey, n) => add('elements', { id: `person-${n}`, type: 'item', model: people[n]!.id, storey: n === 0 ? 'ground' : 'first', at: [3 + n, 6], rotation: 0 })),
)

const ALL: Shows = { storeys: null, furniture: true, people: true, finishes: true, surroundings: true, rooms: true, sections: true, elevations: true, views: true }

/** The app itself on another device of the architect, which keeps its copies and hears every change. */
function appOn(browser: Browser, server: Server) {
  const copies = memory()
  const client = createClient((address, { method, body, headers } = {}) => browser.send(`${method ?? 'GET'} ${address}`, body ?? undefined, headers as Record<string, string>))
  const socket = (project: string, since: number) => {
    const line = Object.assign(new EventTarget(), { send() {}, close() {} })
    const hear = (news: News) => queueMicrotask(() => line.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(news) })))
    const news = Object.assign([] as News[], { push: (one: News) => { hear(one); return 0 } })
    server.screens.push({ project, session: 'second', news, isClosed: null })
    const missed = server.online.room(project).since(since) as unknown as string | null
    queueMicrotask(() => line.dispatchEvent(new Event('open')))
    if (missed) hear(JSON.parse(missed))
    return line as never
  }
  return { copies, online: createOnline({ client, copies, signals: new FakeSignals(), socket, passkeys: { create: async () => ({}) as never, get: async () => ({}) as never } }) }
}

/** One change of each new kind, as the app makes them. */
const CHANGES: Record<string, Command[]> = {
  'Pente du toit': [{ do: 'set', in: 'elements', id: 'roof', field: ['slopes'], to: { 0: given(35), 2: given(35) } }],
  Lucarne: [{ do: 'set', in: 'elements', id: 'roof', field: ['openings', 1, 'width'], to: given(2.2) }],
  'Mur courbe': [{ do: 'set', in: 'elements', id: 'studio-west', field: ['path', 'bulges'], to: { 0: -0.25 } }],
  Cour: [{ do: 'settings', field: ['ground', 'digs', 0, 'sides', 0], to: { hold: 'slope', angle: given(45) } }],
  'Une des lectures': [{ do: 'set', in: 'elements', id: 'F2', field: ['width'], to: given(1.55) }],
  Feuille: [{ do: 'set', in: 'sheets', id: SHEETS[1], field: ['shows'], to: { kind: 'section', section: 'AA' } }],
  Alentours: [{ do: 'settings', field: ['around', 'corrections'], to: { way1: { hidden: true } } }],
  'Voisin redessiné': [{ do: 'settings', field: ['around', 'corrections', 'way2'], to: { height: 7, outline: [{ outer: [[60, 0], [70, 0], [70, 8], [64, 12]], holes: [] }] } }],
  'Bâtiment ajouté': [{ do: 'settings', field: ['around', 'own', 'a-new'], to: { outline: [{ outer: [[0, 40], [9, 40], [9, 52]], holes: [] }] } }],
  'Arbre déplacé': [{ do: 'settings', field: ['around', 'own', 'a-elm'], to: { at: [19.5, -22], height: 11 } }],
  Croquis: [{ do: 'settings', field: ['croquis', 'hand'], to: { tool: 'felt' } }],
  Personne: [{ do: 'move', ids: ['person-0'], by: [0.5, 0] }],
}

test('a project with everything: a second device follows each change, and each undo brings back what there was', { timeout: 30_000 }, async () => {
  const house = everything()
  const { server, iPad, id, change, project } = await connected(house)
  expect(await project()).toEqual({ ...house, id })
  const laptop = createBrowser(server)
  laptop.cookie = iPad.cookie
  const { online } = appOn(laptop, server)
  await online.refresh()
  const line = await online.open(id)
  expect(line.state.get().project).toEqual({ ...house, id })

  for (const [label, commands] of Object.entries(CHANGES)) {
    const before = await project()
    const expected = apply(before, commands, 'architect')
    if (!expected.ok) throw new Error(`${label}: ${expected.reason}`)
    expect(expected.project, label).not.toEqual(before)
    await change(label, { do: 'run', commands })
    await expect.poll(() => line.state.get().project, { message: label }).toEqual(expected.project)
    await change(label, { do: 'undo' })
    await expect.poll(() => line.state.get().project, { message: `${label}, undone` }).toEqual(before)
  }
  // The second device changes, and the first one finds it.
  expect(line.change({ do: 'run', label: 'Lucarne', commands: CHANGES.Lucarne! })).toBeNull()
  await line.settle()
  await expect.poll(async () => (await project()).elements.roof).toMatchObject({ openings: [{}, { width: { value: 2.2 } }] })
  line.dispose()
})

test('a client who sees all of it learns nothing that is private', async () => {
  const house = everything()
  const { server, iPad, id } = await connected(house)
  const phone = createBrowser(server)
  const seen = async (shows: Partial<Shows>) => {
    const { token } = await iPad.ask<NewLink>(`POST /api/projects/${id}/links`, { id: crypto.randomUUID(), title: 'Visite', ends: null, shows: { ...ALL, ...shows } })
    return (await phone.send('GET /api/shared', undefined, { Authorization: `Bearer ${token}` })).text()
  }
  const text = await seen({})
  for (const word of [SECRET, id, 'candidates', '1.55', '0.4321', 'written', 'measured', '12.3456', 'croquis', 'titleBlock":{']) expect(text, word).not.toContain(word)
  // The architect chose the identifiers too.
  expect(text.match(/"(id|storey|level|wall|stair|assembly|floor|walls|edge)":"(?!n\d{6}")[^"]*"/g)).toEqual(['"id":"visit"'])

  const { project: shown } = JSON.parse(text) as Shared
  const kinds = (one: Project) => Object.values(one.elements).map(({ type }) => type).sort()
  expect(kinds(shown)).toEqual(kinds(house))
  const areas = (one: Project) => [...analyse(one).rooms].map(([room, { area }]) => [one.elements[room]!.name, area])
  expect(areas(shown)).toEqual(areas(house))
  expect(shown.settings).toMatchObject({ around: { credits: [{ text: 'Carte inventée' }] }, ground: { digs: [{ kind: 'well' }] } })
  // The visitor sees the neighbours as the architect changed them. Of a hidden one, nothing but that it is hidden.
  const { around } = house.settings
  expect(shown.settings.around).toMatchObject({ own: around!.own, corrections: { ...around!.corrections, way3: { hidden: true } } })
  expect(shown.settings.around!.corrections.way3).toEqual({ hidden: true })

  // Without the surroundings nothing says where the plot is, and without people nobody stands there.
  const bare = JSON.parse(await seen({ surroundings: false, people: false, sections: false, elevations: false })) as Shared
  expect(bare.project.settings).not.toHaveProperty('around')
  expect(bare.project.settings).not.toHaveProperty('ground')
  expect(kinds(bare.project).length).toBe(kinds(house).length - 2)
})

test('Claude reads the new shapes and proposes changes of them, or is told that the app does it', async () => {
  const house = everything()
  const { project, claude, askForChange, change } = await connected(house)
  const { use } = await claude()
  const { code } = await askForChange()
  const asked = async (cherche: string) => (await use('get_work', { code, cherche })).text.split('\n').filter((row) => row.startsWith('elements')).map((row) => JSON.parse(row.slice('elements '.length).replace(/ \([^{}]*\)$/, '')) as Record<string, unknown>)
  const [roof] = (await asked('toit')).filter(({ id }) => id === 'roof')
  expect(roof).toMatchObject({ slopes: { 0: 40, 2: 40 }, sides: { 0: { overhang: 0.4 } }, openings: [{ kind: 'window', up: 2 }, { kind: 'dormer', walls: 0.15, window: { sill: 0.6 } }] })
  expect(JSON.stringify(await asked('fenêtre'))).not.toMatch(/candidates|certainty|origin/)

  const demande = 'Un essai'
  const ask = (changes: unknown[]) => use('change_project', { code, demande, changes })
  const set = (id: string, field: Array<string | number>, to: unknown) => ({ do: 'set', in: 'elements', id, field, to })
  const proposal = (value: number) => ({ status: 'proposed', value, origin: { kind: 'request', text: demande } })
  const before = await project()
  // What Claude read, it can write back with other numbers.
  const [skylight, dormer] = (roof as unknown as { openings: [object, { window: object }] }).openings
  const answer = await ask([
    set('roof', ['slopes', 0], 35), set('roof', ['sides', 0, 'overhang'], 0.5), set('roof', ['openings'], [{ ...skylight, up: 1.5, length: 1 }, { ...dormer, slopes: { sides: 30 }, window: { ...dormer.window, mullions: [0.8] } }]),
    set('studio-west', ['path', 'bulges'], { 0: -0.25 }), set('studio-west', ['cap', 'left'], 0.04), set('F1', ['jambs', 'start'], 80), set('B0', ['mullions', 0], 1.2), set('F0', ['ledge', 'out'], 0.06),
    set('E-1', ['landings', 0, 'at'], 2), set('person-0', ['at'], [3.5, 6]),
    { do: 'add', to: 'elements', entry: { id: 'abri', type: 'roof', storey: 'ground', outline: { points: [[12, 0], [15, 0], [15, 3], [12, 3]] }, holes: [], assembly: 'cover', top: { level: 'zero', offset: 2.5 }, slopes: { 0: 10 }, sides: { 0: { overhang: 0.3 } }, flatAbove: null } },
  ])
  expect(answer).toMatchObject({ isRefused: false })
  const { elements } = await project()
  expect(elements).toMatchObject({
    roof: { slopes: { 0: proposal(35) }, sides: { 0: { overhang: proposal(0.5) } }, openings: [{ up: proposal(1.5), length: proposal(1) }, { slopes: { sides: proposal(30) }, window: { mullions: [proposal(0.8)] } }] },
    'studio-west': { path: { bulges: { 0: -0.25 } }, cap: { left: proposal(0.04) } },
    F1: { jambs: { start: proposal(80) } }, B0: { mullions: [proposal(1.2)] }, F0: { ledge: { out: proposal(0.06) } }, 'E-1': { landings: [{ at: proposal(2) }] },
    'person-0': { at: [3.5, 6] }, abri: { slopes: { 0: proposal(10) }, flatAbove: { status: 'unknown' } },
  })
  await change('', { do: 'undo' })
  expect(await project()).toEqual(before)

  for (const given of [
    { do: 'settings', field: ['ground', 'digs', 0, 'bottom'], to: { level: 'low', offset: 0 } }, { do: 'settings', field: ['around'] }, { do: 'settings', field: ['croquis', 'people'], to: false },
    { do: 'remove', from: 'sheets', id: SHEETS[0] }, { do: 'answer', question: 'anything', value: 1.55 },
  ]) expect(await ask([given])).toMatchObject({ isRefused: true, text: "Ceci ne peut pas être changé depuis une conversation. L'architecte le fait dans l'application." })
  expect(await project()).toEqual(before)
})
