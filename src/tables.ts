import { capital, nounOf } from './core/french'
import type { Element, Id, Opening, Param, Project, Room } from './core/types'
import { clean, find, inHundredths, resolve } from './core/values'
import { projectRooms } from './plan'

/** Null is a value that is not known yet. An empty text means that there is nothing to say. */
export type Cell = string | number | null

export interface Table {
  /** In French, ready to display. */
  headings: string[]
  /** `id` is the element that the row describes. */
  rows: Array<{ id: Id; cells: Cell[] }>
}

/** The rooms and the openings of the building, storey by storey. */
export function tables(project: Project): { rooms: Table; openings: Table } {
  const shapes = projectRooms(project)
  const elements = Object.values(project.elements).sort(inReadingOrder(project))
  const storeyOf = ({ storey }: Element) => find(project.storeys, storey)?.name ?? ''
  const metresOf = (param: Param) => rounded(resolve(project, param))

  return {
    rooms: {
      headings: ['Étage', 'Pièce', 'Usage', 'Surface (m²)', 'Surface écrite (m²)'],
      rows: elements.filter((element): element is Room => element.type === 'room').map((room) => ({
        id: room.id,
        cells: [
          storeyOf(room), room.name ?? '', room.use === 'terrace' ? 'Terrasse' : 'Intérieur',
          areaOf(shapes.get(room.id)?.area), room.printedArea?.value ?? '',
        ],
      })),
    },
    openings: {
      headings: ['Étage', 'Repère', 'Type', 'Largeur (m)', 'Hauteur (m)', 'Allège (m)'],
      rows: elements.filter((element): element is Opening => element.type === 'opening').map((opening) => ({
        id: opening.id,
        cells: [
          storeyOf(opening), opening.name ?? '', capital(nounOf(opening).one),
          metresOf(opening.width), metresOf(opening.height), metresOf(opening.sill),
        ],
      })),
    },
  }
}

const areaOf = (value: number | null | undefined) => (value === null || value === undefined ? null : inHundredths(value))
const rounded = (value: number | null | undefined) => (value === null || value === undefined ? null : clean(value))

/** By storey, then by name: F0.2 comes before F0.10. */
function inReadingOrder(project: Project): (a: Element, b: Element) => number {
  const names = new Intl.Collator('fr', { numeric: true })
  const order = (element: Element) => find(project.storeys, element.storey)?.order ?? 0
  return (a, b) => order(a) - order(b) || names.compare(a.name ?? '', b.name ?? '') || (a.id < b.id ? -1 : 1)
}
