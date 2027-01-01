import { expect, test } from 'vitest'
import { blank } from '../src/app/desk'
import type { Kept } from '../src/app/keep'
import { canGoOnline, isListed, keptHere, openingOf, toBring } from '../src/app/opening'
import { askSite, siteAfter } from '../src/online/site'
import { emptyProject } from '../src/project'

const own = (id: string, more: Partial<Kept> = {}): Kept => ({ ...blank(id, null, emptyProject(id, `Maison ${id}`)), opened: 1, changed: 1, ...more })
const villa = (more: Partial<Kept> = {}): Kept => ({ ...blank('villa', 'villa', null), ...more })
const NOTHING = { isSignedIn: false, isAskedIn: false, all: [], last: null }
const ids = (all: Kept[]) => all.map(({ id }) => id)

const answering = (body: unknown, init?: ResponseInit) => async () => (typeof body === 'string' ? new Response(body, init) : Response.json(body, init))

test('the service says by itself which address it is', async () => {
  expect(await askSite(answering({ isSignedIn: false, isNew: true }))).toBe('main')
  expect(await askSite(answering({ isSignedIn: true, device: 'iPad', codesLeft: 10, hasExamples: true }))).toBe('examples')
  // A server of files gives its page or nothing for an address that it does not know.
  expect(await askSite(answering('<!doctype html>'))).toBe('alone')
  expect(await askSite(answering('Not found', { status: 404 }))).toBe('alone')
  // Nothing is learnt from a service that fails, nor without a connection.
  expect(await askSite(answering({ code: 'failed', text: '' }, { status: 500 }))).toBe(null)
  expect(await askSite(() => Promise.reject(new TypeError('Load failed')))).toBe(null)
})

test('an address keeps what it was known for when nothing answers', () => {
  expect(siteAfter(null, 'examples')).toBe('examples')
  expect(siteAfter(null, null)).toBe('main')
  // The page of a hotel in front of the service.
  expect(siteAfter('alone', 'main')).toBe('main')
  expect(siteAfter('main', 'alone')).toBe('main')
})

test('the main address opens on the sign-in page, and never on the invented villa', () => {
  expect(openingOf({ ...NOTHING, site: 'main' })).toBe('sign-in')
  expect(openingOf({ ...NOTHING, site: 'main', all: [own('a')] })).toBe('sign-in')
  expect(openingOf({ ...NOTHING, site: 'main', isSignedIn: true, all: [villa({ opened: 5 })] })).toBe('list')
})

test('elsewhere the app opens as before: the project that was open last, or the list with the examples', () => {
  for (const site of ['examples', 'alone'] as const) {
    expect(openingOf({ ...NOTHING, site })).toBe('list')
    expect(openingOf({ ...NOTHING, site, all: [villa({ opened: 5 }), own('a', { opened: 3 })] })).toEqual({ where: 'here', id: 'villa' })
  }
  expect(openingOf({ ...NOTHING, site: 'examples', isAskedIn: true, all: [own('a')] })).toBe('sign-in')
})

test('someone who is signed in comes back to the project of the last time, online or here', () => {
  const known = { ...NOTHING, site: 'main', isSignedIn: true, last: { id: 'b', at: 7 } } as const
  expect(openingOf({ ...known, all: [own('a', { opened: 3 })] })).toEqual({ where: 'online', id: 'b' })
  expect(openingOf({ ...known, all: [own('a', { opened: 9 })] })).toEqual({ where: 'here', id: 'a' })
  expect(openingOf({ ...known, all: [own('a', { opened: 9, removed: 10 })] })).toEqual({ where: 'online', id: 'b' })
  expect(openingOf({ ...known, isAskedIn: true })).toBe('sign-in')
})

test('an example that was changed is work of the architect, and stays reachable on the main address', () => {
  expect(isListed(villa(), 'main')).toBe(false)
  expect(isListed(villa(), 'examples')).toBe(true)
  expect(isListed(villa({ changed: 4 }), 'main')).toBe(true)
  expect(ids(keptHere([villa(), villa({ id: 'other', changed: 4 }), own('a'), own('b', { removed: 2 })]))).toEqual(['other', 'a'])
})

test('after a sign-in, the projects of this device are proposed once, and again when there is a new one', () => {
  const all = [own('a', { changed: 1 }), own('b', { changed: 3 }), villa({ changed: 9 }), own('c', { removed: 4 }), own('d', { project: null })]
  expect(all.map(canGoOnline)).toEqual([true, true, false, false, false])
  expect(ids(toBring(all, []))).toEqual(['b', 'a'])
  expect(toBring(all, ['a', 'b'])).toEqual([])
  expect(ids(toBring([...all, own('e', { changed: 5 })], ['a', 'b']))).toEqual(['e', 'b', 'a'])
})
