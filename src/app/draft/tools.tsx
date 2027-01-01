import type { ToolId } from '../../edit/types'
import { useBench, useBoard } from './bench'
import { Sign } from './icons'

/** From top to bottom, with the letter that takes each one. */
export const TOOLS: ReadonlyArray<{ id: ToolId; name: string; key: string }> = [
  { id: 'select', name: 'Sélection', key: 's' },
  { id: 'wall', name: 'Mur', key: 'm' },
  { id: 'opening', name: 'Ouverture', key: 'o' },
  { id: 'slab', name: 'Dalle', key: 'd' },
  { id: 'roof', name: 'Toit', key: 't' },
  { id: 'stair', name: 'Escalier', key: 'e' },
  { id: 'railing', name: 'Garde-corps', key: 'g' },
  { id: 'pillar', name: 'Poteau', key: 'p' },
  { id: 'lift', name: 'Ascenseur', key: 'a' },
  { id: 'footing', name: 'Fondation', key: 'f' },
  { id: 'room', name: 'Pièce', key: 'i' },
  { id: 'limit', name: 'Limite', key: 'l' },
  { id: 'item', name: 'Meuble', key: 'u' },
  { id: 'section', name: 'Coupe', key: 'c' },
]

export function Tools() {
  const { board } = useBench()
  const tool = useBoard((state) => state.tool)
  return (
    <nav className="draft-tools" aria-label="Outils">
      {TOOLS.map(({ id, name, key }) => (
        <button key={id} type="button" aria-pressed={id === tool} aria-keyshortcuts={key.toUpperCase()} title={`${name} (${key.toUpperCase()})`} onClick={() => board.setTool(id)}>
          <Sign name={id} />
          <span>{name}</span>
        </button>
      ))}
    </nav>
  )
}
