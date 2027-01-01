import { hash } from './hash'
import { highestPoint } from './highest'
import { joinsOf, type Joins } from './joins'
import { lazy, memo } from './memo'
import { roofContent } from './roof'
import { extentOf, isInSection, type Extent } from './sections'
import { sightOf, type Curtain, type Placed } from './sight'
import { ceilingsOf, edgesOf, solidOf, wallSolid, type Solid, type Upright } from './solids'
import { storeysOf } from './storeys'
import type { Accepted, Element, ElevationView, Height, Id, Item, Lift, Opening, OutputId, Param, Point, Project, Roof, Slab, Storey, Wall } from './types'
import { byId, find, groupBy, heightOf, layersOf, resolve } from './values'

/**
 * Everything that can be calculated from the project, with a signature of the values it is made of.
 * An output has to be calculated again only when its signature changes.
 */
export function outputs(project: Project): Map<OutputId, string> {
  const elements = Object.values(project.elements).sort(byId)
  const storeys = Object.values(project.storeys).sort(byId)
  const { settings } = project
  const { drawn, outlines } = describe(project, elements)
  const onStorey = groupBy(elements, (element) => element.storey)

  const rooms = new Map<Id, string>()
  const linings = new Map<Id, string>()
  for (const near of onStorey.values()) {
    const bounds = boundsOf(project, near, outlines)
    for (const element of near) {
      if (element.type !== 'room') continue
      const around = [element.at, bounds[element.use]]
      rooms.set(element.id, sign([settings.areaRule, around]))
      const { floor, walls, ceiling } = element.finishes ?? {}
      const looks = [floor, walls, ceiling].map((finish) => finishOf(project, finish) ?? null)
      // The openings and the floors around it are left to those who make the linings.
      if (looks.some((look) => look !== null)) linings.set(element.id, sign([around, looks]))
    }
  }

  const result = new Map<OutputId, string>()
  for (const [id, { signature }] of drawn) result.set(`solid:${id}`, signature)
  for (const [id, signature] of linings) result.set(`solid:${id}`, signature)
  for (const [id, signature] of rooms) result.set(`room:${id}`, signature)

  const stairs = elements.filter((element) => element.type === 'stair')
  const sheet = [settings.sheetFormat, settings.titleBlock, settings.style]
  const sections = Object.values(project.sections).sort(byId)
  for (const storey of storeys) {
    const height = heightOf(project, { level: storey.level })
    const arriving = stairs.filter((stair) => stair.storey !== storey.id
      && (stair.to.level === storey.level || (height !== undefined && Math.abs((heightOf(project, stair.to) ?? Infinity) - height) < 0.01)))
    const shown = [...(onStorey.get(storey.id) ?? []), ...arriving]
    result.set(`plan:${storey.id}`, sign([
      sheet, settings.scales.plan, settings.planCut, resolve(project, settings.north), storey.name, height,
      shown.map((element) => (element.type === 'room' ? [element.name, element.use, rooms.get(element.id)] : drawn.get(element.id)?.signature)),
      aroundOf(project, storey, elements, onStorey),
      sections.map(({ name, from, to }) => [name, from, to]),
    ]))
  }

  const levels = Object.values(project.levels).sort(byId).map((level) => [level.name, resolve(project, level.elevation)])
  const highest = highestPoint(project)
  // Sections print the names of the rooms that they cross.
  const named = elements.flatMap((element) => (element.type === 'room' ? [[element.name, rooms.get(element.id)]] : []))
  const visible = (isShown: (id: Id, one: Drawn) => boolean) => [...drawn].flatMap(([id, one]) => (isShown(id, one) ? [one.signature] : []))
  for (const section of sections) {
    const shown = visible((_, { extent }) => isInSection(extent, section))
    result.set(`section:${section.id}`, sign([sheet, settings.scales.section, section.name, section.from, section.to, levels, highest, named, shown]))
  }
  const curtains = curtainsOf(drawn)
  for (const elevation of Object.values(project.elevations).sort(byId)) {
    const isSeen = sightOf(elevation, curtains)
    const shown = visible((id, { body }) => isSeen(id, body))
    result.set(`elevation:${elevation.id}`, sign([sheet, settings.scales.elevation, elevation.name, elevation.towards, levels, highest, shown]))
  }

  result.set('tables', sign([
    storeys.map(({ id, name, order }) => [id, name, order]),
    elements.flatMap((element): unknown[] => {
      if (element.type === 'room') return [[element.id, element.name, element.storey, element.use, element.printedArea?.value, rooms.get(element.id)]]
      return element.type === 'opening' ? [[element.name, element.storey, element.wall, openingOf(project, element)]] : []
    }),
  ]))
  return result
}

/** Whether a façade can show an element, as decided for `outputs`: what it says about hidden elements would go out of date. */
export function seenFrom(project: Project, elevation: ElevationView): (id: Id) => boolean {
  const { drawn } = describe(project, Object.values(project.elements).sort(byId))
  const isSeen = sightOf(elevation, curtainsOf(drawn))
  return (id) => {
    const body = drawn.get(id)?.body
    return body !== undefined && isSeen(id, body)
  }
}

const curtainsOf = (drawn: Map<Id, Drawn>) => [...drawn.values()].flatMap(({ curtain }) => curtain ?? [])

/** What a plan shows of the other storeys: the floors above, the roofs below, the lifts, and the holes left for stairs. */
function aroundOf(project: Project, storey: Storey, elements: Element[], onStorey: Map<Id, Element[]>): unknown[] {
  const sorted = storeysOf(project)
  const above = sorted.find(({ order }) => order > storey.order)
  const below = sorted.findLast(({ order }) => order < storey.order)
  const on = (one: Storey | undefined) => (one ? (onStorey.get(one.id) ?? []) : [])
  const floor = heightOf(project, { level: storey.level })
  const cut = floor === undefined || project.settings.planCut === null ? undefined : floor + project.settings.planCut
  /** Whether the lift goes through the plan. Undefined when it cannot be told. */
  const passes = ({ base, top }: Lift) => {
    const [low, high] = [heightOf(project, base), heightOf(project, top)]
    if (cut === undefined) return undefined
    if ((low !== undefined && low > cut) || (high !== undefined && high <= cut)) return false
    return low === undefined || high === undefined ? undefined : true
  }
  return [
    on(above).flatMap((element) => (element.type === 'slab' ? [[element.outline, element.holes]] : [])),
    on(below).flatMap((element) => (element.type === 'roof' ? [[element.outline, element.holes, heightOf(project, element.top)]] : [])),
    elements.flatMap((element) => {
      if (element.type === 'lift') return [[element.outline, passes(element) ?? null]]
      return element.type === 'stair' ? [element.path] : []
    }),
  ]
}

const INPUTS = [
  'settings', 'globals', 'levels', 'storeys', 'assemblies', 'finishes', 'elements', 'sections', 'elevations',
] as const satisfies ReadonlyArray<keyof Project>

/** A change that was accepted. What it changes is only looked for when someone asks: it takes longer than the change itself. */
export function accepted(before: Project, project: Project): Accepted {
  const changed = lazy(() => differences(before, project))
  return { ok: true, project, get changed() { return changed() } }
}

/** The outputs that differ between two states of a project, including those that appeared or disappeared. */
export function differences(before: Project, after: Project): OutputId[] {
  if (INPUTS.every((part) => before[part] === after[part])) return []
  const [old, now] = [keptOutputs(before), keptOutputs(after)]
  const changed = [...now].filter(([id, signature]) => old.get(id) !== signature).map(([id]) => id)
  return [...changed, ...[...old.keys()].filter((id) => !now.has(id))]
}

const kept = new WeakMap<Project, Map<OutputId, string>>()

/** The state after one change is the state before the next one. Projects are never modified in place, so it is kept. */
function keptOutputs(project: Project): Map<OutputId, string> {
  const result = kept.get(project) ?? outputs(project)
  kept.set(project, result)
  return result
}

const sign = (content: unknown) => hash(JSON.stringify(content))

/** What the drawings need to know about one element. */
interface Drawn {
  signature: string
  extent: Extent
  body: Solid | Placed
  curtain?: Curtain
}

// Most elements are the same before and after a change, so what was worked out for them is used again.
const keptJoins = memo<Wall, Map<Wall, Joins>>()
const keptFloors = memo<Slab | Roof, Array<Slab | Roof>>()
const keptOutline = memo<Wall, string>()
const keptWall = memo<Wall, Omit<Drawn, 'signature'>>()
const keptSignature = memo<Wall, string>()
const keptOther = memo<Element, Drawn>()

function describe(project: Project, elements: Element[]): { drawn: Map<Id, Drawn>; outlines: Map<Id, string> } {
  const { globals, levels, storeys, assemblies, finishes } = project
  const shared = [globals, levels, storeys, assemblies, finishes]
  const openings = groupBy(elements.filter((element) => element.type === 'opening'), (opening) => opening.wall)
  const walls = groupBy(elements.filter((element) => element.type === 'wall'), (wall) => wall.storey)
  const joins = new Map([...walls].map(([storey, all]) => [storey, keptJoins(all[0]!, [...shared, ...all], () => joinsOf(project, all))]))
  const all = elements.filter((element) => element.type === 'slab' || element.type === 'roof')
  const floors = all[0] ? keptFloors(all[0], all, () => all) : all
  let ceilings: ReturnType<typeof ceilingsOf> | undefined
  const ceilingOver = (at: Point, low: number) => (ceilings ??= ceilingsOf(project, floors))(at, low)

  const drawn = new Map<Id, Drawn>()
  const outlines = new Map<Id, string>()
  for (const element of elements) {
    if (element.type === 'opening' || element.type === 'room') continue
    if (element.type !== 'wall') {
      const inputs = element.type === 'item' ? [...shared, floors] : shared
      drawn.set(element.id, keptOther(element, inputs, () => describeOther(project, element, ceilingOver)))
      continue
    }
    const { id } = element
    const join = joins.get(element.storey)!.get(element)!
    const own = openings.get(id) ?? []
    const voids = own.filter(({ kind }) => kind === 'void')
    const inputs = [...shared, ...join.around.flatMap(({ walls, order }) => [...walls, ...order])]
    const outline = keptOutline(element, inputs, () => outlineOf(project, element, join))
    outlines.set(id, outline)
    const signature = keptSignature(element, [outline, ...inputs, ...own], () => sign([
      element.type, element.external, layersIn(project, element), heightOf(project, element.base), heightOf(project, element.top),
      finishOf(project, element.finish), own.map((opening) => openingOf(project, opening)), outline,
    ]))
    drawn.set(id, { signature, ...keptWall(element, [...inputs, ...voids], () => {
      const { screens, ...body } = wallSolid(project, element, join, voids)
      return { extent: extentOf(project, element), body, curtain: { id, screens } }
    }) })
  }
  return { drawn, outlines }
}

function describeOther(project: Project, element: Upright | Item, ceilingOver: (at: Point, low: number) => number): Drawn {
  const signature = sign(contentOf(project, element))
  const extent = extentOf(project, element)
  if (element.type !== 'item') {
    const curtain = element.type === 'slab' || element.type === 'roof' ? { id: element.id, screens: edgesOf(project, element) } : undefined
    return { signature, extent, body: solidOf(project, element), curtain }
  }
  const low = floorUnder(project, element)
  return { signature, extent, body: { at: element.at, low: low ?? -Infinity, high: low === undefined ? Infinity : ceilingOver(element.at, low) } }
}

function floorUnder(project: Project, item: Item): number | undefined {
  const level = find(project.storeys, item.storey)?.level
  return level === undefined ? undefined : heightOf(project, { level })
}

const finishOf = (project: Project, id: Id | undefined) => {
  const found = id === undefined ? undefined : find(project.finishes, id)
  return found && [found.pattern, found.colour]
}

const layersIn = (project: Project, { assembly }: Wall | Slab | Roof) =>
  layersOf(project, find(project.assemblies, assembly)).map(({ role, thickness, material }) => [role, thickness, finishOf(project, material)])

function openingOf(project: Project, o: Opening): unknown[] {
  const number = (param: Param) => resolve(project, param)
  return [o.id, o.kind, number(o.position), number(o.width), number(o.sill), number(o.height), o.leaf, o.panels, finishOf(project, o.finish)]
}

/** Everything that decides the outline of a wall in plan. */
function outlineOf(project: Project, wall: Wall, { around }: Joins): string {
  const footprint = (one: Wall) => [
    one.path, one.line, layersOf(project, find(project.assemblies, one.assembly)).map(({ role, thickness }) => [role, thickness]),
  ]
  return sign([footprint(wall), around.map(({ walls, order }) => [walls.map(footprint), order])])
}

function contentOf(project: Project, e: Upright | Item): unknown[] {
  const number = (param: Param) => resolve(project, param)
  const height = (value: Height) => heightOf(project, value)
  switch (e.type) {
    case 'slab': return [e.type, e.outline, e.holes, layersIn(project, e), height(e.top)]
    case 'roof': return [
      e.type, e.outline, e.holes, layersIn(project, e), height(e.top), Object.entries(e.slopes).map(([side, slope]) => [side, number(slope)]),
      ...roofContent(e, number, (finish) => finishOf(project, finish)),
    ]
    case 'stair': return [
      e.type, e.path, number(e.width), number(e.risers), height(e.from), height(e.to), number(e.thickness), ...(e.corners === 'landing' ? [e.corners] : []),
    ]
    case 'pillar': return [e.type, e.outline, height(e.base), height(e.top), finishOf(project, e.finish)]
    case 'railing': return [e.type, e.path, height(e.base), number(e.height), e.style, finishOf(project, e.finish)]
    case 'lift': return [e.type, e.outline, height(e.base), height(e.top)]
    case 'footing': return [e.type, e.outline, height(e.top), number(e.depth)]
    case 'item': return [e.type, e.model, e.at, e.rotation, e.scale, e.colour, e.variant, floorUnder(project, e)]
  }
}

/** What can bound a room, among the elements of its storey. Openings are left out because they do not change an area. */
function boundsOf(project: Project, near: Element[], outlines: Map<Id, string>): { interior: string; terrace: string } {
  const inside = near.flatMap((e): unknown[] => (e.type === 'wall' ? [outlines.get(e.id)] : e.type === 'pillar' ? [[e.type, e.outline]] : []))
  const floors = near.flatMap((e): unknown[] => (e.type === 'slab' ? [[e.type, e.outline, e.holes]] : []))
  const isPierced = near.some((e) => e.type === 'slab' && e.holes.length > 0)
  const outside = near.flatMap((e): unknown[] =>
    e.type === 'railing' ? [[e.type, e.path]] : e.type === 'slab' ? [[e.type, e.outline, e.holes, heightOf(project, e.top) ?? e.top]] : [])
  return { interior: sign([inside, isPierced ? floors : []]), terrace: sign([inside, outside]) }
}
