import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { expect, test } from 'vitest'
import { siteOf } from '../hosting/site'

const body = (text: string) => new TextEncoder().encode(text).buffer
const site = siteOf(new Map([
  ['/index.html', { body: body('<!doctype html>'), type: 'text/html; charset=utf-8', tag: 'page' }],
  ['/assets/geometry-abc.wasm', { body: body('wasm'), type: 'application/wasm', tag: 'geometry' }],
]))
const packed = siteOf(new Map([['/assets/app-abc.js', { body: new Uint8Array(brotliCompressSync('let a = 1')).buffer, type: 'text/javascript', tag: 'app', isPacked: true }]]))
const ask = (path: string, init?: RequestInit) => site.fetch(new Request(`https://example.org${path}`, init))

test('the address alone gives the page, which is asked again at every visit', async () => {
  const answer = ask('/')
  expect([answer.status, answer.headers.get('Content-Type'), answer.headers.get('Cache-Control')]).toEqual([200, 'text/html; charset=utf-8', 'no-cache'])
  expect(await answer.text()).toBe('<!doctype html>')
})

test('files whose name changes with their content are kept by the browser', () => {
  const answer = ask('/assets/geometry-abc.wasm')
  expect(answer.headers.get('Content-Type')).toBe('application/wasm')
  expect(answer.headers.get('Cache-Control')).toBe('public, max-age=31536000, immutable')
})

test('what the browser already has is not sent again', async () => {
  for (const known of ['"page"', 'W/"page"', '"old", W/"page"']) {
    const answer = ask('/', { headers: { 'If-None-Match': known } })
    expect([answer.status, await answer.text()]).toEqual([304, ''])
  }
  expect(ask('/', { headers: { 'If-None-Match': '"old"' } }).status).toBe(200)
})

test('every answer carries the policy that keeps the site closed', () => {
  for (const answer of [ask('/'), ask('/nothing'), ask('/', { method: 'POST' }), ask('/', { headers: { 'If-None-Match': '"page"' } })]) {
    expect(answer.headers.get('Content-Security-Policy')).toMatch(/^default-src 'none'; .*frame-ancestors 'none'$/)
    expect(answer.headers.get('X-Robots-Tag')).toBe('noindex, nofollow')
  }
})

test('an unknown address and a wrong method are refused', () => {
  expect([ask('/nothing').status, ask('/', { method: 'POST' }).status]).toEqual([404, 405])
})

test('an address without encryption leads to the encrypted one', () => {
  const answer = site.fetch(new Request('http://example.org/?project=1'))
  expect([answer.status, answer.headers.get('Location')]).toEqual([308, 'https://example.org/?project=1'])
})

test('a file that is stored compressed says so to the browser', async () => {
  const answer = packed.fetch(new Request('https://example.org/assets/app-abc.js'))
  expect(answer.headers.get('Content-Encoding')).toBe('br')
  expect(brotliDecompressSync(await answer.arrayBuffer()).toString()).toBe('let a = 1')
  expect(ask('/').headers.has('Content-Encoding')).toBe(false)
})
