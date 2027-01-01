import { useEffect, useState } from 'react'
import type { Surroundings } from '../../core/types'
import { createAroundBench } from '../around/bench'
import { ViewCredits } from '../around/credits'
import { showIn } from '../around/show'
import { useWorkshop } from '../context'

const nothing = async () => undefined

/** The real neighbourhood, for a link that shows it. The building is there first, and does not wait for it. */
export function GuestAround({ around, read }: { around: Surroundings; read(): Promise<Blob> }) {
  const { desk, stage } = useWorkshop()
  const [bench] = useState(() => createAroundBench(desk, { read, keep: nothing, keepOnly: nothing }, () => null))
  useEffect(() => {
    const hide = showIn(stage, bench)
    return () => {
      hide()
      bench.dispose()
    }
  }, [])
  return <ViewCredits bench={bench} around={around} />
}
