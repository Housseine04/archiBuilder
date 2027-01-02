import type { Stored } from '../hosting/site'
import { claudeAccess, onlineOf, type Env } from './objects'
import { routeTo } from './route'

export { AccountObject, ClaudeObject, FilesObject, ProjectObject } from './objects'

/** The whole service: the files of the app, and everything under /api/. */
export const appOf = (site: { fetch(request: Request, stored: Stored): Response | Promise<Response> }) => ({
  fetch(request: Request, env: Env, context: ExecutionContext): Response | Promise<Response> {
    const { protocol, hostname, pathname } = new URL(request.url)
    // The site sends an address without encryption to the encrypted one. Only a developer's own computer does without.
    const isSafe = protocol === 'https:' || hostname === 'localhost'
    const forClaude = isSafe ? claudeAccess.fetch(request, env, context) : null
    if (forClaude) return forClaude
    return isSafe && pathname.startsWith('/api/') ? routeTo(request, onlineOf(env)) : site.fetch(request, env.SITE)
  },
})
