import { useEffect, useState } from 'react'
import { isRefused, Lost, reasonOf } from '../../online/api'
import type { Online } from '../../online/online'
import { typeset } from '../number'

/** Something asked of the server by a touch. It says why when it does not work, until the next attempt. */
export function useTask() {
  const [reason, setReason] = useState<string | null>(null)
  const [isBusy, setIsBusy] = useState(false)

  /** Gives true once it is done. `lost`: what to say when nobody knows whether it is. */
  async function run(job: () => Promise<unknown>, lost?: string): Promise<boolean> {
    setReason(null)
    setIsBusy(true)
    try {
      await job()
      return true
    } catch (error) {
      setReason(lost !== undefined && error instanceof Lost ? lost : reasonOf(error))
      return false
    } finally {
      setIsBusy(false)
    }
  }

  /** Reads what is shown, now and again each time the connection comes back. */
  function useReading(online: Online, job: () => Promise<unknown>) {
    useEffect(() => {
      void run(job)
      return online.connection.onBack(() => void run(job))
    }, [])
  }

  return { run, useReading, isBusy, tell: setReason, refusal: reason && <p className="refusal" role="alert">{typeset(reason)}</p> }
}

/** Something to take away that is no longer there is taken away, such as when the answer to the first time was lost. */
export const gone = (job: Promise<unknown>): Promise<unknown> => job.catch((error: unknown) => { if (!isRefused(error, 'missing')) throw error })
