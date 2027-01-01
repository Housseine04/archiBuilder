import { onlineOf, type Env } from './objects'
import { routeTo } from './route'

export { AccountObject, FilesObject, ProjectObject } from './objects'

/** The whole service: the files of the app, and everything under /api/. */
export const appOf = (site: { fetch(request: Request): Response }) => ({
  fetch(request: Request, env: Env): Response | Promise<Response> {
    const { protocol, hostname, pathname } = new URL(request.url)
    // The site sends an address without encryption to the encrypted one. Only a developer's own computer does without.
    const isSafe = protocol === 'https:' || hostname === 'localhost'
    return isSafe && pathname.startsWith('/api/') ? routeTo(request, onlineOf(env)) : site.fetch(request)
  },
})
