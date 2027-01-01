import { quoted } from '../../core/french'
import { lengthOf as pathLength } from '../../core/geometry'
import { memo } from '../../core/memo'
import { RULES } from '../../core/needed'
import { pointAt } from '../../core/path'
import { resolve } from '../../core/values'
import type { Element, Id, Point, Project, Question } from '../../core/types'
import { find } from '../../core/values'
import type { RoomShape } from '../../plan'
import { contains } from '../../plan/polygon'
import { sideOf } from '../facade'
import { namedIn } from './elements'
import { lengthOf } from './facts'

export type Rooms = ReadonlyMap<Id, RoomShape>

/** Where a question is asked: a part of the whole building, or a room or a façade of a storey. */
export interface Place {
  key: string
  /** The storey, or « Tout le bâtiment ». */
  title: string
  /** The room, the façade or the subject. Empty for a whole storey. */
  name: string
  /** Places are gone through from the building to its storeys, and from one room to the next. */
  rank: readonly [storey: number, part: number]
}

const BUILDING = 'Tout le bâtiment'
const SUBJECTS = ['Niveaux', 'Valeurs communes', 'Compositions', 'Terrain', 'Surfaces', 'Plusieurs étages', 'Feuilles'] as const
const WALLS = 'Murs extérieurs'

const about = (subject: (typeof SUBJECTS)[number]): Place =>
  ({ key: `building/${subject}`, title: BUILDING, name: subject, rank: [-Infinity, SUBJECTS.indexOf(subject)] })

const AREAS = new Set<unknown>(['headroom', 'roomStep', ...Object.keys(RULES)])

/** Gives the place of any question of a project. */
export function placer(project: Project, rooms: Rooms): (question: Question) => Place {
  const storeys = Object.values(project.storeys).sort((a, b) => a.order - b.order)
  const all = Object.keys(project.elements)
  const views = Object.keys(project.elevations)

  const within = (storey: Id, name: string, part: number): Place => {
    const title = find(project.storeys, storey)?.name ?? storey
    return { key: `${storey}/${name}`, title, name, rank: [storeys.findIndex(({ id }) => id === storey), part] }
  }

  /** The room that holds an element, or the façade that shows it. One goes through the rooms in the order of the project, and then around the building. */
  const partOf = memo<Element, { name: string; part: number } | null>()
  const ownPart = (element: Element) => partOf(element, [], () => {
    const wall = element.type === 'opening' ? find(project.elements, element.wall) : element
    if (wall?.type === 'wall' && wall.external) {
      const side = sideOf(project, element)
      return { name: side === null ? WALLS : project.elevations[side]!.name, part: all.length + (side === null ? views.length : views.indexOf(side)) }
    }
    const at = placesOf(project, element)
    const room = [...rooms.values()].find(({ id, boundary }) => {
      const own = find(project.elements, id)
      return own?.storey === element.storey && (id === element.id || (boundary !== null && at.some((point) => contains(boundary, point))))
    })
    const named = room && find(project.elements, room.id)
    return named?.name ? { name: named.name, part: all.indexOf(named.id) } : null
  })

  return (question) => {
    const { kind, setting, concerns: [first] } = question
    if (setting) return about(AREAS.has(setting[0]) ? 'Surfaces' : 'Terrain')
    if (first?.in === 'levels') return about('Niveaux')
    if (first?.in === 'globals') return about('Valeurs communes')
    if (first?.in === 'assemblies') return about('Compositions')
    const elements = namedIn(project, question).flatMap((id) => find(project.elements, id) ?? [])
    const [one, ...others] = elements
    if (!one) return withoutElement(project, question, within)
    if (others.some(({ storey }) => storey !== one.storey)) return about('Plusieurs étages')
    if (kind === 'area') return within(one.storey, '', -1)
    const parts = elements.map(ownPart)
    const isShared = parts.every((part) => part?.name === parts[0]?.name)
    // What goes from a façade to a partition is looked at from the room.
    const part = isShared ? parts[0] : elements.length === 2 ? parts.filter((found) => found !== null).sort((a, b) => a.part - b.part)[0] : null
    return part ? within(one.storey, part.name, part.part) : within(one.storey, '', -1)
  }
}

/** Figures that are only on a sheet, and heights from one level to another. */
function withoutElement(project: Project, question: Question, within: (storey: Id, name: string, part: number) => Place): Place {
  if (lengthOf(project, question)) return about('Niveaux')
  const [dimension] = question.concerns.flatMap(({ in: collection, id }) => (collection === 'dimensions' ? find(project.dimensions, id) ?? [] : []))
  const sheet = dimension && find(project.sheets, dimension.sheet)
  if (dimension?.measures.kind === 'levels') return about('Niveaux')
  if (sheet?.shows.kind === 'plan') return within(sheet.shows.storey, '', -1)
  return sheet ? { ...about('Feuilles'), key: `building/sheet/${sheet.id}`, name: `Feuille ${quoted(sheet.name)}` } : about('Feuilles')
}

/** How far from the middle of a partition one looks for the rooms on each side of it, in metres. */
const BESIDE = 0.6

/** Points that tell in which room something is. */
function placesOf(project: Project, element: Element): Point[] {
  if ('at' in element) return [element.at]
  if ('outline' in element) {
    const { points } = element.outline
    return [[points.reduce((sum, [x]) => sum + x, 0) / points.length, points.reduce((sum, [, y]) => sum + y, 0) / points.length]]
  }
  const wall = element.type === 'opening' ? find(project.elements, element.wall) : element
  if (!wall || !('path' in wall)) return []
  const along = element.type === 'opening' ? (resolve(project, element.position) ?? 0) + (resolve(project, element.width) ?? 0) / 2 : pathLength(wall.path) / 2
  const { at: [x, y], direction: [dx, dy] } = pointAt(wall.path, along)
  return wall.type === 'wall' ? [[x - dy * BESIDE, y + dx * BESIDE], [x + dy * BESIDE, y - dx * BESIDE]] : [[x, y]]
}

/** As one says it: the room with its storey, and a subject of the whole building by itself. */
export const placeText = ({ title, name }: Place) => (title === BUILDING ? name : [title, name].filter(Boolean).join(' · '))
