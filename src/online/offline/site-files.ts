/** One file of the app: its address from the folder of the app, and the hash that proves it belongs to this version. */
export type SiteFile = readonly [path: string, integrity: string]

/** One version of the app. */
export interface Release {
  version: string
  files: readonly SiteFile[]
  /** The file of each page, by the address that one visits. */
  pages: Readonly<Record<string, string>>
}

/** What the service worker needs of the browser. */
export interface Around {
  caches: Pick<CacheStorage, 'open' | 'keys' | 'match' | 'delete'>
  fetch(request: Request | string): Promise<Response>
  /** The folder of the app, with a slash at the end. */
  base: string
  /** The identifiers of every open page of the app. */
  pages(): Promise<readonly string[]>
  /** Another version is being installed, or waits for its turn. */
  isFollowed(): boolean
}

export interface SiteFiles {
  install(): Promise<void>
  /** Gives null for everything that is not a file of the app: it then goes its usual way. */
  answer(request: Pick<Request, 'url' | 'method' | 'mode'>): Promise<Response> | null
  /** Forgets the files of older versions, unless a page other than this one may still run them. */
  clean(asker?: string): Promise<void>
}

const PREFIX = 'archibuilder-'
/** The names of these files change with their content, so two versions never share one that differs. */
const HASHED = 'assets/'

/** Keeps every version of the app in a place of its own, whole or not at all. */
export function createSiteFiles({ version, files, pages }: Release, { caches, fetch, base, ...around }: Around): SiteFiles {
  const own = PREFIX + version
  const names = new Set(files.map(([path]) => path))
  const pathOf = (url: string) => (url.startsWith(base) ? new URL(url).pathname.slice(new URL(base).pathname.length) : null)
  const kept = async (path: string) => (await caches.open(own)).match(base + path)

  return {
    async install() {
      const cache = await caches.open(own)
      try {
        // A file of another version, published in the meantime, does not have the right hash: nothing is then kept.
        await cache.addAll(files.map(([path, integrity]) => new Request(base + path, { integrity, cache: 'no-cache' })))
      } catch (error) {
        await caches.delete(own)
        throw error
      }
    },

    answer({ url, method, mode }) {
      const path = method === 'GET' ? pathOf(url) : null
      if (path === null) return null
      const file = mode === 'navigate' ? pages[path] : path
      if (file === undefined) return null
      // A page that was opened before the last version still asks for its own files.
      if (file.startsWith(HASHED)) return caches.match(base + file).then((found) => found ?? fetch(url))
      return names.has(file) ? kept(file).then((found) => found ?? fetch(url)) : null
    },

    async clean(asker) {
      const old = (await caches.keys()).filter((name) => name.startsWith(PREFIX) && name !== own)
      const others = (await around.pages()).filter((id) => id !== asker)
      // Read after the names: a version that comes now is not among them.
      if (others.length > 0 || around.isFollowed()) return
      await Promise.all(old.map((name) => caches.delete(name)))
    },
  }
}
