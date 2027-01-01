import { refused } from './refused'
import type { Cut } from './worker/cut'

/** Cuts a straight sheet into the pictures that Claude looks at, outside the display. One worker for each sheet: its memory goes away with it. */
export const cutSheet = (straight: Blob): Promise<Extract<Cut, { parts: unknown }>> => new Promise((resolve, reject) => {
  const worker = new Worker(new URL('./worker/cut.ts', import.meta.url), { type: 'module' })
  const end = () => worker.terminate()
  worker.addEventListener('message', ({ data }: MessageEvent<Cut>) => {
    end()
    if ('reason' in data) reject(refused(data.reason))
    else resolve(data)
  })
  worker.addEventListener('error', () => {
    end()
    reject(refused("Les images de cette feuille n'ont pas pu être préparées. Réessayez."))
  })
  worker.postMessage(straight)
})
