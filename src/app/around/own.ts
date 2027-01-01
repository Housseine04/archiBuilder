import { useWorkshop, type Workshop } from '../context'
import { createAroundBench, type AroundBench } from './bench'
import { extractStore } from './extract-store'
import { deviceExtracts, onlineExtracts } from './extracts'
import { showIn } from './show'

/** Where our server passes the 3D buildings of Brussels on: see server/route.ts. */
const RELAY = '/api/around'

/** One for each open project: `workshop.own(openAround)`. */
export function openAround({ line, online, desk, stage }: Workshop): AroundBench {
  const extracts = line ? onlineExtracts(online.files, line.id) : deviceExtracts(extractStore, desk.state.get().id)
  const bench = createAroundBench(desk, extracts, () => (online.account.state.get().me?.isSignedIn ? RELAY : null))
  const offs = [showIn(stage, bench), online.connection.onBack(bench.retry)]
  return {
    ...bench,
    dispose() {
      for (const off of offs) off()
      bench.dispose()
    },
  }
}

export const useAround = (): AroundBench => useWorkshop().own(openAround)
