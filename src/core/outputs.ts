import { distanceTo } from './geometry'
import { hash } from './hash'
import { sightOf } from './sight'
import type { Element, Height, Id, Opening, OutputId, Param, Project, Room, Wall } from './types'
import { byId, find, groupBy, heightOf, layersOf, resolve } from './values'

/**
 * Everything that can be calculated from the project, with a signature of the values it is made of.
 * An output has to be calculated again only when its signature changes.
 */
export function outputs(project: Project): Map<OutputId, string> {
  const elements = Object.values(project.elements).sort(byId)
  const storeys = Object.values(project.storeys).sort(byId)
  const { settings } = project
  const describe = describer(project, elements)
  const onStorey = groupBy(elements, (element) => element.storey)

  const bodies = new Map<Id, string>()
  for (const element of elements) {
    if (element.type !== 'opening' && element.type !== 'room') bodies.set(element.id, sign(describe.body(element)))
  }
  const rooms = new Map<Id, string>()
  const surroundings = new Map(storeys.map(({ id }) => [id, describe.surroundings(onStorey.get(id) ?? [])]))
  for (const element of elements) {
    if (element.type === 'room') rooms.set(element.id, sign([element.at, settings.areaRule, surroundings.get(element.storey)?.[element.use]]))
  }

  const result = new Map<OutputId, string>()
  for (const [id, signature] of bodies) result.set(`solid:${id}`, signature)
  for (const [id, signature] of rooms) result.set(`room:${id}`, signature)

  const stairs = elements.filter((element) => element.type === 'stair')
  const sheet = [settings.sheetFormat, settings.titleBlock]
  const sections = Object.values(project.sections).sort(byId)
  for (const storey of storeys) {
    const arriving = stairs.filter((stair) => stair.storey !== storey.id && stair.to.level === storey.level)
    const shown = [...(onStorey.get(storey.id) ?? []), ...arriving]
    result.set(`plan:${storey.id}`, sign([
      sheet, settings.scales.plan, resolve(project, settings.north), storey.name, heightOf(project, { level: storey.level }),
      shown.map((element) => (element.type === 'room' ? [element.name, element.use, rooms.get(element.id)] : bodies.get(element.id))),
      sections.map(({ name, from, to }) => [name, from, to]),
    ]))
  }

  const sight = sightOf(project)
  const levels = Object.values(project.levels).sort(byId).map((level) => [level.name, resolve(project, level.elevation)])
  const visible = (isShown: (element: Element) => boolean) =>
    elements.filter((element) => bodies.has(element.id) && isShown(element)).map((element) => bodies.get(element.id))
  for (const section of sections) {
    const { name, from, to } = section
    const shown = visible((element) => sight.inSection(element, section))
    result.set(`section:${section.id}`, sign([sheet, settings.scales.section, name, from, to, levels, shown]))
  }
  for (const elevation of Object.values(project.elevations).sort(byId)) {
    const shown = visible((element) => sight.inElevation(element, elevation))
    result.set(`elevation:${elevation.id}`, sign([sheet, settings.scales.elevation, elevation.name, elevation.towards, levels, shown]))
  }

  result.set('tables', sign([
    storeys.map(({ id, name, order }) => [id, name, order]),
    elements.map((element) => {
      if (element.type === 'room') return [element.name, element.storey, element.use, element.printedArea?.value, rooms.get(element.id)]
      return element.type === 'opening' ? [element.name, element.storey, element.wall, describe.opening(element)] : 0
    }).filter((row) => row !== 0),
  ]))
  return result
}

const INPUTS = [
  'settings', 'globals', 'levels', 'storeys', 'assemblies', 'finishes', 'elements', 'sections', 'elevations',
] as const satisfies ReadonlyArray<keyof Project>

/** The outputs that differ between two states of a project, including those that appeared or disappeared. */
export function differences(before: Project, after: Project): OutputId[] {
  if (INPUTS.every((part) => before[part] === after[part])) return []
  const [old, now] = [outputs(before), outputs(after)]
  const changed = [...now].filter(([id, signature]) => old.get(id) !== signature).map(([id]) => id)
  return [...changed, ...[...old.keys()].filter((id) => !now.has(id))]
}

const sign = (content: unknown) => hash(JSON.stringify(content))

function describer(project: Project, elements: Element[]) {
  const openings = groupBy(elements.filter((element): element is Opening => element.type === 'opening'), (opening) => opening.wall)
  const walls = groupBy(elements.filter((element): element is Wall => element.type === 'wall'), (wall) => wall.storey)
  const number = (param: Param) => resolve(project, param)
  const height = (value: Height) => heightOf(project, value)
  const finish = (id: Id | undefined) => {
    const found = id === undefined ? undefined : find(project.finishes, id)
    return found && [found.pattern, found.colour]
  }
  const layers = new Map(Object.values(project.assemblies).map((assembly) => [
    assembly.id, layersOf(project, assembly).map(({ role, thickness, material }) => [role, thickness, finish(material)]),
  ]))
  const thicknessOf = (wall: Wall) =>
    layersOf(project, find(project.assemblies, wall.assembly)).reduce((sum, layer) => sum + (layer.thickness ?? 0), 0)
  // Ends are cut against the walls around them. Beyond twice the greatest thickness, a wall cannot take part in that.
  const reaches = new Map([...walls].map(([storey, all]) => [storey, 2 * Math.max(...all.map(thicknessOf)) + 0.001]))
  const joined = (wall: Wall) => {
    const ends = [wall.path.points[0], wall.path.points.at(-1)].filter((end) => end !== undefined)
    const reach = reaches.get(wall.storey) ?? 0
    return (walls.get(wall.storey) ?? []).filter((other) => other !== wall && ends.some((end) => distanceTo(other.path, end) <= reach))
  }
  const footprint = (wall: Wall) => [wall.path, wall.line, layers.get(wall.assembly)?.map(([role, thickness]) => [role, thickness])]

  const opening = (o: Opening) =>
    [o.id, o.kind, number(o.position), number(o.width), number(o.sill), number(o.height), o.leaf, o.panels, finish(o.finish)]

  return {
    opening,

    body(e: Exclude<Element, Opening | Room>): unknown[] {
      switch (e.type) {
        case 'wall': return [
          e.type, e.path, e.line, e.external, layers.get(e.assembly), height(e.base), height(e.top), finish(e.finish),
          openings.get(e.id)?.map(opening), joined(e).map(footprint),
        ]
        case 'slab': return [e.type, e.outline, e.holes, layers.get(e.assembly), height(e.top)]
        case 'roof': return [
          e.type, e.outline, e.holes, layers.get(e.assembly), height(e.top),
          Object.entries(e.slopes).map(([side, slope]) => [side, number(slope)]),
        ]
        case 'stair': return [e.type, e.path, number(e.width), number(e.risers), height(e.from), height(e.to), number(e.thickness)]
        case 'pillar': return [e.type, e.outline, height(e.base), height(e.top), finish(e.finish)]
        case 'railing': return [e.type, e.path, height(e.base), number(e.height), e.style, finish(e.finish)]
        case 'lift': return [e.type, e.outline, height(e.base), height(e.top)]
        case 'footing': return [e.type, e.outline, height(e.top), number(e.depth)]
        case 'item': {
          const level = find(project.storeys, e.storey)?.level
          return [e.type, e.model, e.at, e.rotation, e.scale, e.colour, e.variant, level && height({ level })]
        }
      }
    },

    /** What can bound a room, among the elements of its storey. Openings and heights are left out because they do not change an area. */
    surroundings(near: Element[]): Record<Room['use'], string> {
      const inside = near.map((e) => (e.type === 'wall' ? footprint(e) : e.type === 'pillar' ? [e.type, e.outline] : 0))
      const outside = near.map((e) =>
        e.type === 'railing' ? [e.type, e.path] : e.type === 'slab' ? [e.type, e.outline, e.holes, height(e.top) ?? e.top] : 0)
      const shapes = (all: unknown[]) => all.filter((shape) => shape !== 0)
      return { interior: sign(shapes(inside)), terrace: sign([shapes(inside), shapes(outside)]) }
    },
  }
}
