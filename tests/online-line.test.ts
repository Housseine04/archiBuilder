import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Refused } from '../src/online/api'
import { createConnection } from '../src/online/connection'
import { createLine, OFFLINE, type Line } from '../src/online/line'
import { OUTDATED } from '../src/online/types'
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

const trouble = () => new Refused({ code: 'failed', text: 'Le serveur a échoué.' })

test('a server that stumbles on one change is asked five times, then the change is given back', async () => {
  const line = await device().open()
  await soon()
  server.refuses = [trouble(), trouble(), trouble(), trouble()]
  run(line, 'Déplacement', move(1))
  // 2 + 4 + 8 + 16 = 30 s between the five attempts.
  await later(31)
  expect([startOf(server.project), line.state.get().refused]).toEqual([1, []])
  server.refuses = [trouble(), trouble(), trouble(), trouble(), trouble()]
  run(line, 'Déplacement', move(1))
  await later(31)
  expect([startOf(server.project), line.state.get().refused.map(({ reason }) => reason)]).toEqual([1, ['Le serveur a échoué.']])
})

test('after a change was given back, the next one is asked for as many times', async () => {
  const line = await device().open()
  await soon()
  server.refuses = [...Array.from({ length: 5 }, trouble), trouble(), trouble()]
  run(line, 'Déplacement', move(1))
  run(line, 'Épaisseur', [set('thickness', ['value'], given(0.3), 'globals')])
  // 30 s for the first one, then 2 + 4 = 6 s for the second one.
  await later(37)
  expect([startOf(server.project), thicknessOf(server.project), line.state.get().refused.map(({ change: { operation } }) => operation.do === 'run' && operation.label)]).toEqual([0, 0.3, ['Déplacement']])
})

test('while the whole server fails, what was drawn stays on the plan, and it leaves once the server is well again', async () => {
  const { open, copies, connection } = device()
  const line = await open()
  await soon()
  server.isFailing = true
  for (const metres of [1, 2]) run(line, `${metres} m`, move(metres))
  await later(60)
  // 1 + 2 = 3 m.
  expect([startOf(line.state.get().project), line.state.get().waiting, line.state.get().refused, connection.state.get().isLost, copies.all.size]).toEqual([3, 2, [], true, 2])
  server.isFailing = false
  await later(31)
  expect([startOf(server.project), server.labels, line.state.get().waiting]).toEqual([3, ['1 m', '2 m'], 0])
})

test('a change that this device cannot write down is counted, and no longer once it has left', async () => {
  const { open, copies } = device()
  const line = await open()
  await soon()
  copies.isFull = true
  server.cut()
  run(line, 'Déplacement', move(1))
  await soon()
  expect([line.state.get().waiting, line.state.get().unkept]).toEqual([1, 1])
  server.isReachable = true
  await later(5)
  expect([startOf(server.project), line.state.get().unkept]).toEqual([1, 0])
})

test('on a slow connection an undo shows at once, and pressed again before the answer it takes back the step before', async () => {
  const line = await device().open()
  for (const metres of [1, 2, 4]) run(line, `${metres} m`, move(metres))
  await soon()
  // 1 + 2 + 4 = 7 m. Nothing has travelled yet when this is read.
  line.change({ do: 'undo' })
  expect([startOf(line.state.get().project), line.state.get().canUndo]).toEqual([3, true])
  line.change({ do: 'undo' })
  expect(startOf(line.state.get().project)).toBe(1)
  await soon()
  expect([startOf(server.project), startOf(line.state.get().project), server.labels, line.state.get().canRedo]).toEqual([1, 1, ['1 m'], true])
})

test('when only the server knows what an undo gives, it cannot be pressed twice before the answer', async () => {
  const { open } = device()
  const first = await open()
  for (const metres of [1, 2]) run(first, `${metres} m`, move(metres))
  await soon()
  first.dispose()
  // Opened again, the app no longer knows what the project was before these steps.
  const line = await open()
  await soon()
  for (let i = 0; i < 2; i++) line.change({ do: 'undo' })
  expect([startOf(line.state.get().project), line.state.get().canUndo, line.state.get().canRedo]).toEqual([3, false, false])
  await soon()
  expect([startOf(line.state.get().project), server.labels, line.state.get().canUndo]).toEqual([1, ['1 m'], true])
})

test('where no line stays open, the changes of the other devices appear all the same', async () => {
  server.isBlocking = true
  const line = await device().open()
  await later(10)
  const other = await device().open()
  run(other, 'Déplacement', move(1))
  await soon()
  expect(startOf(server.project)).toBe(1)
  // The attempts get rarer, up to one every 30 s.
  await later(31)
  expect(startOf(line.state.get().project)).toBe(1)
  other.change({ do: 'undo' })
  await later(31)
  expect(startOf(line.state.get().project)).toBe(0)
})

test('a change to a wall that was deleted elsewhere says so in words, and is offered again only when the wall is back', async () => {
  const [one, two] = [await device().open(), await device().open()]
  await soon()
  run(two, 'Suppression', [{ do: 'remove', from: 'elements', id: 'W' }])
  run(one, 'Déplacement', move(1))
  await soon()
  const [refused] = one.state.get().refused
  expect([refused?.reason, one.canAgain(refused!.id)]).toEqual(['Ce mur a été supprimé entre-temps.', false])
  two.change({ do: 'undo' })
  await soon()
  expect(one.canAgain(refused!.id)).toBe(true)
})

test('a step that others need is offered to be cancelled again only once the project has changed', async () => {
  const line = await device().open()
  run(line, 'Déplacement', move(1))
  await soon()
  const needed = new Refused({ code: 'refused', text: "D'autres changements en dépendent : « Zinc ». Annulez-les d'abord." })
  server.refuses = [needed]
  line.change({ do: 'cancel', step: 'first' })
  await soon()
  const [refused] = line.state.get().refused
  expect([refused?.reason, line.canAgain(refused!.id)]).toEqual([needed.problem.text, false])
  run(line, 'Déplacement', move(1))
  await soon()
  expect(line.canAgain(refused!.id)).toBe(true)
})

test('a session that the server no longer knows is said before anything is changed, and nothing is asked any more', async () => {
  const { open, ends } = device()
  const line = await open()
  await soon()
  line.expire()
  expect([line.state.get().end, ends, line.state.get().canUndo, server.sockets.size]).toEqual(['signed-out', ['signed-out'], false, 0])
  line.resume()
  await soon()
  expect([line.state.get().end, server.sockets.size]).toEqual([null, 1])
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

const tooOld = () => new Refused({ code: 'outdated', text: OUTDATED })

test('a page that a newer server refuses says so, asks nothing more, and its change waits for the newer page, which sends it', async () => {
  const { open, ends, copies } = device()
  const old = await open()
  await soon()
  server.refuses = [tooOld()]
  run(old, 'Déplacement', move(1))
  await soon()
  expect([old.state.get().end, ends, old.state.get().waiting, old.state.get().refused, server.sockets.size]).toEqual(['outdated', ['outdated'], 1, [], 0])
  expect(run(old, 'Autre', move(1))).toMatch(/nouvelle version/)
  await later(60)
  expect([server.received.length, copies.all.size, startOf(server.project)]).toEqual([1, 1, 0])
  old.dispose()

  const newer = await open()
  expect([newer.state.get().end, newer.state.get().waiting, startOf(server.project), copies.all.size]).toEqual([null, 0, 1, 0])
})

test('a project opened from its copy on a page that the server finds too old says so before anything is changed', async () => {
  const { copies, signals, connection } = device()
  const ends: string[] = []
  server.isBlocking = true
  const kept = server.read()
  await soon()
  const line = createLine('P', await kept, [], {
    send: server.send, read: () => Promise.reject(tooOld()), open: server.open, copies, connection, signals, onEnd: (why) => ends.push(why),
  })
  await later(5)
  expect([line.state.get().end, ends]).toEqual(['outdated', ['outdated']])
  expect(run(line, 'Déplacement', move(1))).toMatch(/nouvelle version/)
  expect(server.received).toEqual([])
})

test('a change that a page of before kept as refused for its own age is sent by the newer page, which says so; one refused for another reason stays', async () => {
  const { open, copies } = device()
  const waiting = (id: string, order: number, reason: string, metres: number) =>
    copies.keepWaiting({ id, project: 'P', order, reason, change: { id, base: 0, operation: { do: 'run', label: `${metres} m`, commands: move(metres) } } })
  await waiting('one', 1, OUTDATED, 1)
  await waiting('two', 2, "Il n'y a plus de place.", 10)
  await waiting('three', 3, OUTDATED, 2)
  const line = await open()
  expect([server.labels, startOf(server.project)]).toEqual([['1 m', '2 m'], 3])
  expect(line.state.get().refused.map(({ id }) => id)).toEqual(['two'])
  expect(line.state.get().notice).toBe('2 changements refusés avant la mise à jour de la page sont envoyés maintenant.')
  expect([...copies.all.keys()]).toEqual(['two'])
})
