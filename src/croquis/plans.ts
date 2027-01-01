import type { Id, Point } from '../core/types'
import type { Spot } from '../draw/types'
import { area, projectRooms } from '../plan'
import { boxOf, contains, type Box } from '../plan/polygon'
import { elementsOf } from '../plan/walls'
import { footprintsOf } from './envelope'
import { arrow, scaleBar } from './figures'
import { drawFloor } from './floor'
import { write, writtenWidth } from './lettering'
import { createPad, type Pad } from './pad'
import { placeOf } from './places'
import { roleOf } from './serving'
import { FIELD, HEAD, scaleFor, type Fact, type Sketch } from './sketch'
import { entrancesOf, roomName, type FloorOf, type Subject } from './subject'
import type { Target } from './types'

/** The storeys stand in a table, in millimetres. Each has its name below it. */
const TABLE = { left: 12, right: 306, bottom: 8, top: FIELD.height - HEAD - 12, air: 14, name: 13 }
const LEVEL = 4
/** Size of the legend. */
const LEGEND = { width: 84, height: 30 }

interface Sheet {
  floor: FloorOf
  onPaper(point: Point): Spot
  /** Bottom left. */
  corner: Spot
}

/** Every storey at the same scale: what serves and what is served, and how one goes through. */
export function plansSketch(subject: Subject): Sketch {
  const { hand, project, storeys } = subject
  const pad = createPad(hand)
  const shown = storeys.filter(({ storey }) => elementsOf(project, storey.id, 'wall').length > 0)
  const whole = boxOf(footprintsOf(subject).whole.flatMap(({ outer }) => outer))
  if (shown.length === 0 || whole.minX === Infinity) return { pad, facts: [], targets: [], spotOf: () => null, missing: ['Plans non dessinés : aucun mur complet.'] }

  const size: Spot = [whole.maxX - whole.minX, whole.maxY - whole.minY]
  const { columns, scale } = tableFor(shown.length, size)
  const [width, height] = [size[0] * scale + TABLE.air, size[1] * scale + TABLE.name + TABLE.air]
  const rows = Math.ceil(shown.length / columns)
  const [left, top] = [(TABLE.left + TABLE.right - columns * width + TABLE.air) / 2, (TABLE.bottom + TABLE.top + rows * height - TABLE.air) / 2]
  const cornerOf = (i: number): Spot => [left + (i % columns) * width, top - Math.floor(i / columns) * height - size[1] * scale]
  const sheets = shown.map((floor, i): Sheet => {
    const corner = cornerOf(i)
    return { floor, corner, onPaper: ([x, y]) => [corner[0] + (x - whole.minX) * scale, corner[1] + (y - whole.minY) * scale] }
  })

  const facts: Fact[] = []
  const unreached: Id[] = []
  const areas = projectRooms(project)
  for (const { floor, corner, onPaper } of sheets) {
    pad.from(onPaper([0, 0]))
    unreached.push(...drawFloor(pad, subject, floor, onPaper))
    const own = [...floor.rooms.keys()].filter((id) => isIndoors(subject, id)).map((id) => areas.get(id)?.area ?? null)
    const total = own.length > 0 && own.every((one) => one !== null) ? own.reduce((sum, one) => sum + one, 0) : null
    const text = total === null ? '' : `${Math.round(total)} m² de pièces`
    const wide = writtenWidth(floor.storey.name, LEVEL) + 5 + writtenWidth(text, 2.9)
    const isLeft = before(subject, floor, whole).every((point) => onPaper(point)[0] > corner[0] + wide + 4)
    const x = isLeft ? corner[0] : corner[0] + size[0] * scale - wide
    write(pad, [floor.storey.name], [x, corner[1] - 7.5], { size: LEVEL, wide: 1.2 })
    if (text) facts.push({ id: `area.${floor.storey.id}`, text, on: {}, spot: null, under: [x + writtenWidth(floor.storey.name, LEVEL) + 5, corner[1] - 4.5] })
  }

  const roles = sheets.flatMap(({ floor }) => [...floor.rooms].filter(([id]) => isIndoors(subject, id)).map(([id, boundary]) => ({ id, role: roleOf(subject, id), area: area(boundary) })))
  const unsaid = roles.filter(({ role }) => role === 'unknown').map(({ id }) => roomName(project, id) ?? 'une pièce sans nom')
  const sum = (list: typeof roles) => list.reduce((total, one) => total + one.area, 0)
  if (roles.length > 0 && unsaid.length === 0) facts.unshift({ id: 'serving', text: `Espaces servants : ${Math.round((100 * sum(roles.filter(({ role }) => role === 'serving'))) / sum(roles))} % des pièces`, on: {}, spot: null })

  const isFree = shown.length % columns > 0
  const corner = cornerOf(columns * rows - 1)
  legend(pad, isFree ? [corner[0] + (size[0] * scale - LEGEND.width) / 2, corner[1] + (size[1] * scale - LEGEND.height) / 2] : [FIELD.width - LEGEND.width, FIELD.height - LEGEND.height], scale)

  return {
    pad, facts, targets: sheets.flatMap((sheet) => targetsOn(subject, sheet)),
    spotOf: (on) => {
      const place = placeOf(subject, on)
      if (!place) return null
      const storey = on.element ? project.elements[on.element]?.storey : undefined
      const under = sheets.filter(({ floor }) => floor.level <= place[2] + 0.01)
      const sheet = sheets.find(({ floor }) => floor.storey.id === storey) ?? under.findLast(({ floor }) => [...floor.rooms.values()].some((room) => contains(room, [place[0], place[1]]))) ?? under.at(-1) ?? sheets[0]!
      return sheet.onPaper([place[0], place[1]])
    },
    missing: [
      ...(unsaid.length > 0 ? [`Servant ou servi ? Le nom ne le dit pas : ${[...new Set(unsaid)].join(', ')}.`] : []),
      ...(unreached.length > 0 ? [`Aucune porte ne mène à : ${unreached.map((id) => roomName(project, id) ?? 'une pièce sans nom').join(', ')}. Parcours non dessiné.`] : []),
      ...Object.values(project.storeys).filter(({ id }) => !storeys.some(({ storey }) => storey.id === id)).map(({ name }) => `${name} : niveau inconnu, plan non dessiné.`),
    ],
  }
}

const isIndoors = ({ project }: Subject, id: Id) => {
  const room = project.elements[id]
  return room?.type === 'room' && room.use === 'interior'
}

/** What stands in front of a storey, below it on the paper: the ways in and the pillars of a porch. */
const before = (subject: Subject, { storey }: FloorOf, { minY }: Box): Point[] => [
  ...entrancesOf(subject).filter(({ opening }) => opening.storey === storey.id).map(({ at }): Point => [at[0], at[1]]),
  ...elementsOf(subject.project, storey.id, 'pillar').map(({ outline }) => outline.points[0]!).filter(([, y]) => y < minY),
]

/** The number of columns that leaves the largest drawings. */
function tableFor(count: number, size: Spot): { columns: number; scale: number } {
  return Array.from({ length: count }, (_, i) => {
    const columns = i + 1
    const rows = Math.ceil(count / columns)
    const place: Spot = [(TABLE.right - TABLE.left - (columns - 1) * TABLE.air) / columns, (TABLE.top - TABLE.bottom - (rows - 1) * TABLE.air) / rows - TABLE.name]
    return { columns, scale: scaleFor(size, place) }
  }).reduce((best, one) => (one.scale > best.scale ? one : best))
}

function targetsOn(subject: Subject, { floor, onPaper }: Sheet): Target[] {
  const { project } = subject
  const rooms = [...floor.rooms.keys()].flatMap((id): Target[] => {
    const room = project.elements[id]
    return room?.type === 'room' ? [{ on: { element: id, at: [room.at[0], room.at[1], floor.level] }, spot: onPaper(room.at) }] : []
  })
  const others = [...elementsOf(project, floor.storey.id, 'wall'), ...elementsOf(project, floor.storey.id, 'opening'), ...elementsOf(project, floor.storey.id, 'stair')]
  return [...rooms, ...others.flatMap(({ id }): Target[] => {
    const at = placeOf(subject, { element: id })
    return at ? [{ on: { element: id, at }, spot: onPaper([at[0], at[1]]) }] : []
  })]
}

/** What the tint and the arrows mean, and the scale. */
function legend(pad: Pad, [x, y]: Spot, scale: number) {
  pad.from([x, y])
  const top = y + LEGEND.height - 8
  const box: Spot[] = [[x, top], [x + 9, top], [x + 9, top + 5], [x, top + 5]]
  pad.tone([box], 'idea', { angle: 45, strength: 0.75 })
  pad.path(box, 'thin', { isClosed: true })
  write(pad, ['Servant'], [x + 12, top + 1.3], { size: 2.6 })
  arrow(pad, [[x + 38, top + 1.6], [x + 43, top + 3.4], [x + 49, top + 2.6]], { weight: 'edge', head: 3.2 })
  write(pad, ['Parcours'], [x + 52, top + 1.3], { size: 2.6 })
  scaleBar(pad, [x, y + 6], scale)
}
