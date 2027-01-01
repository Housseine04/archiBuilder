import { apply } from './apply'
import { PARTS } from './links'
import { differences } from './outputs'
import { conflicts } from './put'
import { contentsOf } from './shape'
import type { Accepted, Author, Collection, Command, Element, Id, Project, Refusal } from './types'

export interface HistoryEntry {
  id: string
  label: string
  author: Author
  /** Time of its last change, in milliseconds since 1970. */
  at: number
  undone: boolean
}

export interface Version {
  id: string
  name: string
  at: number
}

/** An open project with its history. Every change goes through it. */
export interface Session {
  readonly project: Project
  run(commands: Command[], by: { author: Author; label: string }): Accepted | Refusal
  /** Takes back the last step. When a request was cancelled since, the steps before it follow if the building cannot do without them. */
  undo(): Accepted | null
  redo(): Accepted | null
  /** Oldest first. */
  history(): HistoryEntry[]
  /** Until the request ends, or ten minutes pass without a call, everything Claude changes is one step. */
  beginRequest(label: string): string
  endRequest(id: string): void
  /** Takes back one step of the history. Refused with the ids of the later steps that depend on it. */
  cancelRequest(id: string): Accepted | { ok: false; dependents: string[] }
  save(name: string): string
  versions(): Version[]
  /** Brings a version back as a new step, so it can be undone. */
  restore(id: string): Accepted | null
}

const REQUEST_PAUSE = 10 * 60 * 1000

type Part = Collection | 'settings' | 'settled' | 'replaced' | 'name'

interface Change {
  part: Part
  id: Id
  before: unknown
  after: unknown
}

/** What a step changed, by place. An absent entry is undefined. */
type Patch = Map<string, Change>

interface Step extends HistoryEntry {
  /** A request is cut in several steps when the architect changed the same entries in the meantime. */
  request: string
  patch: Patch
}

export function createSession(start: Project, clock: () => number = Date.now): Session {
  let project = start
  let count = 0
  let steps: Step[] = []
  /** Steps that can be redone, last undone at the end. */
  let undone: Step[][] = []
  let open: { id: string; label: string; last: number } | undefined
  const saved: Array<Version & { project: Project }> = []

  const nextId = (kind: string) => `${kind}-${++count}`
  const active = () => steps.filter((step) => !step.undone)
  const now = () => clock()

  const without = (taken: Step[]) => taken.reduceRight((state, step) => withPatch(state, step.patch, 'before'), project)
  const conflictsWithout = (taken: Step[]) => conflicts(without(taken), new Set(taken.flatMap((step) => [...step.patch.keys()])))

  const goTo = (next: Project): Accepted => {
    const changed = differences(project, next)
    project = next
    return { ok: true, project, changed }
  }

  const record = (patch: Patch, author: Author, label: string) => {
    if (patch.size === 0) return
    undone = []
    const request = author === 'claude' ? open : undefined
    const current = request && active().findLast((step) => step.request === request.id)
    const since = current ? active().slice(active().indexOf(current) + 1) : []
    if (current && !since.some((step) => isLinked(step.patch, patch))) {
      const isFree = !since.some((step) => isLinked(step.patch, current.patch))
      merge(current.patch, patch)
      current.at = now()
      // It becomes the last step, unless what the architect did meanwhile needs it.
      const isLast = isFree && (since.length === 0 || conflictsWithout([current]).size === 0)
      if (isLast || current.patch.size === 0) steps = steps.filter((step) => step !== current)
      if (isLast && current.patch.size > 0) steps.push(current)
      return
    }
    const id = request && !steps.some((step) => step.id === request.id) ? request.id : nextId('step')
    steps.push({ id, request: request?.id ?? id, label: request?.label ?? label, author, at: now(), undone: false, patch })
  }

  return {
    get project() {
      return project
    },

    run(commands, { author, label }) {
      if (open && author === 'claude') {
        if (now() - open.last > REQUEST_PAUSE) open = undefined
        else open.last = now()
      }
      const before = project
      const result = apply(before, commands, author)
      if (!result.ok) return result
      project = result.project
      record(patchBetween(before, project), author, label)
      return result
    },

    undo() {
      const left = active()
      const last = left.pop()
      if (!last) return null
      const taken = [last]
      for (let step = left.pop(); step && conflictsWithout(taken).size > 0; step = left.pop()) taken.unshift(step)
      for (const step of taken) step.undone = true
      undone.push(taken)
      return goTo(without(taken))
    },

    redo() {
      const last = undone.pop()
      if (!last) return null
      let next = project
      for (const step of last) {
        step.undone = false
        next = withPatch(next, step.patch, 'after')
      }
      return goTo(next)
    },

    history: () => steps.map(({ id, label, author, at, undone }) => ({ id, label, author, at, undone })),

    beginRequest(label) {
      open = { id: nextId('request'), label, last: now() }
      return open.id
    },

    endRequest(id) {
      if (open?.id === id) open = undefined
    },

    cancelRequest(id) {
      const request = steps.find((step) => step.id === id)?.request
      const parts = active().filter((step) => step.request === request)
      if (parts.length === 0) return { ok: false, dependents: [] }

      const others = active().filter((step) => !parts.includes(step))
      const isLater = (step: Step, part: Step) => steps.indexOf(step) > steps.indexOf(part)
      const dependents = others.filter((step) => parts.some((part) => isLater(step, part) && isLinked(step.patch, part.patch)))
      if (dependents.length > 0) return { ok: false, dependents: dependents.map((step) => step.id) }

      const conflicting = conflictsWithout(parts)
      if (conflicting.size > 0) {
        const blocking = steps.filter((step) => !parts.includes(step) && [...step.patch.keys()].some((key) => conflicting.has(key)))
        const later = blocking.filter((step) => !step.undone && parts.some((part) => isLater(step, part)))
        return { ok: false, dependents: (later.length > 0 ? later : blocking).map((step) => step.id) }
      }
      const next = without(parts)
      for (const part of parts) part.undone = true
      undone.push(parts)
      if (open?.id === request) open = undefined
      return goTo(next)
    },

    save(name) {
      const id = nextId('version')
      saved.push({ id, name, at: now(), project })
      return id
    },

    versions: () => saved.map(({ id, name, at }) => ({ id, name, at })),

    restore(id) {
      const version = saved.find((entry) => entry.id === id)
      if (!version) return null
      const before = project
      const result = goTo(version.project)
      record(patchBetween(before, project), 'architect', `Version « ${version.name} »`)
      return result
    },
  }
}

const isSame = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)

function patchBetween(before: Project, after: Project): Patch {
  const patch: Patch = new Map()
  const note = (part: Part, id: Id, a: unknown, b: unknown) => {
    if (!isSame(a, b)) patch.set(`${part}/${id}`, { part, id, before: a, after: b })
  }
  note('name', '', before.name, after.name)
  for (const part of PARTS) {
    const [a, b] = [before[part] ?? {}, after[part] ?? {}] as unknown as [Record<Id, unknown>, Record<Id, unknown>]
    if (a === b) continue
    for (const id of new Set([...Object.keys(a), ...Object.keys(b)])) note(part, id, a[id], b[id])
  }
  return patch
}

function withPatch(project: Project, patch: Patch, side: 'before' | 'after'): Project {
  const next = { ...project } as unknown as Record<Part, Record<Id, unknown>> & { name: unknown }
  const copied = new Set<Part>()
  for (const change of patch.values()) {
    const { part, id } = change
    const entry = change[side]
    if (part === 'name') {
      next.name = entry as Record<Id, unknown>
      continue
    }
    if (!copied.has(part)) next[part] = { ...next[part] }
    copied.add(part)
    if (entry === undefined) delete next[part][id]
    else next[part][id] = entry
  }
  // A project has it only while something waits for the architect.
  if (copied.has('replaced') && Object.keys(next.replaced).length === 0) delete (next as Partial<typeof next>).replaced
  return next as unknown as Project
}

function merge(patch: Patch, later: Patch): void {
  for (const [key, change] of later) {
    const before = patch.has(key) ? patch.get(key)?.before : change.before
    if (isSame(before, change.after)) patch.delete(key)
    else patch.set(key, { ...change, before })
  }
}

/** Whether two steps cannot be taken back separately: same entry, or an entry that one uses and the other adds, removes or replaces by another kind. */
function isLinked(a: Patch, b: Patch): boolean {
  return [...a.keys()].some((key) => b.has(key)) || refersTo(a, b) || refersTo(b, a)
}

const refersTo = (a: Patch, b: Patch) => [...a.values()].some((change) => refsOf(change).some((key) => {
  const target = b.get(key)
  return target !== undefined && kindOf(target.before) !== kindOf(target.after)
}))

const kindOf = (entry: unknown) => (entry === undefined ? 'nothing' : (entry as Partial<Element> | null)?.type)

function refsOf({ part, before, after }: Change): string[] {
  if (part === 'name' || part === 'settled' || part === 'replaced') return []
  return [before, after].flatMap((entry) => {
    if (typeof entry !== 'object' || entry === null) return []
    if (part !== 'settings') return contentsOf(part, entry).refs.map((ref) => `${ref.in}/${ref.id}`)
    // Among the settings, only the north direction can come from a sheet.
    const sheet = (entry as { origin?: { sheet?: Id } }).origin?.sheet
    return sheet === undefined ? [] : [`sheets/${sheet}`]
  })
}

export { isLinked, patchBetween, withPatch, type Patch }
