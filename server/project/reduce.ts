import { zeroOf } from '../../src/core/ground'
import { COLLECTIONS } from '../../src/core/links'
import { contentsOf, refsOfSetting } from '../../src/core/shape'
import type { Collection, Element, Ground, Id, LandHeight, Project, Surroundings, Value } from '../../src/core/types'
import { byId, find, known } from '../../src/core/values'
import { isPerson } from '../../src/library/people'
import type { Shared, Shows, Views } from '../../src/online/types'

/**
 * The copy of a project that a visitor receives. It starts empty and takes only what is shown and what that needs:
 * what nobody thought of is then left out, rather than sent. A global value is written in its place and its name stays here.
 */
export function reduced(project: Project, views: Views, title: string, shows: Shows): Pick<Shared, 'project' | 'views'> {
  const storeys = Object.keys(project.storeys).filter((id) => shows.storeys === null || shows.storeys.includes(id))
  const isShown = (element: Element) => storeys.includes(element.storey) && (element.type !== 'item' || (isPerson(element.model) ? shows.people : shows.furniture))
  const { headroom, roomStep, stairsInRooms, groundLevel, ground } = project.settings
  // Only sections and façades draw the land, and the surroundings leave its place open.
  const land = ground && (shows.sections || shows.elevations || shows.surroundings) ? landOf(project, ground, shows.surroundings) : undefined
  const copy: Project = {
    format: 1,
    id: 'visit',
    name: title,
    settings: {
      north: plain(project, project.settings.north),
      location: null,
      areaRule: project.settings.areaRule,
      ...(headroom && { headroom: plain(project, headroom) }),
      ...(roomStep && { roomStep: plain(project, roomStep) }),
      ...(stairsInRooms !== undefined && { stairsInRooms }),
      sheetFormat: project.settings.sheetFormat,
      scales: project.settings.scales,
      planCut: project.settings.planCut,
      titleBlock: null,
      ...(project.settings.style && { style: withoutBlock(project.settings.style) }),
      ...(shows.surroundings && project.settings.around && { around: plain(project, asShown(project.settings.around)) }),
      ...(groundLevel && { groundLevel: plain(project, groundLevel) }),
      ...(land && { ground: land }),
      tolerance: project.settings.tolerance,
    },
    globals: {}, levels: {}, storeys: {}, assemblies: {}, finishes: {}, elements: {}, sheets: {}, dimensions: {}, sections: {}, elevations: {}, settled: {},
  }

  const take = (collection: Collection, id: Id) => {
    const entries: Record<Id, object> = copy[collection]
    const whole = find<object>(project[collection], id)
    if (!whole || Object.hasOwn(entries, id)) return
    const entry = shows.finishes ? whole : bare(whole)
    entries[id] = plain(project, nameless(collection, entry, shows))
    for (const ref of contentsOf(collection, entry).refs) if (ref.in === 'levels' || ref.in === 'assemblies' || ref.in === 'finishes') take(ref.in, ref.id)
  }
  for (const id of storeys) take('storeys', id)
  for (const element of Object.values(project.elements)) {
    // An opening goes with its wall, and a railing with the stair that it follows.
    const holders = contentsOf('elements', element).refs.flatMap((ref) => (ref.in === 'elements' ? find(project.elements, ref.id) ?? [] : []))
    if ([element, ...holders].every(isShown)) take('elements', element.id)
  }
  if (land) for (const ref of refsOfSetting('ground', land)) if (ref.in === 'levels') take('levels', ref.id)
  if (shows.sections) for (const id of Object.keys(project.sections)) take('sections', id)
  if (shows.elevations) for (const id of Object.keys(project.elevations)) take('elevations', id)
  return numbered(copy, shows.views ? views : [])
}

/** What the architect says of the land, without its names. Its height above the sea tells where the building is: without the surroundings, everything is counted from level 0,00. */
function landOf(project: Project, ground: Ground, isPlaceShown: boolean): Ground {
  const land = unnamed(plain(project, ground))
  if (isPlaceShown) return land
  const zero = known(zeroOf(project.settings))
  const fromZero = ({ above, value }: LandHeight): LandHeight => ({ above: 'zero', value: above === 'zero' ? value : lower(value, zero) })
  return {
    outline: land.outline, digs: land.digs,
    marks: land.marks.map((mark) => ({ ...mark, height: fromZero(mark.height), ...(mark.kind === 'line' && mark.end && { end: fromZero(mark.end) }) })),
  }
}

/** The surroundings with what the architect changed of them. Of what is hidden, only that it is. */
const asShown = (around: Surroundings): Surroundings =>
  ({ ...around, corrections: Object.fromEntries(Object.entries(around.corrections).map(([id, change]) => [id, change.hidden ? { hidden: true } : change])) })

const lower = (value: Value, by: number | undefined): Value => (value.status === 'unknown' || by === undefined ? { status: 'unknown' } : { ...value, value: value.value - by })

/** The fields that hold an identifier, in every entry and in the land. */
const NAMING = new Set(['id', 'storey', 'level', 'wall', 'stair', 'assembly', 'finish', 'material', 'edge', 'floor', 'walls', 'ceiling'])

/** Identifiers are words that somebody chose, such as « chambre-de-jeanne ». Their order decides what is drawn first, so that it stays. */
function numbered(copy: Project, views: Views): Pick<Shared, 'project' | 'views'> {
  const roofs = Object.values(copy.elements).flatMap((element) => (element.type === 'roof' ? element.openings ?? [] : []))
  const { ground } = copy.settings
  const ids = new Set([...COLLECTIONS.flatMap((collection) => Object.keys(copy[collection])), ...[...roofs, ...ground?.marks ?? [], ...ground?.digs ?? []].map(({ id }) => id)])
  const sorted = [...ids].map((id) => ({ id })).sort(byId)
  const numbers = new Map(sorted.map(({ id }, n) => [id, `n${String(n).padStart(6, '0')}`]))
  const renamed = (data: unknown, key = ''): unknown => {
    if (typeof data === 'string') return NAMING.has(key) ? numbers.get(data) ?? '' : data
    if (Array.isArray(data)) return data.map((item) => renamed(item))
    return typeof data !== 'object' || data === null ? data : Object.fromEntries(Object.entries(data).map(([inside, item]) => [inside, renamed(item, inside)]))
  }
  const entries = COLLECTIONS.map((collection) => [collection, Object.fromEntries(Object.entries(copy[collection]).map(([id, entry]) => [numbers.get(id), renamed(entry)]))])
  return {
    project: { ...copy, settings: { ...copy.settings, ...(ground && { ground: renamed(ground) as Ground }) }, ...Object.fromEntries(entries) as Pick<Project, Collection> },
    views: views.map((view) => {
      const { display } = view as { display?: { storey?: Id | null } }
      return display?.storey ? { ...view as object, display: { ...display, storey: numbers.get(display.storey) ?? null } } : view
    }),
  }
}

/** Nothing of the title block: its lines and its logo say for whom the building is. */
function withoutBlock({ block: _, ...style }: NonNullable<Project['settings']['style']>) {
  return style
}

/** The fields that say which finish something has. */
const FINISHED = new Set(['finish', 'finishes', 'material', 'edge'])

const bare = <T>(data: T): T => without(data, (key) => FINISHED.has(key))

/** A name that the visitor would not see is a note of the architect. */
const UNNAMED = '–'

function nameless(collection: Collection, entry: object, shows: Shows): object {
  if (collection === 'assemblies') {
    const { layers, ...assembly } = entry as Project['assemblies'][Id]
    return { ...assembly, name: UNNAMED, layers: layers.map((layer) => ({ ...layer, name: UNNAMED })) }
  }
  if (collection === 'levels' && !shows.sections && !shows.elevations) return { ...entry, name: UNNAMED }
  if (collection !== 'elements') return entry
  const { name } = entry as Element
  const element = unnamed(entry as Element)
  if (element.type !== 'room') return element
  const { printedArea: _, ...room } = element
  return shows.rooms && name !== undefined ? { ...room, name } : room
}

/** Without its name, nor those of what it holds, such as the windows of a roof. */
const unnamed = <T>(data: T): T => without(data, (key) => key === 'name')

/** Without some fields, at any depth. */
function without<T>(data: T, isLeft: (key: string) => boolean): T {
  if (Array.isArray(data)) return data.map((item) => without(item, isLeft) as unknown) as T
  if (typeof data !== 'object' || data === null) return data
  return Object.fromEntries(Object.entries(data).filter(([key]) => !isLeft(key)).map(([key, item]) => [key, without(item, isLeft) as unknown])) as T
}

/** Every figure without where it comes from, and a global value replaced by its figure. What is unknown or to be confirmed still says so. */
function plain<T>(project: Project, data: T): T {
  if (Array.isArray(data)) return data.map((item) => plain(project, item) as unknown) as T
  if (typeof data !== 'object' || data === null) return data
  if ('global' in data) return plain(project, find(project.globals, data.global as Id)?.value ?? { status: 'unknown' }) as T
  if ('status' in data) {
    const { status, value } = data as { status: string; value?: number }
    if (status === 'unknown') return { status } as T
    // The format asks for an origin and a certainty: these ones say nothing.
    return { status, value, origin: { kind: 'architect' }, ...(status === 'proposed' && { certainty: 0 }) } as T
  }
  return Object.fromEntries(Object.entries(data).map(([key, item]) => [key, plain(project, item) as unknown])) as T
}
