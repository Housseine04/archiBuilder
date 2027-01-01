import { storeysOf } from '../../core/storeys'
import type { Id, Project } from '../../core/types'
import type { LandBoard, LandBoardState, LandChoices } from '../../edit/land'

interface ChoicesProps {
  project: Project
  board: LandBoard
  state: LandBoardState
}

const ABOVE: ReadonlyArray<{ value: LandChoices['above']; name: string }> = [{ value: 'zero', name: 'Niveau 0,00' }, { value: 'sea', name: 'Mer' }]
const HOLD: ReadonlyArray<{ value: NonNullable<LandChoices['hold']>; name: string }> = [{ value: 'wall', name: 'Un mur' }, { value: 'slope', name: 'Un talus' }, { value: 'nothing', name: 'Rien' }]

/** What the next part will be, above the plan, and the storey that is shown under the land. */
export function Choices({ project, board, state: { tool, choices, storey } }: ChoicesProps) {
  const storeys = Object.values(project.storeys).sort((a, b) => b.order - a.order)
  return (
    <div className="draft-choices" role="group" aria-label="Réglages de l'outil">
      {(tool === 'point' || tool === 'line' || tool === 'flat') && <Toggle label="Hauteurs depuis" options={ABOVE} value={choices.above} onChange={(above) => board.choose({ above })} />}
      {(tool === 'well' || tool === 'ramp') && <Toggle label="La terre est tenue par" options={HOLD} value={choices.hold} onChange={(hold) => board.choose({ hold })} />}
      {storeys.length > 1 && (
        <label className="draft-slot land-storey">
          <small>Étage montré</small>
          <select value={storey ?? ''} onChange={(event) => board.setStorey(event.target.value as Id)}>
            {storeys.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
          </select>
        </label>
      )}
    </div>
  )
}

interface ToggleProps<T> {
  label: string
  options: ReadonlyArray<{ value: T; name: string }>
  value: T | null
  onChange(value: T): void
}

const Toggle = <T extends string>({ label, options, value, onChange }: ToggleProps<T>) => (
  <div className={`draft-toggle land-toggle${value === null ? ' is-open' : ''}`} role="group" aria-label={label}>
    <small>{label}</small>
    {options.map((option) => <button key={option.value} type="button" aria-pressed={option.value === value} onClick={() => onChange(option.value)}>{option.name}</button>)}
  </div>
)
