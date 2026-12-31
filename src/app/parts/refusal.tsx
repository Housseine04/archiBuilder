import { useState } from 'react'
import { typeset } from '../number'

/** Says why the last change was refused, in the words of the core, until one is accepted. */
export function useRefusal() {
  const [reason, tell] = useState<string | null>(null)
  return { tell, refusal: reason && <p className="refusal" role="alert">{typeset(reason)}</p> }
}
