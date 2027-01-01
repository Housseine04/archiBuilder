import { Fold } from '../parts/fold'
import { useRefusal } from '../parts/refusal'

export interface Extra {
  name: string
  /** Drawn on a square of 48. */
  picture: React.ReactNode
  /** Gives the reason in French when it is refused. */
  onAdd(): string | null | void
}

/** What an element can have and does not have yet: one tap away, so that a simple element keeps a short panel. */
export function Extras({ label = 'Ajouter un détail', extras, children }: { label?: string; extras: readonly Extra[]; children?: React.ReactNode }) {
  const { tell, refusal } = useRefusal()
  if (extras.length === 0) return null
  return (
    <Fold label={label}>
      <div className="extras">
        {extras.map(({ name, picture, onAdd }) => (
          <button key={name} type="button" onClick={() => tell(onAdd() ?? null)}>
            <svg viewBox="0 0 48 48" aria-hidden="true">{picture}</svg>
            <span>{name}</span>
          </button>
        ))}
      </div>
      {refusal}
      {children}
    </Fold>
  )
}
