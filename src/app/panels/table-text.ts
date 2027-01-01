import { decimal } from '../../core/french'
import type { Id, Project } from '../../core/types'
import { clean, groupBy } from '../../core/values'
import type { RoomShape } from '../../plan'
import type { Cell, Table } from '../../tables'
import { storeysOf } from './storey-commands'

/** A figure as a French spreadsheet reads it: with a comma, and the sign of the keyboard. */
const cellText = (cell: Cell): string =>
  cell === null ? '' : typeof cell === 'number' ? decimal(cell).replace('−', '-') : cell.replace(/\s+/g, ' ')

/** What a spreadsheet takes when it is pasted: one line for each row, a tab between two cells. */
export const asText = ({ headings, rows }: Table): string =>
  [headings, ...rows.map(({ cells }) => cells.map(cellText))].map((line) => line.join('\t')).join('\n')

const SIGNS: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const safe = (text: string) => text.replace(/[&<>"]/g, (sign) => SIGNS[sign]!)

/** The same for a text document, which keeps it as a table. */
export function asHtml({ headings, rows }: Table): string {
  const line = (cells: readonly string[], tag: 'th' | 'td') => `<tr>${cells.map((cell) => `<${tag}>${safe(cell)}</${tag}>`).join('')}</tr>`
  return `<table>${line(headings, 'th')}${rows.map(({ cells }) => line(cells.map(cellText), 'td')).join('')}</table>`
}

/** As it is written beside the name of a room, so that the sums agree with the figures that one reads. */
const inHundredths = (area: number) => Math.round(area * 100) / 100

/** The areas of the rooms, added for each storey and for the building. Null as soon as one of them is not known. */
export function areasOf(project: Project, shapes: ReadonlyMap<Id, RoomShape>): Table {
  const rooms = Object.values(project.elements).filter((element) => element.type === 'room')
  const sum = (own: typeof rooms) => own.reduce<number | null>((total, { id }) => {
    const area = shapes.get(id)?.area
    return total === null || area === null || area === undefined ? null : clean(total + inHundredths(area))
  }, 0)
  const row = (id: Id, name: string, own: typeof rooms) => {
    const uses = groupBy(own, ({ use }) => use)
    return { id, cells: [name, sum(uses.get('interior') ?? []), sum(uses.get('terrace') ?? [])] }
  }
  return {
    headings: ['Étage', 'Intérieur (m²)', 'Terrasses (m²)'],
    rows: [
      ...storeysOf(project).filter(({ id }) => rooms.some(({ storey }) => storey === id)).map(({ id, name }) => row(id, name, rooms.filter(({ storey }) => storey === id))),
      ...(rooms.length > 0 ? [row('total', 'Total', rooms)] : []),
    ],
  }
}
