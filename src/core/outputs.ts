import { contentOf, elementContent, finishOf, openingContent } from './content'
import { elementName } from './french'
import { hash } from './hash'
import { highestPoint } from './highest'
import { joinsOf, type Joins } from './joins'
import { landOf, standsInEarth } from './land'
import { lazy, memo } from './memo'
import { sizesOf } from './opening'
import { extentOf, isInSection, type Extent } from './sections'
import { sightOf, type Curtain, type Placed } from './sight'
import { ceilingsOf, edgesOf, encloses, floorUnder, outOf, solidOf, wallSolid, type Solid, type Upright } from './solids'
import { shaftOf } from './shaft'
import { arrivesOn, passesStorey, railingsOf } from './stairs'
import { belowSlopes, passingBy, storeysOf, type Passing } from './storeys'
import type { Accepted, Element, ElevationView, Height, Id, Item, Lift, OutputId, Point, Project, Roof, Slab, Storey, Wall } from './types'
import { byId, clean, find, groupBy, heightOf, known, layersOf, resolve } from './values'
import { wellsOver } from './wells'

/**
 * Everything that can be calculated from the project, with a signature of the values it is made of.
 * An output has to be calculated again only when its signature changes.
 */
export function outputs(project: Project): Map<OutputId, string> {
  const elements = Object.values(project.elements).sort(byId)
  const storeys = Object.values(project.storeys).sort(byId)
  const { settings } = project
  const passing = passingBy(project, elements)
  const { drawn, outlines } = describe(project, elements, passing)
  const onStorey = groupBy(elements, (element) => element.storey)
  const land = landOf(project)
  const stairs = elements.filter((element) => element.type === 'stair')
  const arrivingOn = (storey: Storey, own: readonly Element[]) => {
    const floors = own.filter((element) => element.type === 'slab')
    return stairs.filter((stair) => arrivesOn(project, stair, storey) || wellsOver(project, stair, storey, floors).length > 0 || passesStorey(project, stair, storey))
  }
  const near = new Map(storeys.map((storey): [Id, Near] => [storey.id, {
    own: onStorey.get(storey.id) ?? [], arriving: arrivingOn(storey, onStorey.get(storey.id) ?? []), ...passing(storey),
  }]))

  const rooms = new Map<Id, string>()
  const linings = new Map<Id, string>()
  const rules = [settings.areaRule, known(settings.headroom), known(settings.roomStep), settings.stairsInRooms]
  for (const storey of storeys) {
    const bounds = boundsOf(project, storey, near.get(storey.id)!, outlines, drawn)
    for (const element of near.get(storey.id)!.own) {
      if (element.type !== 'room') continue
      const around = [element.at, element.use, bounds[element.use === 'terrace' ? 'terrace' : 'interior']]
      rooms.set(element.id, sign([rules, around]))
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

  const sheet = [settings.sheetFormat, settings.titleBlock, settings.style]
  const sections = Object.values(project.sections).sort(byId)
  // A terrace leaves the walls around it outdoors, on every drawing that shows them.
  const terraces = elements.flatMap((element) => (element.type === 'room' && element.use === 'terrace' ? [[element.storey, element.at]] : []))
  const slabs = elements.filter((element) => element.type === 'slab').map((slab) => ({ slab, top: heightOf(project, slab.top) }))
  const highSills = sillsOf(project, elements)
  for (const storey of storeys) {
    const { own, arriving, through, slopes } = near.get(storey.id)!
    // A floor between the cut and the sill of a high window hides this window from the plan.
    const cut = (heightOf(project, { level: storey.level }) ?? Infinity) + (settings.planCut ?? 0)
    const sill = Math.max(...[...own, ...through].map(({ id }) => highSills.get(id) ?? -Infinity))
    const between = sill > cut ? slabs.flatMap(({ slab, top }) => (top !== undefined && top > cut && top <= sill + LEVEL ? [[slab.outline, slab.holes, top]] : [])) : []
    result.set(`plan:${storey.id}`, sign([
      sheet, settings.scales.plan, settings.planCut, resolve(project, settings.north), storey.name, heightOf(project, { level: storey.level }), land,
      [...own, ...arriving, ...railingsOf(elements, [...own, ...arriving]), ...through, ...slopes].map((element) => (element.type === 'room' ? [element.name, rooms.get(element.id)]
        : element.type === 'limit' ? elementContent(project, element) : drawn.get(element.id)?.signature)),
      aroundOf(project, storey, elements, onStorey, drawn),
      sections.map(({ name, from, to }) => [name, from, to]), terraces, between,
    ]))
  }

  const levels = Object.values(project.levels).sort(byId).map((level) => [level.name, resolve(project, level.elevation)])
  // The ridge of a sloped roof is not calculated here: what decides it stands beside the highest of the other parts.
  const sloped = elements.filter((element) => element.type === 'roof' && Object.keys(element.slopes).length > 0)
  const highest = [highestPoint(project, () => -Infinity), ...sloped.map(({ id }) => drawn.get(id)?.signature)]
  if (sloped.length > 0) {
    const above = elements.flatMap((element) => {
      if (element.type === 'wall') return [[outlines.get(element.id), heightOf(project, element.top), element.cap && elementContent(project, element)]]
      return element.type === 'roof' || element.type === 'slab' || element.type === 'pillar' ? [drawn.get(element.id)?.signature] : []
    })
    result.set('roof-plan', sign([sheet, settings.scales.plan, resolve(project, settings.north), sections.map(({ name, from, to }) => [name, from, to]), above]))
  }
  const isBuried = standsInEarth(project)
  const buried = land === undefined ? [] : elements.filter((element) => isBuried(element, drawn.get(element.id)?.body.low ?? Infinity))
  // Every section and façade names the parts in the earth that miss a value.
  const earth = [land, buried.filter((element) => isWaiting(project, element, drawn.get(element.id)!.body)).map((element) => elementName(project, element))]
  // Sections print the names of the rooms that they cross.
  const named = elements.flatMap((element) => (element.type === 'room' ? [[element.name, rooms.get(element.id)]] : []))
  const visible = (isShown: (id: Id, one: Drawn) => boolean) => [...drawn].flatMap(([id, one]) => (isShown(id, one) ? [one.signature] : []))
  for (const section of sections) {
    const shown = visible((_, { extent }) => isInSection(extent, section))
    result.set(`section:${section.id}`, sign([sheet, settings.scales.section, section.name, section.from, section.to, levels, highest, earth, named, shown]))
  }
  const curtains = curtainsOf(drawn)
  for (const elevation of Object.values(project.elevations).sort(byId)) {
    const isSeen = sightOf(elevation, curtains)
    const shown = visible((id, { body }) => isSeen(id, body))
    result.set(`elevation:${elevation.id}`, sign([sheet, settings.scales.elevation, elevation.name, elevation.towards, levels, highest, earth, terraces, shown]))
  }

  if (land !== undefined) {
    // The earth goes around a wall whatever is in it or on it.
    result.set('ground', sign([land, buried.map((element) =>
      (element.type === 'wall' ? [outlines.get(element.id), heightOf(project, element.base), heightOf(project, element.top)] : drawn.get(element.id)?.signature))]))
  }

  result.set('tables', sign([
    storeys.map(({ id, name, order }) => [id, name, order]),
    elements.flatMap((element): unknown[] => {
      if (element.type === 'room') return [[element.id, element.name, element.storey, element.use, element.printedArea?.value, rooms.get(element.id)]]
      if (element.type === 'opening') return [[element.name, element.storey, element.wall, openingContent(project, element)]]
      // Sills are told from the floor, and roofs have windows of their own.
      return element.type === 'slab' || (element.type === 'roof' && element.openings) ? [[element.storey, elementContent(project, element)]] : []
    }),
    storeys.map(({ level }) => heightOf(project, { level })), elements.flatMap((element) => (element.type === 'wall' ? [heightOf(project, element.base)] : [])),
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

/** Heights this close are the same, in metres. */
const LEVEL = 1e-3

/** For each wall with openings, the height of the highest sill among them. */
function sillsOf(project: Project, elements: readonly Element[]): Map<Id, number> {
  const highest = new Map<Id, number>()
  for (const element of elements) {
    const wall = element.type === 'opening' ? find(project.elements, element.wall) : undefined
    if (element.type !== 'opening' || wall?.type !== 'wall') continue
    const sill = (heightOf(project, wall.base) ?? Number.NaN) + (sizesOf(project, element).sill ?? Number.NaN)
    if (sill > (highest.get(wall.id) ?? -Infinity)) highest.set(wall.id, sill)
  }
  return highest
}

/** Whether a value is missing that says how much of the earth a part takes. */
function isWaiting(project: Project, element: Element, { low, high }: { low: number; high: number }): boolean {
  if (low === -Infinity || high === Infinity || (element.type === 'footing' && element.extent !== undefined)) return true
  return 'assembly' in element && layersOf(project, find(project.assemblies, element.assembly)).some(({ thickness }) => thickness === undefined)
}

const curtainsOf = (drawn: Map<Id, Drawn>) => [...drawn.values()].flatMap(({ curtain }) => curtain ?? [])

/** What a plan shows of the other storeys: the floors above, the roofs below, the lifts, and the holes left for stairs. */
function aroundOf(project: Project, storey: Storey, elements: Element[], onStorey: Map<Id, Element[]>, drawn: Map<Id, Drawn>): unknown[] {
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
    on(below).flatMap((element) => (element.type === 'roof' ? [drawn.get(element.id)?.signature] : [])),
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

/** What can be in the plan of a storey. */
interface Near extends Passing {
  own: Element[]
  /** The stairs of other storeys that end on it, or that rise under a hole of its floors. */
  arriving: Element[]
}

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

function describe(project: Project, elements: Element[], passing = passingBy(project, elements)): { drawn: Map<Id, Drawn>; outlines: Map<Id, string> } {
  const { globals, levels, storeys, assemblies, finishes } = project
  const shared = [globals, levels, storeys, assemblies, finishes]
  const openings = groupBy(elements.filter((element) => element.type === 'opening'), (opening) => opening.wall)
  const walls = groupBy(elements.filter((element) => element.type === 'wall'), (wall) => wall.storey)
  const joins = new Map([...walls].map(([id, own]) => {
    const storey = find(project.storeys, id)
    // They end against the walls that pass through their storey as well.
    const all = [...own, ...(storey ? passing(storey).through.filter((element) => element.type === 'wall') : [])]
    return [id, keptJoins(own[0]!, [...shared, ...all], () => joinsOf(project, all))]
  }))
  const all = elements.filter((element) => element.type === 'slab' || element.type === 'roof')
  const floors = all[0] ? keptFloors(all[0], all, () => all) : all
  let ceilings: ReturnType<typeof ceilingsOf> | undefined
  const ceilingOver = (at: Point, low: number) => (ceilings ??= ceilingsOf(project, floors))(at, low)

  const endOf = belowSlopes(project, elements)
  const drawn = new Map<Id, Drawn>()
  const outlines = new Map<Id, string>()
  for (const element of elements) {
    if (element.type === 'opening' || element.type === 'room' || element.type === 'limit') continue
    if (element.type !== 'wall') {
      const inputs = element.type === 'item' ? [...shared, floors]
        : element.type === 'railing' && element.stair !== undefined ? [...shared, find(project.elements, element.stair)] : shared
      drawn.set(element.id, keptOther(element, inputs, () => describeOther(project, element, ceilingOver)))
      continue
    }
    const { id } = element
    const join = joins.get(element.storey)!.get(element)!
    const own = openings.get(id) ?? []
    // The others fill their hole up to the faces of the wall.
    const felt = own.filter(({ kind, ledge }) => kind === 'void' || ledge)
    const inputs = [...shared, ...join.around.flatMap(({ walls, order }) => [...walls, ...order])]
    const outline = keptOutline(element, inputs, () => outlineOf(project, element, join))
    outlines.set(id, outline)
    const signature = keptSignature(element, [outline, ...inputs, ...own], () => sign([
      elementContent(project, element), own.map((opening) => openingContent(project, opening)), outline,
    ]))
    const end = endOf(element)
    drawn.set(id, { signature, ...keptWall(element, [...inputs, ...felt, end], () => {
      const { screens: whole, ...body } = wallSolid(project, element, join, felt)
      // A slope that ends it lower lets see what is behind.
      const screens = whole.flatMap((screen) => (screen.low < end ? [{ ...screen, high: Math.min(screen.high, end) }] : []))
      const { points, reach } = extentOf(project, element)
      return { extent: { points, reach: reach + outOf(project, element, felt) }, body, curtain: { id, screens } }
    }) })
  }
  return { drawn, outlines }
}

function describeOther(project: Project, element: Upright | Item, ceilingOver: (at: Point, low: number) => number): Drawn {
  const extent = extentOf(project, element)
  if (element.type !== 'item') {
    const curtain = element.type === 'slab' || element.type === 'roof' ? { id: element.id, screens: edgesOf(project, element) } : undefined
    const content = elementContent(project, element)
    return { signature: sign(element.type === 'lift' ? [content, shaftOf(project, element)] : content), extent, body: solidOf(project, element), curtain }
  }
  const low = floorUnder(project, element)
  const body = { at: element.at, low: low ?? -Infinity, high: low === undefined ? Infinity : ceilingOver(element.at, low) }
  return { signature: sign([elementContent(project, element), low]), extent, body }
}

/** Everything that decides the outline of a wall in plan. */
function outlineOf(project: Project, wall: Wall, { around }: Joins): string {
  const made = (assembly: Id) => layersOf(project, find(project.assemblies, assembly)).map(({ role, thickness }) => [role, thickness])
  const footprint = ({ path, line, assembly, upper }: Wall) =>
    [contentOf(project, path), line, made(assembly), upper && [heightOf(project, upper.from), upper.flush, made(upper.assembly)]]
  return sign([footprint(wall), around.map(({ walls, order }) => [walls.map(footprint), order])])
}

/** What can bound a room of a storey, or take a part of its area. Openings are left out because they do not change an area. */
function boundsOf(
  project: Project, { level }: Storey, { own, arriving, through, beside, slopes }: Near, outlines: Map<Id, string>, drawn: Map<Id, Drawn>,
): { interior: string; terrace: string } {
  const floor = heightOf(project, { level })
  // Only the differences count, so a higher storey changes nothing.
  const above = (top: Height) => {
    const height = heightOf(project, top)
    return height === undefined ? [top.level, top.offset && resolve(project, top.offset)] : clean(height - (floor ?? 0))
  }
  const voids = own.flatMap((e) => (e.type === 'room' && e.use === 'void' ? [e.at] : []))
  const inside = [...own, ...through, ...beside].flatMap((e): unknown[] => {
    switch (e.type) {
      case 'wall': return [outlines.get(e.id)]
      case 'pillar': return [[e.type, contentOf(project, e.outline)]]
      case 'limit': return [elementContent(project, e)]
      // The hole of a void is not a part of the rooms beside it.
      case 'slab': return [[e.type, contentOf(project, e.outline), contentOf(project, e.holes), above(e.top), ...e.holes.filter((hole) => voids.some((at) => encloses(hole, at)))]]
      default: return []
    }
  })
  const climbing = project.settings.stairsInRooms === false ? [...own.filter(({ type }) => type === 'stair'), ...arriving] : []
  // A floor between a room and a slope hides it, whatever storey carries this floor.
  const hiding = slopes.length === 0 ? [] : Object.values(project.elements).filter(({ type }) => type === 'slab' || type === 'roof')
  const interior = [inside, [...climbing, ...slopes, ...hiding].map(({ id }) => drawn.get(id)?.signature)]
  const railings = own.flatMap((e) => (e.type === 'railing' ? [contentOf(project, e.path)] : []))
  return { interior: sign(interior), terrace: sign([interior, railings]) }
}
