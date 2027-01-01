import type { Me } from './types'

/**
 * What is behind the address of the app. `main`: the service of the architect, where one signs in first.
 * `examples`: the test address, which opens with the invented buildings. `alone`: the files of the app without the service, as while developing.
 */
export type Site = 'main' | 'examples' | 'alone'

/** In milliseconds. Without an answer by then, the app opens with what this device knew. */
const PATIENCE = 10_000

/** Gives null when nothing can be learnt from it: no connection, or a service that fails at the moment. */
export async function askSite(fetch: (address: string, init: RequestInit) => Promise<Response>): Promise<Site | null> {
  try {
    const answer = await fetch('/api/me', { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(PATIENCE) })
    const me = await answer.json().catch(() => null) as (Partial<Me> & { hasExamples?: true }) | null
    if (typeof me?.isSignedIn === 'boolean') return me.hasExamples ? 'examples' : 'main'
    return answer.ok || answer.status === 404 ? 'alone' : null
  } catch {
    return null
  }
}

/** A page that is not ours may answer in a hotel: it does not make an address forget its service. */
export const siteAfter = (answered: Site | null, known: Site | null): Site =>
  (answered === 'alone' ? known ?? answered : answered ?? known ?? 'main')
