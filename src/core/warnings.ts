import { RULES } from './check'
import { slantedLengths, uncertainLengths } from './contradictions'
import { uncertainFigure } from './found'
import { capital, elementName, entryName, fieldName, metres, of, quoted } from './french'
import { lengthOf } from './geometry'
import { COLLECTIONS, usersOf } from './links'
import { memo } from './memo'
import { sizesOf } from './opening'
import { contentsOf } from './shape'
import { flightsOf, goingOf } from './stairs'
import type { Collection, Element, Field, Height, Id, Opening, Project, Stair, Wall, Warning } from './types'
import { byId, clean, differ, groupBy, heightOf, resolve } from './values'
import { wantedValues } from './wanted'

/** Steps whose lengths differ by less than this feel the same, in metres. */
const SAME_STEP = 0.005

/** What cannot work together in the building. Nothing is corrected, and what is unknown is not judged. */
export function warnings(project: Project): Warning[] {
  const elements = Object.values(project.elements).sort(byId)
  const openings = groupBy(elements.filter((element) => element.type === 'opening'), (opening) => opening.wall)
  return [
    ...storeyOrder(project),
    ...uncertainLengths(project),
    ...slantedLengths(project),
    ...uncertainValues(project),
    ...elements.flatMap((element) => upsideDown(project, element)),
    ...elements.flatMap((element) => (element.type === 'stair' ? crampedLandings(project, element) : [])),
    ...elements.flatMap((element) => (element.type === 'wall' ? onWall(project, element, openings.get(element.id) ?? []) : [])),
    ...beyondLimits(project),
  ]
}

/** After a change, most walls and most entries are what they were: what was said of them still holds. */
const keptOnWall = memo<Wall, Warning[]>()
const keptExcess = memo<object, ReturnType<typeof excessOf>>()

const onWall = (project: Project, wall: Wall, openings: Opening[]): Warning[] =>
  keptOnWall(wall, [project.globals, project.levels, project.storeys, ...openings], () => openingsOnWall(project, wall, openings))

/** An older app let them be written, such as 16 m for a wall of 16 cm. */
function beyondLimits(project: Project): Warning[] {
  return COLLECTIONS.flatMap((collection) => Object.values<{ id: Id }>(project[collection]).flatMap((entry) => {
    const first = keptExcess(entry, [collection, project.globals], () => excessOf(project, collection, entry))
    return first ? [{ id: entry.id, first }] : []
  }).sort(byId).map(({ id, first }) => ({
    id: `limit:${collection}:${id}`,
    text: `${capital(entryName(project, collection, id))} dépasse les limites (${fieldName(first.at)}) : ${first.problem}.`,
    concerns: [id, ...usersOf(project, collection, id).map((user) => user.id)],
  })))
}

/** The first figure of an entry that goes too far: one of its own, or a value of the building that it follows. */
function excessOf(project: Project, collection: Collection, entry: { id: Id }): { at: Field; problem: string } | undefined {
  const { excesses: [own], values } = contentsOf(collection, entry)
  if (own) return own
  for (const { at, param, rule } of values) {
    const figure = 'global' in param ? resolve(project, param) : undefined
    const excess = figure === undefined ? undefined : RULES[rule].reach(figure)
    if (excess) return { at, problem: excess.problem }
  }
  return undefined
}

function uncertainValues(project: Project): Warning[] {
  return wantedValues(project).flatMap((wanted) => {
    const text = uncertainFigure(project, wanted)
    return text === undefined ? [] : [{ id: `uncertain:${wanted.id}`, text, concerns: wanted.places.flatMap((place) => ('in' in place ? [place.id] : [])) }]
  })
}

function storeyOrder(project: Project): Warning[] {
  const storeys = Object.values(project.storeys)
    .flatMap((storey) => {
      const height = heightOf(project, { level: storey.level })
      return height === undefined ? [] : [{ ...storey, height }]
    })
    .sort((a, b) => a.order - b.order || byId(a, b))
  return storeys.flatMap((upper, i) => {
    const lower = storeys[i - 1]
    if (!lower || lower.order === upper.order || upper.height > lower.height) return []
    return [{
      id: `order:${lower.id}:${upper.id}`,
      text: `L'étage ${quoted(upper.name)} est placé au-dessus de ${quoted(lower.name)}, mais son niveau (${metres(upper.height)}) n'est pas plus haut (${metres(lower.height)}).`,
      concerns: [lower.id, upper.id],
    }]
  })
}

function upsideDown(project: Project, element: Element): Warning[] {
  const check = (low: Height, high: Height, text: string): Warning[] => {
    const [bottom, top] = [heightOf(project, low), heightOf(project, high)]
    if (bottom === undefined || top === undefined || clean(top - bottom) > 0) return []
    return [{
      id: `upside-down:${element.id}`,
      text: `${capital(elementName(project, element))} ${text} (de ${metres(bottom)} à ${metres(top)}).`,
      concerns: [element.id],
    }]
  }
  switch (element.type) {
    case 'wall': case 'pillar': case 'lift': return check(element.base, element.top, "n'a pas de hauteur : son haut n'est pas au-dessus de son bas")
    case 'stair': return check(element.from, element.to, "n'arrive pas plus haut que son départ")
    default: return []
  }
}

/** Landings that leave no room for the steps around them, or that make them unequal. */
function crampedLandings(project: Project, stair: Stair): Warning[] {
  const warn = (kind: string, text: string): Warning => ({ id: `${kind}:${stair.id}`, text: `${capital(elementName(project, stair))} ${text}.`, concerns: [stair.id] })
  const shared = flightsOf(project, stair)
  if (!shared) return []
  if ('reason' in shared) return [warn('no-landing', `n'a pas la place de ses paliers : ${shared.reason}`)]
  const [gap] = shared.tight
  const goings = shared.flights.filter(({ risers }) => risers > 1).map(goingOf)
  const [least, most] = [Math.min(...goings), Math.max(...goings)]
  return [
    ...(gap === undefined ? [] : [warn('one-landing',
      `n'a pas la place d'une marche entre deux angles : il y reste ${metres(gap)}, pour un giron de ${metres(shared.going)}. Un seul palier les réunit`)]),
    ...(differ(least, most, SAME_STEP)
      ? [warn('unequal-steps', `n'a pas le même giron partout : ${metres(least)} et ${metres(most)}, à cause de la place de ses paliers`)] : []),
  ]
}

type Span = [from: number, to: number]

function openingsOnWall(project: Project, wall: Wall, openings: Opening[]): Warning[] {
  const length = lengthOf(wall.path)
  const [base, top] = [heightOf(project, wall.base), heightOf(project, wall.top)]
  const wallHeight = base === undefined || top === undefined ? undefined : top - base
  const wallName = elementName(project, wall)

  const found: Warning[] = []
  const warn = (kind: string, concerns: Id[], text: string) => found.push({ id: `${kind}:${concerns.join(':')}`, text: `${capital(text)}.`, concerns })

  const placed = openings.map((opening) => {
    const [position, width] = [resolve(project, opening.position), resolve(project, opening.width)]
    const { sill, height } = sizesOf(project, opening)
    const along: Span | undefined = position === undefined || width === undefined ? undefined : [position, position + width]
    const upwards: Span | undefined = sill === undefined || height === undefined ? undefined : [sill, sill + height]
    const name = elementName(project, opening)

    if (width !== undefined && isOver(width, length)) {
      warn('wider', [opening.id, wall.id], `${name} (${metres(width)}) est plus large que ${wallName} (${metres(length)})`)
    } else if (position !== undefined && isOver(0, position)) {
      warn('beyond', [opening.id, wall.id], `${name} commence ${metres(-position)} avant le début ${of(wallName)}`)
    } else if (along && isOver(along[1], length)) {
      warn('beyond', [opening.id, wall.id], `${name} dépasse la fin ${of(wallName)} de ${metres(along[1] - length)}`)
    } else if (position !== undefined && isOver(position, length)) {
      warn('beyond', [opening.id, wall.id], `${name} commence ${metres(position - length)} après la fin ${of(wallName)}`)
    }

    if (wallHeight !== undefined && wallHeight > 0 && upwards && isOver(upwards[1], wallHeight)) {
      warn('higher', [opening.id, wall.id], `${name} dépasse le haut ${of(wallName)} de ${metres(upwards[1] - wallHeight)}`)
    }
    if (sill !== undefined && isOver(0, sill)) {
      warn('lower', [opening.id, wall.id], `${name} descend ${metres(-sill)} sous le bas ${of(wallName)}`)
    }
    return { opening, along, upwards, name }
  })

  placed.forEach((a, i) => {
    for (const b of placed.slice(i + 1)) {
      if (!overlap(a.along, b.along) || !overlap(a.upwards, b.upwards)) continue
      warn('overlap', [a.opening.id, b.opening.id], `${a.name} et ${b.name} se chevauchent sur ${wallName}`)
    }
  })
  return found
}

/** Longer by more than a tenth of a millimetre: sums of decimal metres are not exact. */
const isOver = (a: number, b: number) => a - b > 1e-4

const overlap = (a: Span | undefined, b: Span | undefined) => !!a && !!b && isOver(a[1], b[0]) && isOver(b[1], a[0])
