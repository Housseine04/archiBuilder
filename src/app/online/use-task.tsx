import { useState } from 'react'
import { reasonOf } from '../../online/api'
import { typeset } from '../number'

/** Something asked of the server by a touch. It says why when it does not work, until the next attempt. */
export function useTask() {
  const [reason, setReason] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  /** Gives true once it is done. */
  async function run(job: () => Promise<unknown>): Promise<boolean> {
    setReason(null)
    setIsBusy(true)
    try {
      await job()
      return true
    } catch (error) {
      setReason(reasonOf(error))
      return false
    } finally {
      setIsBusy(false)
    }
  }

  return { run, isBusy, tell: setReason, refusal: reason && <p className="refusal" role="alert">{typeset(reason)}</p> }
}
