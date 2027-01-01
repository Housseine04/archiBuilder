import { VERSION } from '../../src/app/version'
import { apply } from '../../src/core/apply'
import { patchBetween, withPatch, type Patch, type Version } from '../../src/core/session'
import type { Author, Command, Project } from '../../src/core/types'
import type { Change, News, Opened, Shared, Shows, Step, Views } from '../../src/online/types'
import { fields, json, name as nameOf, uuid, whole } from '../given'
import { LARGEST_VIEWS } from '../limits'
import { invalid, missing, Refusal } from '../refusal'
import { createFacts, createTexts, type Store } from '../store'
import { createHistory, type Found } from './history'
import { createPlaces } from './places'
import { reduced } from './reduce'
import { isProject } from './whole'

/** Who changes the project. Everything that Claude does for one request has the same `request`, and is taken back together. */
type By = { author: 'architect' } | { author: 'claude'; request: { id: string; label: string } }

/** JSON that goes as it is from here to the app, without being read on the way. */
type Json<T> = string & { readonly holds?: T }

interface LogRow {
  version: number
  change: string
  keys: string
  steps: string
  views: number
  versions: number
}

/** Steps sent when a project is opened, and in each page of the history. */
const PAGE = 100
/** A screen that missed more changes than that receives the whole project. */
const LOGGED = 500
const MOST_VERSIONS = 200
const LONGEST_LABEL = 200

const damaged = () => new Refusal('refused', "Ce projet est endommagé ou vient d'une autre version de l'application. Rien n'a été enregistré.")

/** One project: it puts every change in order, checks it with the core, keeps it and tells it to every screen. */
export function createRoom({ store, now, tell, touched }: {
  store: Store
  now: () => number
  /** Sends the news to every open screen. */
  tell: (news: Json<News>) => void
  /** The name and the time of the last change are also in the list of the projects. */
  touched: (id: string, name: string) => void
}) {
  store.all('CREATE TABLE IF NOT EXISTS log (version INTEGER PRIMARY KEY, change TEXT UNIQUE, keys TEXT, steps TEXT, views INTEGER, versions INTEGER)')
  store.all('CREATE TABLE IF NOT EXISTS versions (n INTEGER PRIMARY KEY, id TEXT UNIQUE, name TEXT, at INTEGER)')
  const facts = createFacts(store)
  const texts = createTexts(store)
  const places = createPlaces(store)
  const history = createHistory(store)
  /** Kept as long as the object stays awake. */
  let present: Project | null = null

  const id = () => facts.read<string>('id')
  const project = (): Project => {
    const own = id()
    if (own === null) throw missing()
    return (present ??= places.read(own))
  }
  const version = () => facts.read<number>('version') ?? 0
  const views = () => JSON.parse(texts.read('views') ?? '[]') as Views
  const versions = (): Version[] => store.all<Version>('SELECT id, name, at FROM versions ORDER BY n')
  const undoing = () => ({ canUndo: history.canUndo(), canRedo: history.canRedo() })

  function newsSince(base: number): News {
    const rows = store.all<LogRow>('SELECT * FROM log WHERE version > ? ORDER BY version', base)
    const state = { version: version(), ...undoing() }
    if (base > state.version || rows.length !== state.version - base) {
      return { ...state, changes: [], project: project(), views: views(), versions: versions(), steps: history.page(null, PAGE).steps }
    }
    return {
      ...state,
      ...(rows.length === 1 && { by: rows[0]!.change }),
      changes: places.at(new Set(rows.flatMap(({ keys }) => JSON.parse(keys) as string[]))),
      ...(rows.some((row) => row.views === 1) && { views: views() }),
      ...(rows.some((row) => row.versions === 1) && { versions: versions() }),
      steps: history.some(new Set(rows.flatMap(({ steps }) => JSON.parse(steps) as string[]))),
    }
  }

  /** Everything that one accepted change writes. */
  interface Outcome {
    patch?: Patch
    /** Steps that are new or changed, for the other screens. */
    steps?: string[]
    views?: true
    versions?: true
  }

  const NOTHING: Outcome = {}

  function step(change: string, by: By, label: string, patch: Patch): Outcome {
    if (patch.size === 0) return NOTHING
    places.write(patch, 'after')
    const request = by.author === 'claude' ? by.request : null
    history.add({ id: change, label: request?.label ?? label, author: by.author, at: now(), ...(request && { request: request.id }) }, patch)
    present = withPatch(project(), patch, 'after')
    return { patch, steps: [change] }
  }

  function takeBack(steps: readonly Found[]): Outcome {
    if (steps.length === 0) return NOTHING
    const before = project()
    const patch = patchBetween(before, history.without(before, steps))
    const [{ last }] = store.all<{ last: number | null }>('SELECT max(undone) AS last FROM steps') as [{ last: number | null }]
    history.setUndone(steps, (last ?? 0) + 1)
    places.write(patch, 'after')
    present = withPatch(before, patch, 'after')
    return { patch, steps: steps.map(({ id }) => id) }
  }

  function doAgain(steps: readonly Found[]): Outcome {
    if (steps.length === 0) return NOTHING
    const before = project()
    const patch = patchBetween(before, steps.reduce((state, step) => withPatch(state, step.patch, 'after'), before))
    history.setUndone(steps, null)
    places.write(patch, 'after')
    present = withPatch(before, patch, 'after')
    return { patch, steps: steps.map(({ id }) => id) }
  }

  function cancel(id: string): Outcome {
    const found = history.depending(project(), id)
    if (!found) throw new Refusal('refused', 'Cette étape a déjà été annulée, ou elle est trop ancienne.')
    const { parts, dependents } = found
    if (dependents.length > 0) {
      const names = [...new Set(dependents.map(({ label }) => `« ${label} »`))].join(', ')
      throw new Refusal('refused', `D'autres changements en dépendent : ${names}. Annulez-les d'abord.`, { steps: dependents.map(({ id }) => id) })
    }
    return takeBack(parts)
  }

  function save(change: string, name: string): Outcome {
    if (versions().length >= MOST_VERSIONS) throw new Refusal('refused', `Ce projet a déjà ${MOST_VERSIONS} versions.`)
    store.all('INSERT INTO versions (id, name, at) VALUES (?, ?, ?)', change, name, now())
    texts.write(`version ${change}`, JSON.stringify(project()))
    return { versions: true }
  }

  const contentOf = (version: string): Project => {
    const text = texts.read(`version ${version}`)
    if (text === null) throw missing()
    return JSON.parse(text) as Project
  }

  function operate(change: string, by: By, given: unknown): Outcome {
    const kind = typeof given === 'object' && given !== null ? (given as { do?: unknown }).do : undefined
    if (by.author === 'claude' && kind !== 'run') throw invalid()
    switch (kind) {
      case 'run': {
        const { label, commands } = fields(given, 'do', 'label', 'commands')
        // It is made of names from the project: a long one is cut, and keeps no change out.
        const text = nameOf(typeof label === 'string' ? label.slice(0, LONGEST_LABEL) : label)
        const result = apply(project(), commands as Command[], by.author as Author)
        if (!result.ok) throw new Refusal('refused', result.reason, { index: result.index })
        return step(change, by, text, patchBetween(project(), result.project))
      }
      case 'undo':
        fields(given, 'do')
        return takeBack(history.last(project()))
      case 'redo':
        fields(given, 'do')
        return doAgain(history.lastUndone())
      case 'cancel':
        return cancel(uuid(fields(given, 'do', 'step').step))
      case 'save':
        return save(change, nameOf(fields(given, 'do', 'name').name))
      case 'restore': {
        const wanted = uuid(fields(given, 'do', 'version').version)
        const found = versions().find(({ id }) => id === wanted)
        if (!found) throw missing()
        return step(change, by, `Version « ${found.name} »`, patchBetween(project(), contentOf(wanted)))
      }
      case 'views':
        texts.write('views', viewsText(fields(given, 'do', 'views').views))
        return { views: true }
      default:
        throw invalid()
    }
  }

  /** The log forgets its first changes, but a step and a version keep their identifier. */
  const isDone = (change: string) =>
    store.all('SELECT 1 FROM log WHERE change = ? UNION SELECT 1 FROM steps WHERE id = ? UNION SELECT 1 FROM versions WHERE id = ?', change, change, change).length > 0

  function accept(by: By, { id: change, base, operation }: { id: string; base: number; operation: unknown }): News {
    project()
    const before = version()
    // Sent again after a lost connection: it was already done.
    if (isDone(change)) return newsSince(base)
    if (base !== before) throw new Refusal('behind', 'Ce projet a changé entre-temps sur un autre écran.', { news: newsSince(base) })
    try {
      store.together(() => {
        const outcome = operate(change, by, operation)
        if (outcome === NOTHING) return
        store.all('INSERT INTO log VALUES (?, ?, ?, ?, ?, ?)', before + 1, change, JSON.stringify([...(outcome.patch?.keys() ?? [])]), JSON.stringify(outcome.steps ?? []), outcome.views ? 1 : 0, outcome.versions ? 1 : 0)
        store.all('DELETE FROM log WHERE version <= ?', before + 1 - LOGGED)
        facts.write('version', before + 1)
      })
    } catch (error) {
      // What is in memory may be ahead of what was kept.
      present = null
      throw error
    }
    const news = newsSince(before)
    if (news.version !== before) {
      tell(JSON.stringify(news))
      touched(id()!, project().name)
    }
    return news
  }

  const content = (given: Project) => JSON.stringify({ project: given, views: views() })

  return {
    /** `text` holds a project and its views. Nothing happens when the project is already there. Gives its name. */
    create(own: string, text: string): string {
      if (id() !== null) return project().name
      const { project: given, views: shown } = fields(json(text), 'project', 'views')
      if (!isProject(given) || given.id !== own) throw damaged()
      store.together(() => {
        facts.write('id', own)
        facts.write('version', 1)
        places.fill(given)
        texts.write('views', viewsText(shown))
      })
      return given.name
    },

    open: (): Json<Opened> =>
      JSON.stringify({ version: version(), project: project(), views: views(), versions: versions(), steps: history.page(null, PAGE).steps, ...undoing() } satisfies Opened),

    /** `text` holds a `Change`. */
    change(by: By, text: string): Json<News> {
      const { id, base, operation } = fields(json(text), 'id', 'base', 'operation') as Partial<Record<keyof Change, unknown>>
      return JSON.stringify(accept(by, { id: uuid(id), base: whole(base), operation }))
    },

    /** From the list of the projects, where its state is not known. */
    rename(name: string) {
      if (project().name !== name) accept({ author: 'architect' }, { id: crypto.randomUUID(), base: version(), operation: { do: 'run', label: 'Nom du projet', commands: [{ do: 'rename', name }] } })
    },

    steps: (before: string | null): { steps: Step[]; hasOlder: boolean } => {
      project()
      return history.page(before, PAGE)
    },
    version: (wanted: string): Json<{ project: Project }> => JSON.stringify({ project: contentOf(wanted) }),

    /** What a screen missed, or null when it is up to date. */
    since: (base: number): Json<News> | null => (base === version() ? null : JSON.stringify(newsSince(base))),

    /** What a new project under this name starts with. */
    copied: (own: string, name: string): string => content({ ...project(), id: own, name }),

    shared: (title: string, shows: Shows): Json<Shared> =>
      JSON.stringify({ title, ...reduced(project(), views(), title, shows) } satisfies Shared),

    /** The file of the surroundings as they are now, and the names of what the architect hid of them. Null without any. */
    surroundings: (): { file: string; hidden: string[] } | null => {
      const { around } = project().settings
      return around ? { file: around.extract, hidden: Object.entries(around.corrections).flatMap(([name, { hidden }]) => (hidden ? [name] : [])) } : null
    },

    /** The texts of a complete copy: the first one is the project as it is. */
    papers: (): { name: string; version: string | null }[] => [
      { name: project().name, version: null },
      ...versions().map(({ id, name }) => ({ name, version: id })),
    ],
    paper: (wanted: string | null): string =>
      JSON.stringify({ format: 'archibuilder', version: VERSION, project: wanted === null ? project() : contentOf(wanted), views: wanted === null ? views() : [] }),
    allSteps: (): string => JSON.stringify(history.page(null, Number.MAX_SAFE_INTEGER - 1).steps),
  }
}

export type Room = ReturnType<typeof createRoom>

function viewsText(data: unknown): string {
  if (!Array.isArray(data)) throw invalid()
  const text = JSON.stringify(data)
  if (text.length > LARGEST_VIEWS) throw new Refusal('too-large', 'Il y a trop de vues enregistrées dans ce projet.')
  return text
}
