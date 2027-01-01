import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Refused } from '../src/online/api'
import { createConnection } from '../src/online/connection'
import { createLine, OFFLINE, type Line } from '../src/online/line'
import type { Wall } from '../src/project'
import { add, after, given, set } from './core-sample'
import { FakeServer, FakeSignals, memory } from './online-server'
import { emptyProject, type Command, type Project } from '../src/project'

/** One invented wall, from (0, 0) to (4, 0), in a composition whose thickness is shared. */
const START = after(emptyProject('P', 'Maison inventée'), [
  add('globals', { id: 'thickness', name: 'Épaisseur', unit: 'm', value: given(0.2) }),
  add('levels', { id: 'L0', name: 'RDC', elevation: given(0) }),
  add('levels', { id: 'L1', name: 'Toiture', elevation: given(3) }),
  add('storeys', { id: 'S0', name: 'RDC', order: 0, level: 'L0' }),
  add('assemblies', { id: 'A', name: 'Mur', layers: [{ name: 'Bloc', role: 'structure', thickness: { global: 'thickness' } }] }),
  add('elements', { id: 'W', type: 'wall', storey: 'S0', path: { points: [[0, 0], [4, 0]] }, assembly: 'A', line: 'centre', base: { level: 'L0' }, top: { level: 'L1' }, external: true }),
])

const startOf = (project: Project) => (project.elements['W'] as Wall | undefined)?.path.points[0]?.[0]
const thicknessOf = ({ globals }: Project) => (globals['thickness']!.value as { value: number }).value

/** A move is added to what is there: done twice, it shows. */
const move = (metres: number): Command[] => [{ do: 'move', ids: ['W'], by: [metres, 0] }]
const run = (line: Line, label: string, commands: Command[]) => line.change({ do: 'run', label, commands })

let server: FakeServer
beforeEach(() => {
  vi.useFakeTimers()
  server = new FakeServer(START)
})
afterEach(() => { vi.useRealTimers() })

const soon = () => vi.advanceTimersByTimeAsync(200)
const later = (seconds: number) => vi.advanceTimersByTimeAsync(seconds * 1000)

/** One device, with a storage that outlives the app. */
function device() {
  const copies = memory()
  const signals = new FakeSignals()
  const ends: string[] = []
  const connection = createConnection(server.read, signals)
  const ready = async () => createLine('P', await copies.project('P') ?? await server.read(), await copies.waiting('P'), {
    send: server.send, read: server.read, open: server.open, copies, connection, signals, onEnd: (why) => ends.push(why),
  })
  const open = async () => {
    const opening = ready()
    await soon()
    return opening
  }
  return { copies, signals, connection, ends, open }
}

test('a change appears at once, and reaches the server once', async () => {
  const line = await device().open()
  expect(run(line, 'Déplacement', move(1))).toBeNull()
  expect([startOf(line.state.get().project), line.state.get().waiting]).toEqual([1, 1])
  await soon()
  expect([startOf(server.project), server.received.length]).toEqual([1, 1])
  expect([startOf(line.state.get().project), line.state.get().waiting, line.state.get().canUndo]).toEqual([1, 0, true])
})

test('once the server has accepted it, nothing is calculated again', async () => {
  const line = await device().open()
  run(line, 'Déplacement', move(1))
  const { project } = line.state.get()
  await soon()
  expect(line.state.get().project).toBe(project)
})

test('changes made faster than the server answers arrive in their order', async () => {
  const line = await device().open()
  // 0 + 1 + 2 + 3 = 6 m.
  for (const metres of [1, 2, 3]) run(line, `${metres} m`, move(metres))
  expect(startOf(line.state.get().project)).toBe(6)
  await soon()
  expect([server.labels, startOf(server.project)]).toEqual([['1 m', '2 m', '3 m'], 6])
})

test('a change that the core refuses is not sent', async () => {
  const line = await device().open()
  expect(run(line, 'Rien', [{ do: 'remove', from: 'elements', id: 'nothing' }])).toMatch(/\w/)
  await soon()
  expect(server.received).toEqual([])
})

test('without a connection a project can be looked at, not changed, and what was on its way leaves later', async () => {
  const { open, copies } = device()
  const line = await open()
  await soon()
  server.cut()
  run(line, 'Déplacement', move(1))
  await soon()
  expect(run(line, 'Autre', move(1))).toBe(OFFLINE)
  expect([startOf(line.state.get().project), line.state.get().waiting, copies.all.size]).toEqual([1, 1, 1])

  server.isReachable = true
  await later(5)
  expect([startOf(server.project), line.state.get().waiting, copies.all.size]).toEqual([1, 0, 0])
  expect(run(line, 'Autre', move(1))).toBeNull()
})

test('a change whose answer was lost is not done twice', async () => {
  const line = await device().open()
  await soon()
  server.cuts = ['back']
  run(line, 'Déplacement', move(1))
  await later(5)
  expect([startOf(server.project), startOf(line.state.get().project), server.labels]).toEqual([1, 1, ['Déplacement']])
})

test('wherever the connection is lost during three moves and an undo, each is done once', { timeout: 30_000 }, async () => {
  const moments = [undefined, 'there', 'back'] as const
  for (const [a, b, c, d] of moments.flatMap((a) => moments.flatMap((b) => moments.flatMap((c) => moments.map((d) => [a, b, c, d]))))) {
    server = new FakeServer(START)
    const line = await device().open()
    await soon()
    for (const [i, cut] of [a, b, c, d].entries()) {
      server.cuts = cut ? [cut] : []
      expect(i < 3 ? run(line, `${i + 1} m`, move(i + 1)) : line.change({ do: 'undo' })).toBeNull()
      await later(5)
    }
    // 1 + 2 + 3 = 6 m, and the undo takes the last 3 back.
    const where = [a, b, c, d].join()
    expect([where, startOf(server.project), startOf(line.state.get().project), server.labels]).toEqual([where, 3, 3, ['1 m', '2 m']])
    line.dispose()
  }
})

test('the app is closed while a change is on its way: it leaves at the next opening, once', async () => {
  for (const cut of ['there', 'back'] as const) {
    server = new FakeServer(START)
    const { open } = device()
    const first = await open()
    await soon()
    server.cuts = [cut]
    run(first, 'Déplacement', move(1))
    await vi.advanceTimersByTimeAsync(0)
    first.dispose()
    const second = await open()
    expect(startOf(second.state.get().project)).toBe(1)
    await later(5)
    expect([cut, startOf(server.project), startOf(second.state.get().project)]).toEqual([cut, 1, 1])
  }
})

test('a project opened once can be shown without any connection', async () => {
  const { open } = device()
  const first = await open()
  run(first, 'Déplacement', move(1))
  await soon()
  first.dispose()
  server.cut()
  const second = await open()
  expect(startOf(second.state.get().project)).toBe(1)
  await soon()
  expect(run(second, 'Autre', move(1))).toBe(OFFLINE)
})

test('two devices see the changes of each other, and both are kept', async () => {
  const [one, two] = [await device().open(), await device().open()]
  await soon()
  // At the same moment: the second one arrives on a state that it did not know.
  run(one, 'Déplacement', move(1))
  run(two, 'Épaisseur', [set('thickness', ['value'], given(0.3), 'globals')])
  await soon()
  for (const line of [one, two]) {
    const { project, steps, waiting } = line.state.get()
    expect([startOf(project), thicknessOf(project), steps.map(({ label }) => label), waiting]).toEqual([1, 0.3, ['Déplacement', 'Épaisseur'], 0])
  }
})

test('a change made elsewhere while this device slept appears when it wakes up', async () => {
  const sleeping = device()
  const [one, two] = [await sleeping.open(), await device().open()]
  await soon()
  sleeping.signals.set({ hidden: true })
  // The system cut its line, and it was told nothing.
  const [line] = server.sockets
  server.sockets.delete(line!)
  run(two, 'Déplacement', move(1))
  await soon()
  expect(startOf(one.state.get().project)).toBe(0)
  sleeping.signals.set({ hidden: false })
  await later(10)
  expect(startOf(one.state.get().project)).toBe(1)
})

test('a line that died without a word is noticed while one works', async () => {
  const [one, two] = [await device().open(), await device().open()]
  const [line] = server.sockets
  server.sockets.delete(line!)
  run(two, 'Déplacement', move(1))
  await later(35)
  expect([startOf(one.state.get().project), one.change({ do: 'undo' })]).toEqual([1, null])
})

test('a change that another device made impossible is shown with its reason, and can be made again or dropped', async () => {
  const mine = device()
  const [one, two] = [await mine.open(), await device().open()]
  await soon()
  run(two, 'Suppression', [{ do: 'remove', from: 'elements', id: 'W' }])
  run(one, 'Déplacement', move(1))
  await soon()
  const [refused] = one.state.get().refused
  expect([refused?.change.operation, startOf(one.state.get().project)]).toEqual([{ do: 'run', label: 'Déplacement', commands: move(1) }, undefined])
  expect(refused?.reason).toMatch(/\w/)
  expect(mine.copies.all.size).toBe(1)

  // The wall is still gone: the same reason, and nothing is lost.
  expect(one.again(refused!.id)).toMatch(/\w/)
  expect(one.state.get().refused).toHaveLength(1)
  two.change({ do: 'undo' })
  await soon()
  expect(one.again(refused!.id)).toBeNull()
  await soon()
  expect([one.state.get().refused, startOf(server.project), mine.copies.all.size]).toEqual([[], 1, 0])
})

test('a refused change is still there after the app was closed, and goes away when it is dropped', async () => {
  const { open, copies } = device()
  const first = await open()
  await soon()
  server.refuses = [new Refused({ code: 'full', text: "Il n'y a plus de place." })]
  run(first, 'Déplacement', move(1))
  await soon()
  first.dispose()
  const second = await open()
  expect(second.state.get().refused.map(({ reason }) => reason)).toEqual(["Il n'y a plus de place."])
  expect(startOf(second.state.get().project)).toBe(0)
  second.drop(second.state.get().refused[0]!.id)
  expect([second.state.get().refused, copies.all.size]).toEqual([[], 0])
})

test('an undo never takes back what another device has just done', async () => {
  const [one, two] = [await device().open(), await device().open()]
  run(one, 'Déplacement', move(1))
  await soon()
  run(two, 'Épaisseur', [set('thickness', ['value'], given(0.3), 'globals')])
  one.change({ do: 'undo' })
  await soon()
  expect([startOf(server.project), thicknessOf(server.project)]).toEqual([1, 0.3])
  expect(one.state.get().notice).toMatch(/à nouveau/)
})

test('undo and redo go through the server', async () => {
  const line = await device().open()
  run(line, 'Déplacement', move(1))
  line.change({ do: 'undo' })
  await soon()
  expect([startOf(line.state.get().project), line.state.get().canUndo, line.state.get().canRedo]).toEqual([0, false, true])
  line.change({ do: 'redo' })
  await soon()
  expect([startOf(server.project), line.state.get().canRedo]).toEqual([1, false])
})

test('a server in trouble is asked three times, then the change is given back', async () => {
  const line = await device().open()
  await soon()
  const trouble = () => new Refused({ code: 'failed', text: 'Le serveur a échoué.' })
  server.refuses = [trouble(), trouble()]
  run(line, 'Déplacement', move(1))
  await later(10)
  expect([startOf(server.project), line.state.get().refused]).toEqual([1, []])
  server.refuses = [trouble(), trouble(), trouble()]
  run(line, 'Déplacement', move(1))
  await later(10)
  expect([startOf(server.project), line.state.get().refused.map(({ reason }) => reason)]).toEqual([1, ['Le serveur a échoué.']])
})

test('after a new sign-in, what was waiting leaves', async () => {
  const { open, ends } = device()
  const line = await open()
  await soon()
  server.refuses = [new Refused({ code: 'signed-out', text: 'Connectez-vous.' })]
  run(line, 'Déplacement', move(1))
  await soon()
  expect([ends, line.state.get().waiting, startOf(server.project)]).toEqual([['signed-out'], 1, 0])
  expect(run(line, 'Autre', move(1))).toMatch(/Connectez-vous/)
  line.resume()
  await soon()
  expect([line.state.get().waiting, startOf(server.project)]).toEqual([0, 1])
})
