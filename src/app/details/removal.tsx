import { Icon } from '../parts/icons'
import { useRefusal } from '../parts/refusal'

interface RemovalProps {
  label: string
  /** Gives the reason in French when it is refused. */
  onRemove(): string | null
}

/** Takes a whole detail away. */
export function Removal({ label, onRemove }: RemovalProps) {
  const { tell, refusal } = useRefusal()
  return (
    <>
      {refusal}
      <button type="button" className="link is-removing" onClick={() => tell(onRemove())}>{label}</button>
    </>
  )
}

/** Takes one of several values away, beside its field. */
export function RemoveOne({ label, onRemove }: RemovalProps) {
  const { tell, refusal } = useRefusal()
  return (
    <>
      <button type="button" className="icon-button" aria-label={label} title={label} onClick={() => tell(onRemove())}><Icon name="close" /></button>
      {refusal}
    </>
  )
}
