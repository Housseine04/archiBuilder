import { expect, test } from 'vitest'
import { VERSION } from '../src/app/version'
import { OUTDATED, type Change, type News, type Opened, type Operation, type ProjectCard, type Problem, type StoredFile, type Upload } from '../src/online/types'
import { analyse, apply, emptyProject, type Command, type Project, type Value } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createBrowser, DAY, put, signedIn, type Browser } from './server-kit'

const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
const setGlobal = (id: string, value: number): Command => ({ do: 'set', in: 'globals', id, field: ['value'], to: given(value) })
const run = (label: string, ...commands: Command[]): Operation => ({ do: 'run', label, commands })
const LIVE = { Upgrade: 'websocket', Origin: 'https://app.example.org' }

const change = (browser: Browser, project: string, base: number, operation: Operation, id: string = crypto.randomUUID()) =>
  browser.ask<News & Partial<Problem>>(`POST /api/projects/${project}/changes`, { id, base, operation } satisfies Change)
const open = (browser: Browser, project: string) => browser.ask<Opened>(`GET /api/projects/${project}`)
const partition = ({ project }: Opened) => (project.globals.partition!.value as { value: number }).value

/** What a screen does with the news. */
function takenIn(project: Project, { changes }: News): Project {
  const next = structuredClone(project) as unknown as Record<string, Record<string, unknown>> & { name: unknown }
  for (const { in: part, id, to } of changes) {
    if (part === 'name') next.name = to as never
    else if (to === undefined) delete next[part]![id]
    else next[part]![id] = to
  }
  return next as unknown as Project
}

test('a project comes back as it was sent, in the same order', async () => {
  const { iPad } = await signedIn()
  const villa = sampleVilla()
  const views = [{ id: 'v', name: 'Depuis la rue' }]
  const id = await put(iPad, villa, views)
  const opened = await open(iPad, id)
  expect(JSON.stringify(opened.project.elements)).toBe(JSON.stringify(villa.elements))
  expect(opened).toMatchObject({ version: 1, views, versions: [], steps: [], canUndo: false, canRedo: false, project: { ...villa, id } })
  const { projects } = await iPad.ask<{ projects: ProjectCard[] }>('GET /api/projects')
  expect(projects.map(({ name, used, removed }) => [name, used, removed])).toEqual([[villa.name, 0, null]])
  // Sent again because the connection dropped: nothing is made twice.
  expect((await iPad.send(`PUT /api/projects/${id}`, { project: { ...villa, id, name: 'Autre' }, views })).status).toBe(200)
  expect((await open(iPad, id)).project.name).toBe(villa.name)
})

test('a page of before, which does not know the format of today, is led to the newer version: it reads nothing of a project, changes nothing and puts nothing online', async () => {
  const { server, iPad, passkey } = await signedIn()
  const villa = sampleVilla()
  const id = await put(iPad, villa)
  const newer = { code: 'outdated', text: OUTDATED }
  // The words are all that such a page shows: they name the line that loads the newer version, which loading the page again does not.
  expect(OUTDATED).toContain('touchez « Recharger » sur la ligne « Nouvelle version prête »')
  // A page of before keeps what it was refused under these very words, and the newer page knows it by them: they stay as they are, to the letter.
  expect(OUTDATED).toBe("Les projets en ligne demandent la nouvelle version d'archiBuilder. Au bas de l'écran, touchez « Recharger » sur la ligne « Nouvelle version prête ». Si cette ligne n'y est pas, rechargez la page, ou fermez archiBuilder puis rouvrez-le : elle apparaît après quelques secondes. Rien n'est perdu : un changement refusé pour cela sera envoyé par la nouvelle version.")
  // 4 is what a page knew before a storey could say where its visit begins.
  for (const knows of [null, 4, VERSION - 1]) {
    const old = createBrowser(server, { knows })
    await old.signIn(passkey)
    expect(await old.ask(`GET /api/projects/${id}`)).toEqual(newer)
    expect(await change(old, id, 1, run('Nom du projet', { do: 'rename', name: 'Autre' }))).toEqual(newer)
    expect(await old.ask(`GET /api/projects/${id}/versions/${crypto.randomUUID()}`)).toEqual(newer)
    const live = await old.send(`GET /api/projects/${id}/live?since=1`, undefined, LIVE)
    expect([live.status, await live.json()]).toEqual([422, newer])
    // It could not open what it puts online: the project stays on its device, and is not in the list.
    const own = crypto.randomUUID()
    expect(await old.ask(`PUT /api/projects/${own}`, { project: { ...villa, id: own }, views: [] })).toEqual(newer)
    // What says nothing of what a project holds still answers: the list, and the way to sign out.
    expect((await old.ask<{ projects: ProjectCard[] }>('GET /api/projects')).projects.map((card) => card.id)).toEqual([id])
  }
  expect(server.screens).toEqual([])
  expect(await open(iPad, id)).toMatchObject({ version: 1, project: { name: villa.name } })
  // The live line of a browser has no headers: it says it in its address.
  const line = createBrowser(server, { knows: null })
  await line.signIn(passkey)
  expect((await line.send(`GET /api/projects/${id}/live?since=1&format=${VERSION}`, undefined, LIVE)).status).toBe(200)
  expect(server.screens).toHaveLength(1)
})

test('a damaged project is refused as a whole', async () => {
  const { iPad } = await signedIn()
  const id = crypto.randomUUID()
  const villa = { ...sampleVilla(), id }
  const wall = Object.values(villa.elements).find((element) => element.type === 'wall')!
  const wrong: unknown[] = [
    null, {}, { ...villa, format: 2 }, { ...villa, id: 'other' }, { ...villa, name: ' ' }, { ...villa, extra: 1 }, { ...villa, levels: {} },
    { ...villa, elements: { ...villa.elements, [wall.id]: { ...wall, storey: 'nowhere' } } },
    { ...villa, elements: { ...villa.elements, [wall.id]: { ...wall, note: 'x' } } },
    { ...villa, settled: JSON.parse('{"__proto__":{"choice":1}}') },
  ]
  for (const project of wrong) expect((await iPad.ask(`PUT /api/projects/${id}`, { project, views: [] })).code).toBe('refused')
  expect((await iPad.send(`GET /api/projects/${id}`)).status).toBe(404)
  expect((await iPad.ask<{ projects: [] }>('GET /api/projects')).projects).toEqual([])
})

test('a change is checked by the core, kept, and seen at once by every screen', async () => {
  const { server, iPad, passkey } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const laptop = createBrowser(server)
  await laptop.signIn(passkey)
  await laptop.send(`GET /api/projects/${id}/live?since=1`, undefined, LIVE)
  const before = await open(laptop, id)

  const news = await change(iPad, id, 1, run('Épaisseur des cloisons', setGlobal('partition', 0.12)))
  expect(news.version).toBe(2)
  expect(news.steps).toMatchObject([{ label: 'Épaisseur des cloisons', author: 'architect', at: server.now(), undone: false }])
  expect(server.screens[0]!.news).toEqual([news])
  const after = await open(iPad, id)
  expect(partition(after)).toBe(0.12)
  expect(takenIn(before.project, server.screens[0]!.news[0]!)).toEqual(after.project)

  // The words are those of the core, and nothing of the group stays.
  const commands = [setGlobal('partition', 0.15), setGlobal('partition', -1)]
  const local = apply(after.project, commands, 'architect')
  const refused = await change(iPad, id, 2, run('Cloisons', ...commands))
  expect(refused).toEqual({ code: 'refused', text: local.ok ? '' : local.reason, index: 1 })
  expect(partition(await open(iPad, id))).toBe(0.12)
})

test('a croquis with 200 000 places of the Pencil is kept, sent and taken back like the rest', { timeout: 30_000 }, async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  // About 20 letters for each place: 4 MB in one setting, twice what one row can hold.
  const strokes = Array.from({ length: 400 }, (_, n) => Array.from({ length: 500 }, (_, i) => [n + i / 1000, i + 0.125, 0.512]))
  const croquis = { notes: { n1: { croquis: 'angle', on: {}, strokes } } }
  expect(JSON.stringify(croquis).length).toBeGreaterThan(2.5 * 1024 * 1024)
  const news = await change(iPad, id, 1, run('Note', { do: 'settings', field: ['croquis'], to: croquis }))
  expect(news).toMatchObject({ version: 2, changes: [{ in: 'settings', id: 'croquis' }] })
  server.sleep()
  expect((await open(iPad, id)).project.settings.croquis).toEqual(croquis)
  // A short one in its place leaves nothing of the long one.
  await change(iPad, id, 2, run('Note', { do: 'settings', field: ['croquis'], to: { eye: 'street' } }))
  server.sleep()
  expect((await open(iPad, id)).project.settings.croquis).toEqual({ eye: 'street' })
  await change(iPad, id, 3, { do: 'undo' })
  await change(iPad, id, 4, { do: 'undo' })
  server.sleep()
  expect((await open(iPad, id)).project.settings).toEqual(sampleVilla().settings)
})

test.each(['', 'x'])('long notes with pictures among the letters come back whole (%s)', async (shift) => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  // 999 letters, where each house takes two: whatever its parity, a cut at 500 000 falls inside one of them once.
  const text = `${shift}${'🏠'.repeat(499)}`
  const croquis = { notes: Object.fromEntries(Array.from({ length: 1100 }, (_, n) => [`n${1000 + n}`, { croquis: 'angle', on: {}, text }])) }
  await change(iPad, id, 1, run('Notes', { do: 'settings', field: ['croquis'], to: croquis }))
  server.sleep()
  expect((await open(iPad, id)).project.settings.croquis).toEqual(croquis)
})

test('two screens at once: one wins, the other learns what changed and sends again', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const both = await Promise.all([
    change(iPad, id, 1, run('Cloisons', setGlobal('partition', 0.12))),
    change(iPad, id, 1, run('Allèges', setGlobal('window-sill', 1))),
  ])
  expect(both.map(({ code }) => code)).toEqual([undefined, 'behind'])
  const late = both[1]!
  expect(late.text).toBe('Ce projet a changé entre-temps sur un autre écran.')
  expect(late.news!.changes).toEqual([{ in: 'globals', id: 'partition', to: expect.objectContaining({ value: given(0.12) }) }])
  expect((await change(iPad, id, late.news!.version, run('Allèges', setGlobal('window-sill', 1)))).version).toBe(3)
  expect((await open(iPad, id)).steps.map(({ label }) => label)).toEqual(['Cloisons', 'Allèges'])
})

test('a change sent again after a lost connection is done once', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const same = crypto.randomUUID()
  const first = await change(iPad, id, 1, run('Cloisons', setGlobal('partition', 0.12)), same)
  expect(first.version).toBe(2)
  expect(await change(iPad, id, 1, run('Cloisons', setGlobal('partition', 0.12)), same)).toEqual(first)
  expect((await open(iPad, id)).version).toBe(2)
})

test('undo and redo work on another device, and a new change closes the way forward', async () => {
  const { server, iPad, passkey } = await signedIn()
  const id = await put(iPad, sampleVilla())
  await change(iPad, id, 1, run('Cloisons', setGlobal('partition', 0.12)))
  await change(iPad, id, 2, run('Encore', setGlobal('partition', 0.14)))
  const laptop = createBrowser(server)
  await laptop.signIn(passkey)
  expect(await change(laptop, id, 3, { do: 'undo' })).toMatchObject({ version: 4, canUndo: true, canRedo: true, steps: [{ label: 'Encore', undone: true }] })
  expect(partition(await open(iPad, id))).toBe(0.12)
  expect(await change(laptop, id, 4, { do: 'undo' })).toMatchObject({ canUndo: false, canRedo: true })
  expect(partition(await open(iPad, id))).toBe(0.1)
  await change(laptop, id, 5, { do: 'redo' })
  await change(laptop, id, 6, { do: 'redo' })
  expect(partition(await open(iPad, id))).toBe(0.14)
  await change(laptop, id, 7, { do: 'undo' })
  await change(laptop, id, 8, run('Autrement', setGlobal('partition', 0.08)))
  expect(await open(iPad, id)).toMatchObject({ canRedo: false, steps: [{ undone: false }, { undone: true }, { undone: false }] })
  // Nothing to do again: the state stays the same.
  expect(await change(laptop, id, 9, { do: 'redo' })).toMatchObject({ version: 9, changes: [] })
})

test('everything undone gives back the project of the first day', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const before = await open(iPad, id)
  // A wall goes with its windows, and a command moves everything that is left.
  const { elements } = before.project
  const wall = Object.values(elements).flatMap((element) => (element.type === 'opening' ? [element.wall] : []))[0]!
  const left = Object.values(elements).filter((element) => element.id !== wall && element.type !== 'opening').map(({ id }) => id)
  const groups: Command[][] = [
    [{ do: 'rename', name: 'Maison du lac' }, { do: 'settings', field: ['north'], to: given(90) }],
    [{ do: 'add', to: 'levels', entry: { id: 'attic', name: 'Combles', elevation: given(12) } }, { do: 'add', to: 'storeys', entry: { id: 'attic', name: 'Combles', order: 3, level: 'attic' } }],
    [{ do: 'remove', from: 'elements', id: wall }],
    [{ do: 'move', ids: left, by: [2, 1] }],
  ]
  let version = 1
  for (const commands of groups) {
    const news = await change(iPad, id, version, run('Étape', ...commands))
    if (news.code) throw new Error(news.text)
    version = news.version
  }
  expect((await open(iPad, id)).project.name).toBe('Maison du lac')
  for (let n = 0; n < groups.length; n++) version = (await change(iPad, id, version, { do: 'undo' })).version
  expect((await open(iPad, id)).project).toEqual(before.project)
})

test('what Claude does for one request is taken back in one go', async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const request = { id: 'request-1', label: 'Agrandir les fenêtres' }
  const ask = async (base: number, operation: Operation) =>
    JSON.parse(await server.online.room(id).change({ author: 'claude', request }, JSON.stringify({ id: crypto.randomUUID(), base, operation }))) as News
  const claude = (base: number, ...commands: Command[]) => ask(base, run('Une partie', ...commands))
  const rename = (finish: string): Command => ({ do: 'set', in: 'finishes', id: finish, field: ['colour'], to: '#ffffff' })
  const [first, second] = Object.keys((await open(iPad, id)).project.finishes)
  await server.online.room(id).live(new Request('https://x/'), 's', 1)
  await claude(1, rename(first!))
  await claude(2, rename(second!))
  expect(server.screens[0]!.news).toHaveLength(2)
  const { steps } = await open(iPad, id)
  expect(steps).toMatchObject([{ author: 'claude', label: 'Agrandir les fenêtres', request: 'request-1' }, { author: 'claude', request: 'request-1' }])
  expect((await change(iPad, id, 3, { do: 'undo' })).steps.map(({ undone }) => undone)).toEqual([true, true])
  expect((await open(iPad, id)).project.finishes).toEqual(sampleVilla().finishes)
  // Claude has the rights that the core gives it, and no other operation.
  await expect(claude(4, setGlobal('partition', 0.2))).rejects.toThrow('refused')
  await expect(ask(4, { do: 'undo' })).rejects.toThrow('invalid')
})

test('a request of Claude is cancelled from the history, unless something depends on it', async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const by = { author: 'claude', request: { id: 'r', label: 'Ajouter une finition' } } as const
  const added = { id: 'zinc', name: 'Zinc', pattern: 'metal', colour: '#889999' }
  await server.online.room(id).change(by, JSON.stringify({ id: crypto.randomUUID(), base: 1, operation: run('x', { do: 'add', to: 'finishes', entry: added }) }))
  const claude = (await open(iPad, id)).steps[0]!.id
  const wall = Object.values((await open(iPad, id)).project.elements).find((element) => element.type === 'wall')!.id
  const used = crypto.randomUUID()
  await change(iPad, id, 2, run('Zinc sur le mur', { do: 'set', in: 'elements', id: wall, field: ['finish'], to: 'zinc' }), used)
  await change(iPad, id, 3, run('Cloisons', setGlobal('partition', 0.12)))

  expect(await change(iPad, id, 4, { do: 'cancel', step: claude })).toEqual({ code: 'refused', text: "D'autres changements en dépendent : « Zinc sur le mur ». Annulez-les d'abord.", steps: [used] })
  await change(iPad, id, 4, { do: 'cancel', step: used })
  const news = await change(iPad, id, 5, { do: 'cancel', step: claude })
  // With what said that it waited for the architect.
  expect(news.changes).toEqual([{ in: 'finishes', id: 'zinc' }, { in: 'replaced', id: 'finishes/zinc' }])
  // The later change of the architect stays.
  expect(partition(await open(iPad, id))).toBe(0.12)
  expect((await change(iPad, id, 6, { do: 'cancel', step: claude })).text).toBe('Cette étape a déjà été annulée, ou elle est trop ancienne.')
})

test('a named version can be looked at and brought back, which can be undone', async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  await server.online.room(id).live(new Request('https://x/'), 's', 1)
  const version = crypto.randomUUID()
  await change(iPad, id, 1, { do: 'save', name: 'Avant la réunion' }, version)
  expect(server.screens[0]!.news[0]!.versions).toEqual([{ id: version, name: 'Avant la réunion', at: server.now() }])
  await change(iPad, id, 2, run('Cloisons', setGlobal('partition', 0.2)))
  const kept = await iPad.ask<{ project: Project }>(`GET /api/projects/${id}/versions/${version}`)
  expect((kept.project.globals.partition!.value as { value: number }).value).toBe(0.1)
  await change(iPad, id, 3, { do: 'restore', version })
  expect(await open(iPad, id)).toMatchObject({ project: { globals: { partition: { value: { value: 0.1 } } } }, steps: [{}, { label: 'Version « Avant la réunion »' }] })
  await change(iPad, id, 4, { do: 'undo' })
  expect(partition(await open(iPad, id))).toBe(0.2)
  expect((await iPad.send(`GET /api/projects/${id}/versions/${crypto.randomUUID()}`)).status).toBe(404)
})

test('a screen that slept learns everything at once, and the whole project when it slept too long', { timeout: 60_000 }, async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, emptyProject('a', 'Maison inventée'))
  const first = await open(iPad, id)
  const rename = (name: string) => run('Nom', { do: 'rename', name })
  const early = crypto.randomUUID()
  await change(iPad, id, 1, rename('Maison 1'), early)
  for (let n = 2; n <= 3; n++) await change(iPad, id, n, rename(`Maison ${n}`))
  await change(iPad, id, 4, { do: 'views', views: [{ id: 'v' }] })
  await server.online.room(id).live(new Request('https://x/'), 's', 1)
  const [missed] = server.screens[0]!.news
  expect(missed).toMatchObject({ version: 5, changes: [{ in: 'name', id: '', to: 'Maison 3' }], views: [{ id: 'v' }], steps: [{}, {}, {}] })
  expect(takenIn(first.project, missed!).name).toBe('Maison 3')
  for (let n = 5; n <= 510; n++) await change(iPad, id, n, rename(`Maison ${n}`))
  const late = (await change(iPad, id, 1, rename('Trop tard'))).news!
  expect(late).toMatchObject({ version: 511, changes: [], project: { name: 'Maison 510' } })
  // The answer to the first change was lost, and it is only sent again now.
  expect((await change(iPad, id, 511, rename('Maison 1'), early)).version).toBe(511)
  // The history comes in pages of 100.
  const { steps } = await open(iPad, id)
  expect(steps.length).toBe(100)
  const older = await iPad.ask<{ steps: unknown[]; hasOlder: boolean }>(`GET /api/projects/${id}/steps?before=${steps[0]!.id}`)
  expect([older.steps.length, older.hasOlder]).toEqual([100, true])
})

test('a step that carries a very long name is kept, under the beginning of its words', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const name = 'Façade '.repeat(100).trim()
  const command: Command = { do: 'set', in: 'elements', id: 'ground-south', field: ['name'], to: name }
  expect(await change(iPad, id, 1, run(`Renommer « ${name} »`, command))).toMatchObject({ version: 2 })
  const { project, steps } = await open(iPad, id)
  expect(project.elements['ground-south']!.name).toBe(name)
  expect(steps.at(-1)!.label).toBe(`Renommer « ${name} »`.slice(0, 200).trim())
})

test('strange changes are refused and leave the project as it was', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const before = await open(iPad, id)
  const one = { id: crypto.randomUUID(), base: 1 }
  const operations = [
    null, {}, { do: 'run' }, { do: 'run', label: 'x', commands: null }, { do: 'run', label: 'x', commands: [null] }, { do: 'run', label: ' ', commands: [] },
    { do: 'run', label: 'x', commands: [{ do: 'set', in: 'elements', id: '__proto__', field: ['x'], to: 1 }] }, { do: 'run', label: 'x', commands: [{ do: 'set', in: 'constructor', id: 'a', field: ['x'], to: 1 }] },
    { do: 'undo', more: 1 }, { do: 'cancel', step: '../..' }, { do: 'restore', version: 'x' }, { do: 'views', views: 'x' }, { do: 'views', views: ['x'.repeat(1_100_000)] }, { do: 'erase' }, { do: 'save', name: '' },
  ]
  for (const operation of operations) expect([400, 413, 422], JSON.stringify(operation)?.slice(0, 80)).toContain((await iPad.send(`POST /api/projects/${id}/changes`, { ...one, operation })).status)
  for (const wrong of [{ ...one, base: -1 }, { ...one, base: '1' }, { ...one, id: 'x' }, { ...one, author: 'claude', operation: { do: 'undo' } }]) expect((await iPad.send(`POST /api/projects/${id}/changes`, wrong)).status).toBe(400)
  expect(await open(iPad, id)).toEqual(before)
})

test('rename, archive, delete and take back from the list', async () => {
  const { server, iPad } = await signedIn()
  const id = await put(iPad, emptyProject('a', 'Maison inventée'))
  await server.online.room(id).live(new Request('https://x/'), 's', 1)
  expect(await iPad.ask<ProjectCard>(`PATCH /api/projects/${id}`, { name: ' Maison bleue ', isArchived: true })).toMatchObject({ name: 'Maison bleue', isArchived: true })
  expect(server.screens[0]!.news[0]!.changes).toEqual([{ in: 'name', id: '', to: 'Maison bleue' }])
  expect((await iPad.ask(`PATCH /api/projects/${id}`, { name: '  ' })).text).toBe('Il faut un nom.')

  const card = await iPad.ask<ProjectCard>(`DELETE /api/projects/${id}`)
  expect(card.removed).toEqual({ at: server.now(), ends: server.now() + 30 * DAY })
  expect(server.screens[0]!.isClosed).toBe('gone')
  expect((await iPad.send(`GET /api/projects/${id}`)).status).toBe(404)
  server.wait(29 * DAY)
  server.sweep()
  expect((await iPad.ask<ProjectCard>(`POST /api/projects/${id}/back`)).removed).toBeNull()
  expect((await open(iPad, id)).project.name).toBe('Maison bleue')

  await iPad.send(`DELETE /api/projects/${id}`)
  server.wait(30 * DAY)
  expect((await iPad.send(`POST /api/projects/${id}/back`)).status).toBe(404)
  server.sweep()
  // The files and the project itself.
  expect(server.gone).toEqual([id, id])
  expect((await iPad.ask<{ projects: [] }>('GET /api/projects')).projects).toEqual([])
})

test('a duplicate has the drawings, and lives its own life', async () => {
  const { iPad } = await signedIn()
  const id = await put(iPad, sampleVilla())
  const file = crypto.randomUUID()
  const bytes = new TextEncoder().encode('%PDF-1.7 plan inventé')
  await iPad.ask<Upload>(`POST /api/projects/${id}/files`, { id: file, name: 'plan.pdf', size: bytes.length })
  await iPad.ask<Upload>(`PUT /api/projects/${id}/files/${file}/pieces/0`, bytes)
  const copy = crypto.randomUUID()
  const card = await iPad.ask<ProjectCard>(`POST /api/projects/${id}/duplicate`, { id: copy, name: 'Variante' })
  expect(card).toMatchObject({ id: copy, name: 'Variante', used: bytes.length })
  expect(await iPad.ask(`POST /api/projects/${id}/duplicate`, { id: copy, name: 'Variante' })).toEqual(card)

  await change(iPad, copy, 1, run('Cloisons', setGlobal('partition', 0.2)))
  await iPad.send(`DELETE /api/projects/${id}/files/${file}`)
  expect(partition(await open(iPad, id))).toBe(0.1)
  expect((await iPad.ask<{ files: StoredFile[] }>(`GET /api/projects/${copy}/files`)).files).toMatchObject([{ id: file, name: 'plan.pdf', isComplete: true }])
  expect(await (await iPad.send(`GET /api/projects/${copy}/files/${file}`)).text()).toBe('%PDF-1.7 plan inventé')
  const { project } = await open(iPad, copy)
  expect(analyse(project).rooms.size).toBe(analyse(sampleVilla()).rooms.size)
})
