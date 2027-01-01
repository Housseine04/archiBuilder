import { useMemo, useState } from 'react'
import { decimal, squareMetres } from '../../core/french'
import { groupBy } from '../../core/values'
import { tables, type Cell, type Table } from '../../tables'
import { useDesk } from '../context'
import { AreaRules } from '../details/area-choices'
import { Choice } from '../parts/choice'
import { Fold } from '../parts/fold'
import { usePanel } from './pages'
import { useRun } from './run'
import { AreaRule } from './settings-link'
import { areasOf, asHtml, asText } from './table-text'

type Kind = 'rooms' | 'areas' | 'openings'
const KINDS = [{ value: 'rooms', name: 'Pièces' }, { value: 'areas', name: 'Surfaces' }, { value: 'openings', name: 'Portes et fenêtres' }] as const

const area = (cell: Cell | undefined) => (typeof cell === 'number' ? squareMetres(cell) : cell === null ? '?' : '')
const metres = (cell: Cell | undefined) => (typeof cell === 'number' ? decimal(cell) : '?')

/** The rooms, areas, doors and windows, always up to date, to be read here or pasted into a spreadsheet. */
export function TablesPanel() {
  const project = useDesk((state) => state.project)
  const shapes = useDesk((state) => state.rooms)
  const run = useRun()
  const [kind, setKind] = useState<Kind>('rooms')
  const all = useMemo((): Record<Kind, Table> => ({ ...tables(project), areas: areasOf(project, shapes) }), [project, shapes])
  const table = all[kind]
  return (
    <>
      <Choice<Kind> label="Tableau" options={KINDS} value={kind} onChange={setKind} />
      {kind !== 'openings' && table.rows.length > 0 && <AreaRule />}
      {table.rows.length === 0
        ? <p className="note">{kind === 'openings' ? "Il n'y a encore ni porte ni fenêtre." : "Aucune pièce n'a encore de nom."}</p>
        : <Copy key={kind} table={table} />}
      {kind === 'areas' ? <Areas table={table} /> : <ByStorey table={table} kind={kind} />}
      {kind === 'areas' && table.rows.length > 0 && <Fold label="Comment les surfaces sont comptées"><AreaRules project={project} run={run} /></Fold>}
    </>
  )
}

function Areas({ table: { headings, rows } }: { table: Table }) {
  if (rows.length === 0) return null
  return (
    <table className="areas">
      <thead><tr>{headings.map((heading) => <th key={heading} scope="col">{heading.replace(' (m²)', '')}</th>)}</tr></thead>
      <tbody>
        {rows.map(({ id, cells: [name, ...areas] }) => <tr key={id}><th scope="row">{name}</th>{areas.map((cell, i) => <td key={i}>{area(cell)}</td>)}</tr>)}
      </tbody>
    </table>
  )
}

/** One line for each room or opening. A touch brings it in front of the eyes. */
function ByStorey({ table, kind }: { table: Table; kind: 'rooms' | 'openings' }) {
  const { select } = usePanel()
  return [...groupBy(table.rows, ({ cells }) => String(cells[0]))].map(([storey, rows]) => (
    <section key={storey}>
      <h3>{storey}<span>{rows.length}</span></h3>
      <ul className="rows">
        {rows.map(({ id, of = id, cells }) => (
          <li key={id}>
            <button type="button" onClick={() => select([of])}>
              {kind === 'rooms'
                ? <><span>{cells[1] || 'Sans nom'}{cells[2] !== 'Intérieur' && <small>{cells[2]}</small>}</span><span className="figure">{area(cells[3])}</span></>
                : <><span>{cells[1] || cells[2]}{cells[1] && <small>{cells[2]}</small>}</span><span className="figure">{metres(cells[3])} × {metres(cells[4])}<small>allège {metres(cells[5])}</small></span></>}
            </button>
          </li>
        ))}
      </ul>
    </section>
  ))
}

function Copy({ table }: { table: Table }) {
  const [state, setState] = useState<'ready' | 'done' | 'failed'>('ready')
  async function copy() {
    try {
      const blob = (text: string, type: string) => new Blob([text], { type })
      await navigator.clipboard.write([new ClipboardItem({ 'text/plain': blob(asText(table), 'text/plain'), 'text/html': blob(asHtml(table), 'text/html') })])
      setState('done')
    } catch {
      setState('failed')
    }
  }
  return (
    <>
      <button type="button" className="button is-wide" onClick={() => void copy()}>Copier pour un tableur</button>
      <p className="note is-quiet" role="status">{{ ready: '', done: "Copié. Il n'y a plus qu'à le coller dans le tableur.", failed: "Ce navigateur n'a pas permis la copie." }[state]}</p>
    </>
  )
}
