import { createSession, type Accepted, type Project } from '../src/project'
import { Lost, Refused } from '../src/online/api'
import type { Signals } from '../src/online/connection'
import type { Copies, KeptFile, LibraryDue, Waiting } from '../src/online/copies'
import type { Socket } from '../src/online/live'
import type { Change, Me, News, Opened, Placed, ProjectCard, Step, Views } from '../src/online/types'

/** In milliseconds, for each way. */
const WAY = 10
const travel = () => new Promise((resolve) => setTimeout(resolve, WAY))

/** Stands in for the server: one project, the real core, and a connection that can be cut at any moment. */
export class FakeServer {
  /** What happens to the next requests, in order: lost on the way there, or only the answer lost. */
  cuts: Array<'there' | 'back'> = []
  isReachable = true
  /** Every address answers that the server failed. */
  isFailing = false
  /** The network lets requests through, and no line that stays open. */
  isBlocking = false
  /** The next change is refused with this problem. */
  refuses: Refused[] = []
  received: Change[] = []
  sockets = new Set<FakeSocket>()

  private session
  private states: Array<{ project: Project; views: Views; steps: Step[]; by: string | null }>
  private names = new Map<string, string>()
  private views: Views = []

  constructor(project: Project) {
    let time = 0
    this.session = createSession(project, () => ++time)
    this.states = [{ project, views: [], steps: [], by: null }]
  }

  get version() { return this.states.length - 1 }
  get project() { return this.session.project }
  get labels() { return this.steps().filter((step) => !step.undone).map((step) => step.label) }

  private steps = (): Step[] => this.session.history().map((step) => ({ ...step, id: this.names.get(step.id) ?? step.id }))
  private can() {
    return { canUndo: this.session.history().some((step) => !step.undone), canRedo: this.session.history().some((step) => step.undone) }
  }

  read = async (): Promise<Opened> => {
    await travel()
    this.pass()
    return structuredClone({ version: this.version, project: this.project, views: this.views, versions: [], steps: this.steps(), ...this.can() })
  }

  send = async (change: Change): Promise<News> => {
    await travel()
    const cut = this.pass()
    this.received.push(change)
    try {
      return this.answer(change)
    } finally {
      await travel()
      if (cut === 'back' || !this.isReachable) throw new Lost()
    }
  }

  private pass() {
    const cut = this.cuts.shift()
    if (!this.isReachable || cut === 'there') throw new Lost()
    if (this.isFailing) throw new Refused({ code: 'failed', text: 'Le serveur a échoué.' })
    return cut
  }

  private answer({ id, base, operation }: Change): News {
    if (this.states.some(({ by }) => by === id)) return this.since(base)
    const refused = this.refuses.shift()
    if (refused) throw refused
    if (base !== this.version) throw new Refused({ code: 'behind', text: 'Le projet a changé.', news: this.since(base) })
    if (operation.do === 'views') this.views = operation.views
    else {
      const result: Accepted | { ok: false; reason?: string } | null = operation.do === 'run' ? this.session.run(operation.commands, { author: 'architect', label: operation.label })
        : operation.do === 'undo' ? this.session.undo() : operation.do === 'redo' ? this.session.redo() : null
      if (!result?.ok) throw new Refused({ code: 'refused', text: result?.reason ?? 'Refusé.' })
      if (operation.do === 'run') this.names.set(this.session.history().at(-1)!.id, id)
    }
    this.states.push({ project: this.project, views: this.views, steps: this.steps(), by: id })
    for (const socket of this.sockets) socket.tell(this.since(this.version - 1))
    return this.since(base)
  }

  /** What changed after a state, compared place by place. */
  since(version: number): News {
    const [before, now] = [this.states[version]!, this.states.at(-1)!]
    const parts = ['globals', 'levels', 'storeys', 'assemblies', 'finishes', 'elements', 'sheets', 'dimensions', 'sections', 'elevations', 'settings', 'settled'] as const
    const changes = parts.flatMap((part): Placed[] => {
      const [a, b] = [before.project[part], now.project[part]] as unknown as [Record<string, unknown>, Record<string, unknown>]
      return [...new Set([...Object.keys(a), ...Object.keys(b)])].filter((id) => JSON.stringify(a[id]) !== JSON.stringify(b[id])).map((id) => ({ in: part, id, ...(id in b && { to: b[id] }) }))
    })
    if (before.project.name !== now.project.name) changes.push({ in: 'name', id: '', to: now.project.name })
    const steps = now.steps.filter((step) => !before.steps.some((old) => old.id === step.id && old.undone === step.undone))
    return structuredClone({
      version: this.version, changes, steps, ...this.can(), ...(before.views !== now.views && { views: now.views }),
      ...(this.version === version + 1 && { by: now.by! }),
    })
  }

  open = (since: number): Socket => {
    const socket = new FakeSocket(this)
    if (this.isReachable && !this.isBlocking) {
      this.sockets.add(socket)
      void travel().then(() => {
        socket.dispatchEvent(new Event('open'))
        if (since < this.version) socket.tell(this.since(since))
      })
    } else void travel().then(() => socket.end(1006))
    return socket as unknown as Socket
  }

  cut() {
    this.isReachable = false
    for (const socket of [...this.sockets]) socket.end(1006)
  }
}

class FakeSocket extends EventTarget {
  private server: FakeServer
  constructor(server: FakeServer) {
    super()
    this.server = server
  }
  tell(news: News) {
    void travel().then(() => { if (this.server.sockets.has(this)) this.dispatchEvent(new MessageEvent('message', { data: JSON.stringify(news) })) })
  }
  send(text: string) { if (text === 'ping' && this.server.sockets.has(this)) this.dispatchEvent(new MessageEvent('message', { data: 'pong' })) }
  close() { this.end(1000) }
  end(code: number) {
    this.server.sockets.delete(this)
    this.dispatchEvent(Object.assign(new Event('close'), { code }))
  }
}

/** Stands in for the storage of a device, which outlives the app. */
export function memory(): Copies & { all: Map<string, Waiting>; isFull: boolean } {
  let [me, cards]: [Me | null, ProjectCard[]] = [null, []]
  const projects = new Map<string, Opened>()
  const all = new Map<string, Waiting>()
  const files = new Map<string, KeptFile>()
  let library: LibraryDue = { isKnown: false, due: {} }
  return {
    all,
    isFull: false,
    me: async () => me,
    keepMe: async (next) => { me = next },
    cards: async () => cards,
    keepCards: async (next) => { cards = [...next] },
    ids: async () => [...projects.keys()],
    project: async (id) => structuredClone(projects.get(id)),
    keepProject: async (id, opened) => { if ((projects.get(id)?.version ?? -1) <= opened.version) projects.set(id, structuredClone(opened)) },
    forgetProject: async (id) => {
      projects.delete(id)
      for (const key of files.keys()) if (key.startsWith(`${id}/`)) files.delete(key)
    },
    waiting: async (project) => [...all.values()].filter((one) => project === undefined || one.project === project).sort((a, b) => a.order - b.order),
    async keepWaiting(one) {
      if (this.isFull) throw new DOMException('', 'QuotaExceededError')
      all.set(one.id, structuredClone(one))
    },
    forgetWaiting: async (id) => { all.delete(id) },
    file: async (project, id) => files.get(`${project}/${id}`),
    keepFile: async (project, id, file) => { files.set(`${project}/${id}`, file) },
    forgetFile: async (project, id) => { files.delete(`${project}/${id}`) },
    noteLibrary: async (change) => structuredClone(library = change(structuredClone(library))),
    async clear() {
      library = { isKnown: false, due: {} }
      me = null
      cards = []
      for (const one of [projects, all, files]) one.clear()
    },
  }
}

/** The network and the page of one device, as the browser tells them. */
export class FakeSignals implements Signals {
  private online = true
  private hidden = false
  private listeners = new Set<() => void>()
  isOnline = () => this.online
  isHidden = () => this.hidden
  onChange = (listener: () => void) => {
    this.listeners.add(listener)
    return () => this.listeners.delete(listener)
  }
  set(change: { online?: boolean; hidden?: boolean }) {
    this.online = change.online ?? this.online
    this.hidden = change.hidden ?? this.hidden
    for (const listener of [...this.listeners]) listener()
  }
}
