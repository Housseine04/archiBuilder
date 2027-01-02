import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { siteOf, type Stored } from '../hosting/site'

/** The bodies, by the name under which they are stored. */
const BODIES: Record<string, string | Uint8Array<ArrayBuffer>> = { page: '<!doctype html>', geometry: 'wasm', app: new Uint8Array(brotliCompressSync('let a = 1')) }
const asked: string[] = []
const stored: Stored = {
  async fetch(address) {
    const name = new URL(address).pathname.slice(1)
    asked.push(name)
    if (name === 'broken') throw new Error('The store does not answer')
    return name in BODIES ? new Response(BODIES[name]) : new Response(null, { status: 404 })
  },
}
const site = siteOf(new Map([
  ['/index.html', { type: 'text/html; charset=utf-8', tag: 'page' }],
  ['/assets/geometry-abc.wasm', { type: 'application/wasm', tag: 'geometry' }],
  ['/assets/app-abc.js', { type: 'text/javascript', tag: 'app', isPacked: true }],
  ['/assets/late-abc.js', { type: 'text/javascript', tag: 'late' }],
  ['/assets/lost-abc.js', { type: 'text/javascript', tag: 'broken' }],
]))
const ask = (path: string, init?: RequestInit) => site.fetch(new Request(`https://example.org${path}`, init), stored)

test('the address alone gives the page, which is asked again at every visit', async () => {
  const answer = await ask('/')
  expect([answer.status, answer.headers.get('Content-Type'), answer.headers.get('Cache-Control')]).toEqual([200, 'text/html; charset=utf-8', 'no-cache'])
  expect(await answer.text()).toBe('<!doctype html>')
})

test('files whose name changes with their content are kept by the browser', async () => {
  const answer = await ask('/assets/geometry-abc.wasm')
  expect(answer.headers.get('Content-Type')).toBe('application/wasm')
  expect(answer.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
})

test('what the browser already has is not sent again', async () => {
  for (const known of ['"page"', 'W/"page"', '"old", W/"page"']) {
    const answer = await ask('/', { headers: { 'If-None-Match': known } })
    expect([answer.status, await answer.text()]).toEqual([304, ''])
  }
  expect((await ask('/', { headers: { 'If-None-Match': '"old"' } })).status).toBe(200)
})

test('every answer carries the policy that keeps the site closed', async () => {
  for (const answer of await Promise.all([ask('/'), ask('/nothing'), ask('/assets/late-abc.js'), ask('/', { method: 'POST' }), ask('/', { headers: { 'If-None-Match': '"page"' } })])) {
    expect(answer.headers.get('Content-Security-Policy')).toMatch(/^default-src 'none'; .*frame-ancestors 'none'$/)
    expect(answer.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  }
})

test('an unknown address and a wrong method are refused', async () => {
  expect([(await ask('/nothing')).status, (await ask('/', { method: 'POST' })).status]).toEqual([404, 405])
})

test('a file that the store does not give is missing for now, and nothing keeps that answer', async () => {
  for (const path of ['/assets/late-abc.js', '/assets/lost-abc.js']) {
    const answer = await ask(path)
    expect([answer.status, answer.headers.get('Cache-Control'), answer.headers.has('ETag')]).toEqual([404, 'no-store', false])
  }
})

test('the stored files are asked only for a body that is sent, under the name of its content', async () => {
  asked.length = 0
  await ask('/nothing')
  await ask('/', { method: 'HEAD' })
  await ask('/', { headers: { 'If-None-Match': '"page"' } })
  await ask('/page')
  expect(asked).toEqual([])
  await ask('/')
  expect(asked).toEqual(['page'])
})

test('an address without encryption leads to the encrypted one', async () => {
  const answer = await site.fetch(new Request('http://example.org/?project=1'), stored)
  expect([answer.status, answer.headers.get('Location')]).toEqual([308, 'https://example.org/?project=1'])
})

test('a file that is stored compressed says so to the browser', async () => {
  const answer = await ask('/assets/app-abc.js')
  expect(answer.headers.get('Content-Encoding')).toBe('br')
  expect(brotliDecompressSync(await answer.arrayBuffer()).toString()).toBe('let a = 1')
  expect((await ask('/')).headers.has('Content-Encoding')).toBe(false)
})
