import type { Id } from '../../core/types'
import { find } from '../../core/values'
import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'
import { useRoof } from './work'

interface FinishFieldProps {
  label: string
  /** What is seen without a finish. */
  none: string
  id: Id | undefined
  onChange(id: Id | undefined, name: string): string | null
}

/** One of the finishes of the project, or none. */
export function FinishField({ label, none, id, onChange }: FinishFieldProps) {
  const { project } = useRoof()
  const { tell, refusal } = useRefusal()
  const current = id === undefined ? undefined : find(project.finishes, id)
  const choices = [{ id: undefined, name: none, colour: undefined }, ...Object.values(project.finishes)]
  return (
    <Fold label={label} summary={<>{current?.name ?? none}{current && <i className="swatch" style={{ background: current.colour }} />}</>}>
      <ul className="swatches">
        {choices.map((one) => (
          <li key={one.id ?? ''}>
            <button type="button" aria-pressed={one.id === id} onClick={() => tell(one.id === id ? null : onChange(one.id, one.name))}>
              <i className={`swatch${one.colour ? '' : ' is-none'}`} style={{ background: one.colour }} /><span>{one.name}</span>
            </button>
          </li>
        ))}
      </ul>
      {refusal}
    </Fold>
  )
}
