import { createHash } from 'node:crypto'
import { expect, test } from 'vitest'
import { createSiteFiles, type Release, type SiteFiles } from '../src/online/offline/site-files'

const BASE = 'https://app.example/'
const PAGES = { '': 'index.html', lien: 'lien.html' }

/** What is online: it can change at any moment, and the connection can be lost. */
class Site {
  isConnected = true
  asked: string[] = []
  files: Record<string, string>
  constructor(files: Record<string, string>) { this.files = files }

  async fetch(request: Request | string): Promise<Response> {
    const { url, integrity } = typeof request === 'string' ? { url: request, integrity: '' } : request
    const path = url.slice(BASE.length)
    this.asked.push(path)
    if (!this.isConnected) throw new TypeError('Load failed')
    const text = this.files[path]
    if (text === undefined) return new Response('', { status: 404 })
    if (integrity && integrity !== hash(text)) throw new TypeError('Integrity')
    return new Response(text)
  }
}

const hash = (text: string) => `sha256-${createHash('sha256').update(text).digest('base64')}`

/** The caches of a browser, which outlive every service worker. */
class Caches {
  all = new Map<string, Map<string, string>>()
  site: Site
  constructor(site: Site) { this.site = site }

  async open(name: string): Promise<Cache> {
    const cache = this.all.get(name) ?? new Map<string, string>()
    this.all.set(name, cache)
    const { site } = this
    return {
      async addAll(requests: Request[]) {
        const answers = await Promise.all(requests.map((request) => site.fetch(request)))
        if (answers.some(({ ok }) => !ok)) throw new TypeError('Request failed')
        for (const [i, answer] of answers.entries()) cache.set(requests[i]!.url, await answer.text())
      },
      match: async (url: string) => (cache.has(url) ? new Response(cache.get(url)) : undefined),
    } as unknown as Cache
  }
  keys = async () => [...this.all.keys()]
  delete = async (name: string) => this.all.delete(name)
  match = async (url: RequestInfo | URL) => {
    for (const cache of this.all.values()) if (cache.has(String(url))) return new Response(cache.get(String(url)))
    return undefined
  }
}

const release = (version: string, files: Record<string, string>): Release =>
  ({ version, pages: PAGES, files: Object.entries(files).map(([path, text]) => [path, hash(text)] as const) })

const FIRST = { 'index.html': 'page 1', 'lien.html': 'link 1', 'assets/app-1.js': 'app 1', 'assets/three-9.js': 'three' }
const SECOND = { 'index.html': 'page 2', 'lien.html': 'link 2', 'assets/app-2.js': 'app 2', 'assets/three-9.js': 'three' }

function browser(online: Record<string, string>) {
  const site = new Site(online)
  const caches = new Caches(site)
  const open = { pages: [] as string[], isFollowed: false }
  const worker = (version: string, files: Record<string, string>) => createSiteFiles(release(version, files), {
    caches, fetch: (request) => site.fetch(request), base: BASE, pages: async () => open.pages, isFollowed: () => open.isFollowed,
  })
  return { site, caches, open, worker }
}

const get = async (files: SiteFiles, path: string, mode: RequestMode = 'cors') => {
  const answer = files.answer({ url: BASE + path, method: 'GET', mode })
  return answer && (await answer).text()
}

test('after one visit, the app opens without a connection', async () => {
  const { site, worker } = browser(FIRST)
  const files = worker('1', FIRST)
  await files.install()
  site.isConnected = false
  expect(await get(files, '', 'navigate')).toBe('page 1')
  expect(await get(files, '?from=home', 'navigate')).toBe('page 1')
  expect(await get(files, 'lien', 'navigate')).toBe('link 1')
  expect(await get(files, 'assets/app-1.js')).toBe('app 1')
})

test('the server, other sites and everything that is sent are never answered from the device', () => {
  const files = browser(FIRST).worker('1', FIRST)
  const answer = (url: string, method = 'GET', mode: RequestMode = 'cors') => files.answer({ url, method, mode })
  expect(answer(`${BASE}api/projects`)).toBeNull()
  expect(answer(`${BASE}api/projects`, 'GET', 'navigate')).toBeNull()
  expect(answer(BASE, 'POST', 'navigate')).toBeNull()
  expect(answer('https://other.example/assets/app-1.js')).toBeNull()
})

test('a version published while another one is being fetched is never mixed with it', async () => {
  const { site, caches, worker } = browser(FIRST)
  const files = worker('1', FIRST)
  const installing = files.install()
  // The list is that of version 1, but the server already answers with the page of version 2.
  site.files = { ...FIRST, ...SECOND }
  const late = worker('1', FIRST).install()
  await expect(Promise.all([installing, late])).rejects.toThrow()
  expect(await caches.keys()).toEqual([])
})

test('a connection lost in the middle of an update leaves the version that was there', async () => {
  const { site, caches, worker } = browser(FIRST)
  const first = worker('1', FIRST)
  await first.install()
  site.files = SECOND
  site.isConnected = false
  await expect(worker('2', SECOND).install()).rejects.toThrow()
  expect(await caches.keys()).toEqual(['archibuilder-1'])
  expect(await get(first, '', 'navigate')).toBe('page 1')
})

test('a page opened before the update still gets its own files, and the next one only those of the new version', async () => {
  const { site, caches, open, worker } = browser(FIRST)
  await worker('1', FIRST).install()
  site.files = SECOND
  const second = worker('2', SECOND)
  await second.install()
  open.pages = ['old page']
  await second.clean()
  site.isConnected = false
  expect(await get(second, 'assets/app-1.js')).toBe('app 1')
  expect(await get(second, '', 'navigate')).toBe('page 2')
  expect(await get(second, 'assets/app-2.js')).toBe('app 2')

  // The old page was loaded again: it is now the new page, alone.
  open.pages = ['new page']
  await second.clean('new page')
  expect(await caches.keys()).toEqual(['archibuilder-2'])
})

test('the version that runs never erases the one that waits for its turn', async () => {
  const { site, caches, open, worker } = browser(FIRST)
  const first = worker('1', FIRST)
  await first.install()
  site.files = SECOND
  await worker('2', SECOND).install()
  open.pages = ['page']
  open.isFollowed = true
  await first.clean('page')
  expect(await caches.keys()).toEqual(['archibuilder-1', 'archibuilder-2'])
})

test('if the system erased the files, the app comes from the network again', async () => {
  const { site, caches, worker } = browser(FIRST)
  const files = worker('1', FIRST)
  await files.install()
  caches.all.clear()
  expect(await get(files, 'assets/app-1.js')).toBe('app 1')
  site.isConnected = false
  await expect(get(files, 'assets/app-1.js')).rejects.toThrow()
})
