import { createStore, type Store } from '../app/store'
import { apply } from '../core/apply'
import { PARTS } from '../core/links'
import type { Version } from '../core/session'
import type { Id, Project } from '../core/types'
import { ATTEMPTS, pauseAfter, Refused } from './api'
import type { Connection, Signals } from './connection'
import type { Copies, Waiting } from './copies'
import { createLive, type Socket } from './live'
import { withNews } from './news'
import { OUTDATED, type Change, type News, type Opened, type Operation, type Step, type Views } from './types'
import { noteVanished, reasonAfter, type Vanished } from './vanished'

export interface LineState {
  /** As the architect sees it: what the server accepted, with what is on its way. */
  project: Project
  views: Views
  versions: readonly Version[]
  steps: readonly Step[]
  canUndo: boolean
  canRedo: boolean
  /** How many changes the server has not answered yet. */
  waiting: number
  /** How many of these this device could not write down: closing the page would lose them. */
  unkept: number
  /** What it refused, until the architect decides. */
  refused: readonly Waiting[]
  /** Something to know, in French. */
  notice: string | null
  /** Why nothing can be changed any more. `outdated`: until the newer version of the app is loaded, which then sends what waits. */
  end: End | null
}

export type End = 'gone' | 'signed-out' | 'outdated'

/** One project that is online, open on this device. */
export interface Line {
  id: Id
  state: Store<LineState>
  /** Shown at once, then sent. Gives the reason in French when it is refused, or null. */
  change(operation: Operation): string | null
  /** Makes a refused change again on the project as it is now. */
  again(id: Id): string | null
  /** Whether `again` can work on the project as it is now. */
  canAgain(id: Id): boolean
  drop(id: Id): void
  understood(): void
  /** The server no longer knows this session: nothing can be changed until `resume`. */
  expire(): void
  /** After a new sign-in. */
  resume(): void
  /** Done once every change is at least kept on this device. */
  settle(): Promise<void>
  dispose(): void
}

/** What a line needs of the outside. */
export interface LineOutside {
  send(change: Change): Promise<News>
  read(): Promise<Opened>
  open(since: number): Socket
  copies: Pick<Copies, 'keepProject' | 'keepWaiting' | 'forgetWaiting'>
  connection: Connection
  signals: Signals
  onEnd(why: End): void
}

export const OFFLINE = 'Pas de connexion : le projet peut être regardé, pas changé.'
const ENDED: Record<End, string> = {
  gone: "Ce projet n'est plus en ligne.",
  'signed-out': 'Connectez-vous pour changer ce projet.',
  outdated: "Ce projet demande la nouvelle version d'archiBuilder : il ne peut pas être changé avant.",
}
const OVERTAKEN = 'Le projet a changé entre-temps. Annulez ou rétablissez à nouveau si besoin.'
const released = (count: number) => (count === 1 ? 'Un changement refusé avant la mise à jour de la page est envoyé maintenant.' : `${count} changements refusés avant la mise à jour de la page sont envoyés maintenant.`)
/** Steps of this screen that can be taken back at once, before the server has answered. */
const LONGEST_PAST = 100

/** They speak of the last step that one saw. After a change made elsewhere, they would touch another one. */
const isBlind = ({ change: { operation } }: Waiting) => ['undo', 'redo'].includes(operation.do)

export function createLine(id: Id, opened: Opened, kept: readonly Waiting[], { send, read, copies, connection, signals, ...outside }: LineOutside): Line {
  // The server refused these without looking at them, because the page that made them was of before: they wait again.
  const held = new Set(kept.filter(({ reason }) => reason === OUTDATED).map(({ id }) => id))
  const left = kept.map((one) => (held.has(one.id) ? { ...one, reason: null } : one))
  let confirmed = opened
  let queue = left.filter((one) => one.reason === null && (!isBlind(one) || one.change.base === opened.version))
  let order = Math.max(0, ...left.map((one) => one.order))
  let isSending = false
  let isOver = false
  let end: End | null = null
  const sent = new Set(left.map((one) => one.id))
  /** Changes that this device has not finished writing down. */
  const writing = new Map<Id, Promise<void>>()
  const unkept = new Set<Id>()
  let keeping: Promise<void> | null = null
  /** What was on the screen around each step that was made here. */
  const past = new Map<Id, { before: Project; after: Project }>()
  const vanished: Vanished = new Map()

  const state = createStore<LineState>({
    ...lookAt(opened, opened.project), refused: left.filter(({ reason }) => reason !== null), notice: null, end,
  })

  /** Keeps the same project when its content is the same, so that nothing is calculated again. */
  function lookAt({ project, views, versions, steps, canUndo, canRedo }: Opened, shown: Project): Omit<LineState, 'refused' | 'notice' | 'end'> {
    const standing = steps.filter(({ undone }) => !undone).map(({ id }) => id)
    /** Only the server knows what these will give, and which step is then the last one. */
    let isOpaque = false
    for (const { id, change: { operation } } of queue) {
      if (operation.do === 'views') views = operation.views
      else if (operation.do === 'run') {
        const result = apply(project, operation.commands, 'architect')
        if (!result.ok) continue
        project = result.project
        standing.push(id)
      } else if (operation.do !== 'save') {
        const last = operation.do === 'undo' && !isOpaque ? past.get(standing.pop() ?? '') : undefined
        if (last && isSame(last.after, project)) project = last.before
        else isOpaque = true
      }
    }
    const isStill = end !== null || connection.state.get().isLost
    return {
      project: isSame(project, shown) ? shown : project, views, versions, steps,
      waiting: queue.length, unkept: queue.filter(({ id }) => unkept.has(id)).length,
      canUndo: !isStill && !isOpaque && (queue.length === 0 ? canUndo : standing.length > 0),
      canRedo: !isStill && canRedo && queue.length === 0,
    }
  }

  const show = (change: Partial<LineState> = {}) => state.set({ ...lookAt(confirmed, state.get().project), ...change })

  function write(one: Waiting) {
    const job = copies.keepWaiting(one)
    writing.set(one.id, job)
    void job.then(() => {
      if (writing.get(one.id) === job) writing.delete(one.id)
      unkept.delete(one.id)
    }, () => {
      if (!writing.has(one.id)) return
      unkept.add(one.id)
      show()
    })
  }

  function forget(one: Id) {
    writing.delete(one)
    unkept.delete(one)
    void copies.forgetWaiting(one).catch(() => undefined)
  }

  /** The last state is always written, even when the changes come faster than this device keeps them. */
  function keep() {
    keeping ??= (async () => {
      let last: Opened | null = null
      while (last !== confirmed) {
        last = confirmed
        await copies.keepProject(id, last).catch(() => undefined)
      }
      keeping = null
    })()
  }

  function leave(gone: (one: Waiting) => boolean) {
    for (const one of queue) if (gone(one)) forget(one.id)
    queue = queue.filter((one) => !gone(one))
  }

  function take(news: News) {
    if (isOver) return
    const done = new Set([news.by, ...news.steps.map((step) => step.id), ...(news.versions ?? []).map((version) => version.id)])
    leave((one) => done.has(one.id))
    let notice = {}
    if (news.version > confirmed.version) {
      const isOwn = news.by !== undefined && sent.has(news.by)
      if (!isOwn && queue.some(isBlind)) {
        leave(isBlind)
        notice = { notice: OVERTAKEN }
      }
      const before = confirmed
      confirmed = withNews(before, news)
      if (!isOwn) noteVanished(vanished, before.project, confirmed.project)
      keep()
    }
    show(notice)
  }

  async function readAgain() {
    try {
      const { version, ...now } = await read()
      take({ version, changes: [], ...now, steps: now.steps })
    } catch (error) {
      if (!(error instanceof Refused)) connection.failed()
      else if (error.problem.code === 'signed-out') finish('signed-out')
      else if (error.problem.code === 'missing') finish('gone')
      else if (error.problem.code === 'outdated') finish('outdated')
      else if (error.problem.code === 'failed') await connection.check()
    }
  }

  function finish(why: End) {
    if (end || isOver) return
    end = why
    live.stop()
    show({ end })
    outside.onEnd(why)
  }

  function refuse(one: Waiting, text: string) {
    const refused = { ...one, reason: reasonAfter(vanished, text) }
    queue = queue.filter((other) => other !== one)
    write(refused)
    show({ refused: [...state.get().refused, refused] })
  }

  async function sendAll() {
    if (isSending) return
    isSending = true
    /** At the first one that waits. */
    let attempts = 0
    let tried: Waiting | undefined
    while (queue[0] && !isOver && !end && !connection.state.get().isLost) {
      const [first] = queue
      if (first !== tried) attempts = 0
      tried = first
      const { version } = confirmed
      try {
        const news = await send({ ...first.change, base: version })
        leave((one) => one.id === first.id)
        take(news)
      } catch (error) {
        if (isOver) break
        if (!(error instanceof Refused)) {
          connection.failed()
          break
        }
        const { code, text, news, wait = 1 } = error.problem
        if (code === 'behind') {
          if (news) take(news)
          if (confirmed.version === version) await readAgain()
          // Without anything newer, the same change would be refused for ever.
          if (confirmed.version === version && ++attempts >= ATTEMPTS) refuse(first, text)
        } else if (code === 'signed-out') finish('signed-out')
        else if (code === 'missing') finish('gone')
        else if (code === 'outdated') finish('outdated')
        else if (code === 'too-many') await pause(wait * 1000)
        else if (code === 'failed') {
          // A server that fails whatever it is asked is waited for like a connection. Otherwise it stumbles on this change alone.
          await connection.check()
          if (connection.state.get().isLost) continue
          if (++attempts < ATTEMPTS) await pauseAfter(attempts)
          else refuse(first, text)
        } else refuse(first, text)
      }
    }
    isSending = false
  }

  const live = createLive({ open: outside.open, since: () => confirmed.version, onNews: take, onDeaf: () => void readAgain(), onEnd: finish }, connection, signals)
  const offBack = connection.onBack(() => void sendAll())
  const offLost = connection.state.subscribe(() => show())
  for (const one of left) if (one.reason === null && !queue.includes(one)) forget(one.id)
  const sentAgain = queue.filter((one) => held.has(one.id)).length
  show(queue.length + state.get().refused.length < left.length ? { notice: OVERTAKEN } : sentAgain > 0 ? { notice: released(sentAgain) } : {})
  keep()
  void sendAll()

  function change(operation: Operation): string | null {
    const { project, canUndo, canRedo } = state.get()
    if (end) return ENDED[end]
    if (connection.state.get().isLost) return OFFLINE
    // Pressed again before the server has said what the first time gave.
    if ((operation.do === 'undo' && !canUndo) || (operation.do === 'redo' && !canRedo)) return null
    if (operation.do === 'run') {
      const result = apply(project, operation.commands, 'architect')
      if (!result.ok) return result.reason
    }
    const name = crypto.randomUUID()
    const one: Waiting = { id: name, project: id, order: ++order, reason: null, change: { id: name, base: confirmed.version, operation } }
    sent.add(name)
    queue = [...queue, one]
    write(one)
    show({ notice: null })
    if (operation.do === 'run') {
      past.set(name, { before: project, after: state.get().project })
      for (const id of past.keys()) if (past.size > LONGEST_PAST) past.delete(id)
    }
    void sendAll()
    return null
  }

  const refusedOne = (id: Id) => state.get().refused.find((other) => other.id === id)

  function drop(one: Id) {
    forget(one)
    state.set({ refused: state.get().refused.filter((other) => other.id !== one) })
  }

  return {
    id, state, change, drop,
    again(one) {
      const refused = refusedOne(one)
      if (!refused) return null
      const reason = change(refused.change.operation)
      if (reason === null) drop(one)
      return reason
    },
    canAgain(one) {
      const { operation, base } = refusedOne(one)?.change ?? {}
      const { project, canUndo, canRedo } = state.get()
      // Steps that others need wait for these to be cancelled: until then the answer is the same.
      if (operation?.do === 'cancel') return confirmed.version !== base
      if (operation?.do === 'run') return apply(project, operation.commands, 'architect').ok
      return operation?.do === 'undo' ? canUndo : operation?.do === 'redo' ? canRedo : operation !== undefined
    },
    understood: () => state.set({ notice: null }),
    expire: () => finish('signed-out'),
    resume() {
      if (end !== 'signed-out') return
      end = null
      show({ end })
      live.start()
      // Signing out in another tab took away what this device had kept.
      keep()
      for (const one of queue) write(one)
      void sendAll()
    },
    settle: async () => { await Promise.all(writing.values()) },
    dispose() {
      isOver = true
      offBack()
      offLost()
      live.dispose()
    },
  }
}

const pause = (time: number) => new Promise((resolve) => setTimeout(resolve, time))

const isEqual = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

/** Compared entry by entry: nearly all of them are the same object. */
function isSame(a: Project, b: Project): boolean {
  if (a === b) return true
  return a.name === b.name && PARTS.every((part) => {
    const [one, other] = [a[part] ?? {}, b[part] ?? {}] as unknown as [Record<Id, unknown>, Record<Id, unknown>]
    const ids = Object.keys(one)
    return one === other || (ids.length === Object.keys(other).length && ids.every((id) => isEqual(one[id], other[id])))
  })
}
