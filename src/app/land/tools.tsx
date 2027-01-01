import type { LandBoard, LandBoardState, LandToolId } from '../../edit/land'
import { LandSign } from './icons'

/** From top to bottom, with the letter that takes each one. */
export const TOOLS: ReadonlyArray<{ id: LandToolId; name: string; key: string }> = [
  { id: 'select', name: 'Sélection', key: 's' },
  { id: 'plot', name: 'Limite', key: 'l' },
  { id: 'point', name: 'Point', key: 'p' },
  { id: 'line', name: 'Ligne', key: 'i' },
  { id: 'flat', name: 'Zone plate', key: 'z' },
  { id: 'well', name: 'Cour', key: 'c' },
  { id: 'ramp', name: 'Rampe', key: 'r' },
]

export function Tools({ board, tool }: { board: LandBoard; tool: LandBoardState['tool'] }) {
  return (
    <nav className="draft-tools" aria-label="Outils du terrain">
      {TOOLS.map(({ id, name, key }) => (
        <button key={id} type="button" aria-pressed={id === tool} aria-keyshortcuts={key.toUpperCase()} title={`${name} (${key.toUpperCase()})`} onClick={() => board.setTool(id)}>
          <LandSign name={id} />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}
