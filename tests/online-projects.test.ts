import { beforeEach, expect, test, vi } from 'vitest'
import { createClient } from '../src/online/api'
import { createOnline, type Online } from '../src/online/online'
import type { Waiting } from '../src/online/copies'
import { OUTDATED, type Me, type Opened, type Problem, type ProjectCard, type StoredFile } from '../src/online/types'
import { emptyProject } from '../src/project'
import { FakeSignals, memory } from './online-server'

/** What the server answers to each address, and what it was sent. */
let answers: Record<string, (body: any) => unknown>
let asked: string[]
let isReachable: boolean
let signals: FakeSignals
let copies: ReturnType<typeof memory>

const problem = (code: Problem['code'], text = '') => Response.json({ code, text }, { status: 400 })
const card = (id: string, more: Partial<ProjectCard> = {}): ProjectCard => ({ id, name: `Maison ${id}`, created: 1, changed: 1, isArchived: false, removed: null, used: 0, ...more })
const opened = (id: string): Opened => ({ version: 1, project: emptyProject(id, `Maison ${id}`), views: [], versions: [], steps: [], canUndo: false, canRedo: false })
const IN: Me = { isSignedIn: true, device: 'iPad', codesLeft: 10 }
const soon = () => new Promise((resolve) => setTimeout(resolve, 5))

const passkeys = {
  create: async () => ({ id: 'new' }) as never,
  get: async () => ({ id: 'known' }) as never,
}

function start(): Online {
  const client = createClient(async (address, { method, body }) => {
    const what = `${method} ${address}`
    asked.push(what)
    if (!isReachable) throw new TypeError('Load failed')
    const answer = await (answers[what]?.(typeof body === 'string' ? JSON.parse(body) : body) ?? problem('missing'))
    return answer instanceof Response ? answer : Response.json(answer)
  })
  return createOnline({ client, passkeys, copies, signals, socket: () => Object.assign(new EventTarget(), { send() {}, close() {} }) as never })
}

beforeEach(() => {
  asked = []
  isReachable = true
  signals = new FakeSignals()
  copies = memory()
  let me: Me = { isSignedIn: false, isNew: false }
  answers = {
    'GET /api/me': () => me,
    'POST /api/sign-in/options': () => ({}),
    'POST /api/sign-in': () => (me = IN),
    'GET /api/projects': () => ({ projects: [card('a'), card('b')], storage: { used: 0, limit: 100 } }),
    'GET /api/projects/a': () => opened('a'),
    'POST /api/sign-out': () => { me = { isSignedIn: false, isNew: false }; return new Response(null, { status: 204 }) },
  }
})

const names = (online: Online) => online.state.get().cards.map(({ name }) => name)

test('signing in brings the list of the projects', async () => {
  const online = start()
  await online.refresh()
  expect(online.account.state.get().me).toEqual({ isSignedIn: false, isNew: false })
  expect(await online.account.signIn()).toBeNull()
  await soon()
  expect(names(online)).toEqual(['Maison a', 'Maison b'])
})

test('the architect who gives up in front of Face ID is told so, and stays outside', async () => {
  const online = start()
  vi.spyOn(passkeys, 'get').mockRejectedValueOnce(new DOMException('', 'NotAllowedError'))
  expect(await online.account.signIn()).toBe("L'identification n'a pas abouti. Réessayez.")
  expect(online.account.state.get().me).toBeNull()
})

test('without a connection, the app still knows who is signed in, the list, and the projects opened here', async () => {
  const first = start()
  await first.account.signIn()
  await soon()
  const line = await first.open('a')
  await soon()
  line.dispose()

  isReachable = false
  const second = start()
  await second.refresh()
  expect([second.account.state.get().me, names(second), [...second.state.get().offline]]).toEqual([IN, ['Maison a', 'Maison b'], ['a']])
  expect(second.connection.state.get().isLost).toBe(true)
  expect((await second.open('a')).state.get().project.name).toBe('Maison a')
  await expect(second.open('b')).rejects.toThrow()
})

test('the recovery codes are given even if the connection is lost right after', async () => {
  const online = start()
  const codes = ['aaaa-bbbb']
  answers['POST /api/register/options'] = () => ({})
  answers['POST /api/register'] = () => {
    isReachable = false
    return { codes }
  }
  expect(await online.account.register('iPad', 'welcome')).toEqual({ codes })
})

test('what asks for a recent passkey signs in again, then does the same thing once', async () => {
  const online = start()
  let times = 0
  answers['POST /api/codes'] = () => (times++ === 0 ? problem('confirm') : { codes: ['new'] })
  expect(await online.account.confirmed(() => online.client.ask('POST /api/codes'))).toEqual({ codes: ['new'] })
  expect(asked.filter((what) => what.startsWith('POST'))).toEqual(['POST /api/codes', 'POST /api/sign-in/options', 'POST /api/sign-in', 'POST /api/codes'])
})

test('a project of this device goes online and stays visible without a connection', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  const project = emptyProject('c', 'Maison c')
  answers['PUT /api/projects/c'] = (body) => card(body.project.id, { name: body.project.name })
  answers['GET /api/projects/c'] = () => opened('c')
  await online.bring(project, [])
  expect(names(online)).toContain('Maison c')
  expect(online.state.get().offline.has('c')).toBe(true)
})

test('a project deleted for good elsewhere leaves no copy here', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  ;(await online.open('a')).dispose()
  await soon()
  answers['GET /api/projects'] = () => ({ projects: [card('b')], storage: { used: 0, limit: 100 } })
  await online.refresh()
  expect([names(online), [...online.state.get().offline], await copies.project('a')]).toEqual([['Maison b'], [], undefined])
})

test('a change that was on its way leaves as soon as the app is opened, without opening its project', async () => {
  let isSent = false
  answers['POST /api/projects/a/changes'] = ({ id }) => {
    isSent = true
    return { version: 2, by: id, changes: [], steps: [], canUndo: true, canRedo: false }
  }
  answers['GET /api/projects'] = () => ({ projects: [card('a', isSent ? { name: 'Maison A' } : {})], storage: { used: 0, limit: 100 } })
  await copies.keepProject('a', opened('a'))
  await copies.keepWaiting({ id: 'x', project: 'a', order: 1, reason: null, change: { id: 'x', base: 1, operation: { do: 'run', label: 'Nom', commands: [{ do: 'rename', name: 'Maison A' }] } } })
  const online = start()
  await online.account.signIn()
  await vi.waitFor(() => expect([isSent, copies.all.size, online.state.get().left.size]).toEqual([true, 0, 0]))
  await vi.waitFor(() => expect(names(online)).toContain('Maison A'))
})

test('a page that the server finds too old knows it from the first refusal, and no longer sends by itself what a closed project left', async () => {
  answers['POST /api/projects/a/changes'] = () => Response.json({ code: 'outdated', text: OUTDATED }, { status: 422 })
  await copies.keepProject('a', opened('a'))
  await copies.keepWaiting({ id: 'x', project: 'a', order: 1, reason: null, change: { id: 'x', base: 1, operation: { do: 'run', label: 'Nom', commands: [{ do: 'rename', name: 'Maison A' }] } } })
  const online = start()
  expect(online.state.get().isOutdated).toBe(false)
  await online.account.signIn()
  await vi.waitFor(() => expect(online.state.get().isOutdated).toBe(true))
  await soon()
  // The change waits on the device for the newer page: it is not refused, and the list does not ask for it again.
  expect((await copies.waiting('a')).map(({ reason }) => reason)).toEqual([null])
  await online.refresh()
  await soon()
  expect(asked.filter((what) => what === 'POST /api/projects/a/changes')).toHaveLength(1)
})

test('a project added on another device is in the list when the app comes back in front', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  signals.set({ hidden: true })
  answers['GET /api/projects'] = () => ({ projects: [card('a'), card('b'), card('c')], storage: { used: 0, limit: 100 } })
  signals.set({ hidden: false })
  await soon()
  expect(names(online)).toEqual(['Maison a', 'Maison b', 'Maison c'])
})

test('a refused change stays marked on its project until the architect decides', async () => {
  await copies.keepProject('a', opened('a'))
  await copies.keepWaiting({ id: 'x', project: 'a', order: 1, reason: 'Ce mur n’existe plus.', change: { id: 'x', base: 1, operation: { do: 'undo' } } })
  const online = start()
  await online.account.signIn()
  await soon()
  expect([...online.state.get().left]).toEqual(['a'])
  expect(asked).not.toContain('POST /api/projects/a/changes')
  const line = await online.open('a')
  line.drop('x')
  line.dispose()
  await soon()
  expect([...online.state.get().left]).toEqual([])
})

test('a device that was taken out keeps nothing of the projects, and says so once', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  ;(await online.open('a')).dispose()
  await soon()
  answers['GET /api/me'] = () => ({ isSignedIn: false, isNew: false, isRemoved: true })
  answers['GET /api/projects'] = () => problem('signed-out')
  signals.set({})
  await vi.waitFor(() => expect(online.state.get()).toMatchObject({ isTakenOut: true, lost: 0 }))
  expect([await copies.project('a'), names(online), await copies.cards()]).toEqual([undefined, [], []])
  const later = start()
  await later.refresh()
  await soon()
  expect(later.state.get().isTakenOut).toBe(false)
})

const waiting = (id: string, project: string): Waiting => ({ id, project, order: 1, reason: null, change: { id, base: 1, operation: { do: 'run', label: 'Nom', commands: [{ do: 'rename', name: 'Maison A' }] } } })

test('a device that was taken out says how many changes went with it', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  for (const id of ['x', 'y']) await copies.keepWaiting(waiting(id, 'a'))
  answers['GET /api/me'] = () => ({ isSignedIn: false, isNew: false, isRemoved: true })
  answers['GET /api/projects'] = () => problem('signed-out')
  signals.set({})
  await vi.waitFor(() => expect(online.state.get()).toMatchObject({ isTakenOut: true, lost: 2 }))
  expect(copies.all.size).toBe(0)
})

test('a change that waits for a project deleted elsewhere is tried once at most, stays marked, and leaves when the project is taken back', async () => {
  let removed: ProjectCard['removed'] = { at: 1, ends: 2 }
  answers['GET /api/projects'] = () => ({ projects: [card('a', { removed }), card('b')], storage: { used: 0, limit: 100 } })
  answers['POST /api/projects/a/changes'] = ({ id }) => (removed ? problem('missing') : { version: 2, by: id, changes: [], steps: [], canUndo: true, canRedo: false })
  answers['POST /api/projects/a/back'] = () => { removed = null; return card('a') }
  await copies.keepProject('a', opened('a'))
  await copies.keepWaiting(waiting('x', 'a'))
  const online = start()
  await online.account.signIn()
  for (let i = 0; i < 40; i++) await soon()
  const sent = () => asked.filter((what) => what.endsWith('/changes')).length
  expect([sent() <= 1, asked.filter((what) => what === 'GET /api/projects').length <= 2, [...online.state.get().left]]).toEqual([true, true, ['a']])
  const before = sent()
  await online.takeBack('a')
  await vi.waitFor(() => expect([copies.all.size, sent() - before]).toEqual([0, 1]))
})

test('a project that the list shows and that the server does not find is not asked for ever', async () => {
  answers['POST /api/projects/a/changes'] = () => problem('missing')
  await copies.keepProject('a', opened('a'))
  await copies.keepWaiting(waiting('x', 'a'))
  const online = start()
  await online.account.signIn()
  for (let i = 0; i < 40; i++) await soon()
  expect([asked.filter((what) => what.endsWith('/changes')).length, asked.filter((what) => what === 'GET /api/projects').length <= 3]).toEqual([1, true])
})

test('a change without a copy of its project is marked too, and goes with a project that was deleted for good', async () => {
  answers['POST /api/projects/b/changes'] = () => problem('full', "Il n'y a plus de place.")
  answers['GET /api/projects/b'] = () => opened('b')
  await copies.keepWaiting(waiting('x', 'b'))
  const online = start()
  await online.account.signIn()
  await vi.waitFor(() => expect([...copies.all.values()].map(({ reason }) => reason)).toEqual(["Il n'y a plus de place."]))
  expect([...online.state.get().left]).toEqual(['b'])
  answers['GET /api/projects'] = () => ({ projects: [card('a')], storage: { used: 0, limit: 100 } })
  await online.refresh()
  expect([copies.all.size, online.state.get().left.size]).toEqual([0, 0])
})

test('a browser that refuses its storage opens the projects all the same, and does not speak of the connection', async () => {
  const kept = memory()
  const refuse = async () => { throw new DOMException('', 'SecurityError') }
  copies = Object.fromEntries(Object.entries(kept).map(([name, value]) => [name, typeof value === 'function' ? refuse : value])) as never
  const online = start()
  await online.refresh()
  expect(await online.account.signIn()).toBeNull()
  for (let i = 0; i < 20; i++) await soon()
  expect([names(online), online.connection.state.get().isLost]).toEqual([['Maison a', 'Maison b'], false])
  const line = await online.open('a')
  expect(line.state.get().project.name).toBe('Maison a')
  for (let i = 0; i < 20; i++) await soon()
  expect([online.connection.state.get().isLost, asked.filter((what) => what === 'GET /api/projects').length <= 2]).toEqual([false, true])
})

test('a project opened from its copy says at once that the session has ended', async () => {
  const first = start()
  await first.account.signIn()
  await soon()
  ;(await first.open('a')).dispose()
  await soon()
  answers['GET /api/me'] = async () => {
    await soon()
    return { isSignedIn: false, isNew: false }
  }
  const online = start()
  const refreshing = online.refresh()
  const line = await online.open('a')
  expect(line.state.get().end).toBe(null)
  await refreshing
  expect(line.state.get().end).toBe('signed-out')
  // Opened after the answer, it says so too.
  expect((await online.open('a')).state.get().end).toBe('signed-out')
  await online.account.signIn()
  await soon()
  expect(line.state.get().end).toBe(null)
})

test('a server that fails at everything is like no connection', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  answers['GET /api/me'] = () => new Response('<html>Service Unavailable</html>', { status: 503 })
  await online.connection.check()
  expect(online.connection.state.get().isLost).toBe(true)
  // A refusal is an answer.
  answers['GET /api/me'] = () => problem('too-many')
  await online.connection.check()
  expect(online.connection.state.get().isLost).toBe(false)
})

test('a session that only ended keeps the copies for the next sign-in', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  ;(await online.open('a')).dispose()
  await soon()
  answers['GET /api/me'] = () => ({ isSignedIn: false, isNew: false })
  answers['GET /api/projects'] = () => problem('signed-out')
  signals.set({})
  await vi.waitFor(() => expect(online.account.state.get().me?.isSignedIn).toBe(false))
  await soon()
  expect((await copies.project('a'))?.project.name).toBe('Maison a')
})

test('a copy asked for again after the connection was lost is the same copy', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  const sent: string[] = []
  answers['POST /api/projects/a/duplicate'] = ({ id, name }) => {
    sent.push(id)
    if (sent.length === 1) isReachable = false
    return isReachable ? card(id, { name }) : Promise.reject(new TypeError('Load failed'))
  }
  await expect(online.duplicate('a', 'Maison a (copie)')).rejects.toThrow()
  expect(online.connection.state.get().isLost).toBe(true)
  isReachable = true
  await online.duplicate('a', 'Maison a (copie)')
  // The next one is another copy.
  await online.duplicate('a', 'Maison a (copie 2)')
  expect(sent[1]).toBe(sent[0])
  expect(sent[2]).not.toBe(sent[0])
})

test('a project sent again after the connection was lost does not arrive twice', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  const project = emptyProject('c', 'Maison c')
  let isFirst = true
  answers['PUT /api/projects/c'] = () => {
    if (!isFirst) return card('c')
    isFirst = false
    throw new TypeError('Load failed')
  }
  await expect(online.bring(project, [])).rejects.toThrow()
  // It had arrived: the list shows it as soon as the connection is back.
  answers['GET /api/projects'] = () => ({ projects: [card('a'), card('b'), card('c')], storage: { used: 0, limit: 100 } })
  await vi.waitFor(() => expect(names(online)).toContain('Maison c'), 3000)
  await online.bring(project, [])
  expect(names(online)).toEqual(['Maison a', 'Maison b', 'Maison c'])
})

test('signing out again after the answer was lost leaves nothing on the device', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  ;(await online.open('a')).dispose()
  answers['POST /api/sign-out'] = () => problem('signed-out')
  await online.signOut()
  expect([names(online), await copies.project('a'), online.account.state.get().me?.isSignedIn]).toEqual([[], undefined, false])
})

test('a registration whose answer was lost says how to go on', async () => {
  const online = start()
  answers['POST /api/register/options'] = () => ({})
  answers['POST /api/register'] = () => { throw new TypeError('Load failed') }
  expect(await online.account.register('iPad', 'welcome')).toEqual({ reason: 'Pas de connexion. Quand elle sera revenue, essayez de vous connecter avec cet appareil : il est peut-être déjà ajouté. Sinon, recommencez.', isPerhapsDone: true })
})

test('a registration that the browser sent twice says that it is perhaps done, and the page learns that there is an account', async () => {
  const online = start()
  let isNew = true
  answers['GET /api/me'] = () => ({ isSignedIn: false, isNew })
  answers['POST /api/register/options'] = () => (isNew ? {} : problem('refused', "Cette invitation n'est pas bonne."))
  answers['POST /api/register'] = () => {
    isNew = false
    return problem('refused', "Cette invitation n'est pas bonne.")
  }
  await online.refresh()
  const reason = "Cette invitation n'est pas bonne. Cet appareil est peut-être déjà ajouté : essayez de vous connecter avec lui."
  expect(await online.account.register('iPad', 'welcome')).toEqual({ reason, isPerhapsDone: true })
  expect(online.account.state.get().me).toEqual({ isSignedIn: false, isNew: false })
  // Pressed again, the invitation is refused before anything is sent: what was perhaps done still is.
  expect(await online.account.register('iPad', 'welcome')).toEqual({ reason, isPerhapsDone: true })
})

test('an invitation that is refused at the first try says only that', async () => {
  const online = start()
  answers['POST /api/register/options'] = () => problem('refused', "Cette invitation n'est pas bonne.")
  expect(await online.account.register('iPad', 'welcome')).toEqual({ reason: "Cette invitation n'est pas bonne.", isPerhapsDone: false })
})

test('a list that was asked before a project went online does not hide it', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  let lists = 0
  answers['GET /api/projects'] = async () => {
    const isFirst = ++lists === 1
    await soon()
    return { projects: isFirst ? [card('a')] : [card('a'), card('c')], storage: { used: 0, limit: 100 } }
  }
  answers['PUT /api/projects/c'] = () => card('c')
  const listing = online.refresh()
  await new Promise((resolve) => setTimeout(resolve, 2))
  await online.bring(emptyProject('c', 'Maison c'), [])
  await listing
  expect(names(online)).toEqual(['Maison a', 'Maison c'])
})

test('signing out leaves nothing of the account on the device', async () => {
  const online = start()
  await online.account.signIn()
  await soon()
  ;(await online.open('a')).dispose()
  await soon()
  await online.signOut()
  await soon()
  expect([names(online), await copies.ids(), await copies.cards(), await copies.me()]).toEqual([[], [], [], null])
  expect(online.account.state.get().me?.isSignedIn).toBe(false)
})

test('a file goes in pieces, and after a lost connection only the missing ones are sent', async () => {
  vi.useFakeTimers()
  const online = start()
  const bytes = new Uint8Array(25).map((_, i) => i)
  const arrived = new Map<number, number[]>()
  const pieces: number[] = []
  // 25 bytes in pieces of 10: three pieces, the last one of 5 bytes.
  const upload = (id: string) => ({
    file: { id, name: 'plan.pdf', size: 25, type: 'application/pdf', at: 1, isComplete: arrived.size === 3 } satisfies StoredFile,
    pieceSize: 10, missing: [0, 1, 2].filter((n) => !arrived.has(n)),
  })
  let id = ''
  answers['POST /api/projects/a/files'] = (body) => {
    id = body.id
    for (const n of [0, 1, 2]) answers[`PUT /api/projects/a/files/${id}/pieces/${n}`] = async (piece: Blob) => {
      pieces.push(n)
      arrived.set(n, [...new Uint8Array(await piece.arrayBuffer())])
      // The second one arrives, but its answer does not.
      if (n === 1 && pieces.length === 2) {
        isReachable = false
        throw new TypeError('Load failed')
      }
      return Response.json(upload(id))
    }
    return upload(id)
  }
  const shares: number[] = []
  const sending = online.files.send('a', new File([bytes], 'plan.pdf', { type: 'application/pdf' }), { progress: (share) => shares.push(Math.round(share * 100)) })
  await vi.advanceTimersByTimeAsync(3000)
  isReachable = true
  await vi.advanceTimersByTimeAsync(10_000)
  vi.useRealTimers()
  expect((await sending).isComplete).toBe(true)
  expect([pieces, [...arrived.values()].flat(), shares]).toEqual([[0, 1, 2], [...bytes], [0, 33, 67, 100]])
  isReachable = false
  expect((await online.files.read('a', { id })).size).toBe(25)
})

test('the last step is taken back from the list, without opening the project', async () => {
  const online = start()
  await online.account.signIn()
  const line = await online.open('a')
  line.dispose()
  await soon()
  expect((await online.picture('a'))!.name).toBe('Maison a')

  const sent: unknown[] = []
  answers['POST /api/projects/a/changes'] = (body: unknown) => {
    sent.push(body)
    answers['GET /api/projects/a'] = () => ({ ...opened('a'), version: 3, project: emptyProject('a', 'Maison du Verger') })
    return { version: 3, changes: [], steps: [], canUndo: false, canRedo: true }
  }
  await online.undo('a', 2)
  expect(sent).toEqual([{ id: expect.any(String), base: 2, operation: { do: 'undo' } }])
  // What is kept here for the train is the project without that step.
  expect((await online.picture('a'))!.name).toBe('Maison du Verger')

  answers['POST /api/projects/a/changes'] = () => problem('behind', 'Ce projet a changé entre-temps sur un autre écran.')
  await expect(online.undo('a', 2)).rejects.toThrow('Ce projet a changé entre-temps sur un autre écran.')
})
