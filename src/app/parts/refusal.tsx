import { use, useEffect, useState } from 'react'
import { OFFLINE } from '../../online/line'
import { WorkshopContext } from '../context'
import { typeset } from '../number'

/** Says why the last change was refused, in the words of the core, until one is accepted or the connection that was missing is back. */
export function useRefusal() {
  const [reason, tell] = useState<string | null>(null)
  const online = use(WorkshopContext)?.online
  useEffect(() => online?.connection.onBack(() => tell((last) => (last === OFFLINE ? null : last))), [online])
  return { tell, refusal: reason && <p className="refusal" role="alert">{typeset(reason)}</p> }
}
