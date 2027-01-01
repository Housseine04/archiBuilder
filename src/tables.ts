import type { Id, Project, Room } from './core/types'
import { find, inHundredths } from './core/values'
import { openingLines } from './openings-table'
import { projectRooms } from './plan'

/** Null is a value that is not known yet. An empty text means that there is nothing to say. */
export type Cell = string | number | null

export interface Table {
  /** In French, ready to display. */
  headings: string[]
  /** `of` is the element that the row describes, when several rows describe one: a roof has the windows of its slopes. */
  rows: Array<{ id: Id; of?: Id; cells: Cell[] }>
}

const USES: Record<Room['use'], string> = { interior: 'Intérieur', terrace: 'Terrasse', void: 'Vide' }

/** The rooms and the openings of the building, storey by storey. */
export function tables(project: Project): { rooms: Table; openings: Table } {
  const shapes = projectRooms(project)
  const order = inReadingOrder(project)
  const storeyOf = ({ storey }: { storey: Id }) => find(project.storeys, storey)?.name ?? ''

  return {
    rooms: {
      headings: ['Étage', 'Pièce', 'Usage', 'Surface (m²)', 'Surface écrite (m²)'],
      rows: Object.values(project.elements).filter((element): element is Room => element.type === 'room').sort(order).map((room) => ({
        id: room.id,
        cells: [
          storeyOf(room), room.name ?? '', USES[room.use],
          room.use === 'void' ? '' : areaOf(shapes.get(room.id)?.area), room.printedArea?.value ?? '',
        ],
      })),
    },
    openings: {
      headings: ['Étage', 'Repère', 'Type', 'Largeur (m)', 'Hauteur (m)', 'Allège (m)'],
      rows: openingLines(project).sort(order).map((line) => ({
        id: line.id, ...(line.of !== line.id && { of: line.of }), cells: [storeyOf(line), line.name, line.type, line.width, line.height, line.sill],
      })),
    },
  }
}

const areaOf = (value: number | null | undefined) => (value === null || value === undefined ? null : inHundredths(value))

interface Listed {
  id: Id
  storey: Id
  name?: string
}

/** By storey, then by name: F0.2 comes before F0.10. */
function inReadingOrder(project: Project): (a: Listed, b: Listed) => number {
  const names = new Intl.Collator('fr', { numeric: true })
  const order = ({ storey }: Listed) => find(project.storeys, storey)?.order ?? 0
  return (a, b) => order(a) - order(b) || names.compare(a.name ?? '', b.name ?? '') || (a.id < b.id ? -1 : 1)
}
