import { afterEach, expect, test } from 'vitest'
import type { Mine } from '../src/app/keep'
import { VERSION } from '../src/app/version'
import { createClient } from '../src/online/api'
import { createOnline, type Online } from '../src/online/online'
import type { Invitation, LibraryChange, Problem } from '../src/online/types'
import { FakeSignals, memory } from './online-server'
import { device, settled } from './projects-memory'
import { createBrowser, signedIn, type Server } from './server-kit'
import { createPasskey } from './server-passkey'

/** « Ma bibliothèque » on two devices of the architect, with the real server, the real app and storages that outlive it. */

const chair: Mine = { id: 'c1', name: 'Chaise bleue', kind: 'item', item: { model: 'chair', colour: '#2b4c7e', scale: [1, 1, 1.1] } }
const brick: Mine = { id: 'f1', name: 'Brique rouge', kind: 'finish', finish: { pattern: 'brick', colour: '#8a4b38' } }
const oak: Mine = { id: 'f2', name: 'Chêne clair', kind: 'finish', finish: { pattern: 'wood', colour: '#c9a26b' } }
const style: Mine = { id: 'drawing-style', name: 'Mon style', kind: 'style', style: { font: 'serif', lines: 1.5 } }

const opened: Online[] = []
afterEach(() => {
  for (const online of opened.splice(0)) online.connection.dispose()
})

/** One device: its browser, what it keeps, and a network that can be cut. */
function deviceOf(server: Server, browser = createBrowser(server)) {
  const [copies, storage, signals] = [memory(), device(), new FakeSignals()]
  const network = { isCut: false }
  const client = createClient(async (address, { method, body, headers } = {}) => {
    if (network.isCut) throw new TypeError('No network')
    return browser.send(`${method ?? 'GET'} ${address}`, body ?? undefined, headers as Record<string, string>)
  })
  /** The app is opened, as after the page was closed. */
  async function open() {
    const online = createOnline({ client, copies, signals, socket: () => { throw new Error('No project is opened here') }, passkeys: { create: async () => ({}) as never, get: async () => ({}) as never } })
    opened.push(online)
    await online.refresh()
    const shelf = online.library.follow(await storage.tab())
    await exchanged(online)
    return { online, shelf, names: () => shelf.state.get().library.map(({ name }) => name).sort() }
  }
  return { browser, network, storage, copies, open }
}

/** Everything that was done is kept, and sent when there is a way. */
async function exchanged(...all: Online[]) {
  await settled()
  for (const online of all) await online.library.refresh()
  await settled()
}

async function two() {
  const { server, iPad } = await signedIn()
  const { code } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  const laptop = createBrowser(server, { address: '192.0.2.2' })
  await laptop.register({ invitation: code }, createPasskey(), 'Portable')
  return { server, iPad: deviceOf(server, iPad), laptop: deviceOf(server, laptop) }
}

const send = (change: Partial<LibraryChange>) => ({ had: [], put: [], removed: [], ...change })

test('what one device keeps in the library is on the other, with its changes and without what was removed', async () => {
  const { iPad, laptop } = await two()
  const [here, there] = [await iPad.open(), await laptop.open()]
  here.shelf.keepMine(chair)
  here.shelf.keepMine(brick)
  await exchanged(here.online, there.online)
  expect(there.shelf.state.get().library).toEqual(expect.arrayContaining([chair, brick]))

  there.shelf.keepMine({ ...chair, name: 'Chaise du salon' })
  there.shelf.forgetMine(brick.id)
  await exchanged(there.online, here.online)
  expect(here.names()).toEqual(['Chaise du salon'])
  // It is kept on each device, where the app finds it again without asking.
  expect([...iPad.storage.library.values()]).toEqual([{ ...chair, name: 'Chaise du salon' }])
})

test('two devices that add something at the same time both keep both', async () => {
  const { iPad, laptop } = await two()
  const [here, there] = [await iPad.open(), await laptop.open()]
  iPad.network.isCut = laptop.network.isCut = true
  here.shelf.keepMine(chair)
  there.shelf.keepMine(oak)
  await exchanged(here.online, there.online)
  expect([here.names(), there.names()]).toEqual([['Chaise bleue'], ['Chêne clair']])

  iPad.network.isCut = laptop.network.isCut = false
  await exchanged(here.online, there.online, here.online)
  expect([here.names(), there.names()]).toEqual([['Chaise bleue', 'Chêne clair'], ['Chaise bleue', 'Chêne clair']])
})

test('without a connection the library comes from this device, and what was done there leaves when the connection is back', async () => {
  const { iPad, laptop } = await two()
  const first = await iPad.open()
  first.shelf.keepMine(chair)
  first.shelf.keepMine(brick)
  await exchanged(first.online)

  iPad.network.isCut = true
  const offline = await iPad.open()
  expect(offline.names()).toEqual(['Brique rouge', 'Chaise bleue'])
  offline.shelf.keepMine(oak)
  offline.shelf.forgetMine(brick.id)
  await exchanged(offline.online)
  expect((await laptop.open()).names()).toEqual(['Brique rouge', 'Chaise bleue'])

  // The page was closed in the meantime: what is due was kept with the library.
  iPad.network.isCut = false
  const back = await iPad.open()
  expect(back.names()).toEqual(['Chaise bleue', 'Chêne clair'])
  expect((await laptop.open()).names()).toEqual(['Chaise bleue', 'Chêne clair'])
})

test('the library that a device had before it signed in joins that of the account', async () => {
  const { server, iPad } = await signedIn()
  const first = await deviceOf(server, iPad).open()
  first.shelf.keepMine(chair)
  first.shelf.keepMine(brick)
  await exchanged(first.online)
  first.shelf.forgetMine(brick.id)
  await exchanged(first.online)

  // The laptop holds the same finish since long ago. It keeps one more before anybody signs in on it.
  const laptop = deviceOf(server, createBrowser(server, { address: '192.0.2.2' }))
  laptop.storage.library.set(brick.id, brick)
  const alone = await laptop.open()
  alone.shelf.keepMine(oak)
  await exchanged(alone.online)
  expect(alone.names()).toEqual(['Brique rouge', 'Chêne clair'])
  const { code } = await iPad.ask<Invitation>('POST /api/devices/invitation')
  await laptop.browser.register({ invitation: code }, createPasskey(), 'Portable')
  const joined = await laptop.open()
  // What the account removed does not come back from a device that still held it.
  expect(joined.names()).toEqual(['Chaise bleue', 'Chêne clair'])
  await exchanged(first.online)
  expect(first.names()).toEqual(['Chaise bleue', 'Chêne clair'])
})

test('a device that only held something that the account removed lets it go, and a style can be kept again', async () => {
  const { server, iPad } = await signedIn()
  const after = async (change: Partial<LibraryChange>) => (await iPad.ask<{ library: Mine[] }>('POST /api/library', send(change))).library.toSorted((a, b) => a.name.localeCompare(b.name))
  expect(await after({ put: [brick, style] })).toEqual([brick, style])
  expect(await after({ removed: [brick.id, style.id] })).toEqual([])
  // Held since before the account knew this device.
  expect(await after({ had: [brick, oak] })).toEqual([oak])
  // The style of the drawings always has the same identifier.
  expect(await after({ put: [style] })).toEqual([oak, style])
  // Sent twice, as when the answer was lost.
  expect(await after({ put: [style] })).toEqual([oak, style])
  // What the account has wins over what a device held before it knew the account.
  expect(await after({ had: [{ ...oak, name: 'Chêne foncé' }] })).toEqual([oak, style])
  expect((await server.online.account.library.change(JSON.stringify(send({})))).library).toHaveLength(2)
})

test('the server keeps in the library only what a project would take, from who is signed in, on a page of today', async () => {
  const { server, iPad } = await signedIn()
  const refusals = async (...all: unknown[]) => Promise.all(all.map(async (mine) => (await iPad.ask('POST /api/library', send({ put: [mine as Mine] }))).code))
  expect(await refusals(
    { ...brick, finish: { pattern: 'marble', colour: '#fff' } },
    { ...brick, name: ' ' },
    { ...brick, name: 'a'.repeat(1001) },
    { ...brick, id: 'a/b' },
    { ...brick, finish: { ...brick.finish, more: 1 } },
    { ...brick, item: chair.item },
    { ...chair, item: { model: 'chair', scale: [1, 1] } },
    { ...chair, item: { model: 'chair', scale: [1, 1, 1, 1] } },
    { ...chair, item: { model: 'chair', scale: [1, 1, 1e9] } },
    { ...style, style: { font: 'comic' } },
    { id: 'x', name: 'x', kind: 'project' },
  )).toEqual(Array.from({ length: 11 }, () => 'refused'))
  expect((await iPad.ask('POST /api/library', { put: 'all' })).code).toBe('invalid')
  expect((await iPad.ask('POST /api/library', send({ removed: [{ id: 'a' } as never] }))).code).toBe('invalid')

  const many = Array.from({ length: 501 }, (_, n): Mine => ({ ...brick, id: `f${n}` }))
  const full = await iPad.ask('POST /api/library', send({ put: many }))
  expect([full.code, full.text]).toEqual(['full', expect.stringContaining('500 éléments')])
  // Nothing of what was refused is kept.
  expect(await iPad.ask('POST /api/library', send({}))).toEqual({ library: [] })

  for (const knows of [null, VERSION - 1]) {
    const old = createBrowser(server, { knows })
    old.cookie = iPad.cookie
    expect(await old.ask<Problem>('POST /api/library', send({ put: [brick] }))).toMatchObject({ code: 'outdated', text: expect.stringMatching(/^Votre bibliothèque demande la nouvelle version.*touchez « Recharger » sur la ligne « Nouvelle version prête »/) })
  }
  expect((await createBrowser(server).ask('POST /api/library', send({ put: [brick] }))).code).toBe('signed-out')
  expect((await iPad.send('POST /api/library', send({ put: [brick] }), { Origin: 'https://elsewhere.example' })).status).toBe(400)
  expect(await iPad.ask('POST /api/library', send({}))).toEqual({ library: [] })
})

test('the app says why the account does not take the library, and goes on with the one of the device', async () => {
  const { server, iPad } = await signedIn()
  const { online, shelf, names } = await deviceOf(server, iPad).open()
  shelf.keepMine({ ...brick, finish: { pattern: 'marble' as never, colour: '#fff' } })
  await exchanged(online)
  expect(online.library.state.get().refusal).toContain('Votre bibliothèque ne peut pas garder « Brique rouge » : ')
  expect(names()).toEqual(['Brique rouge'])
  shelf.forgetMine(brick.id)
  shelf.keepMine(oak)
  await exchanged(online)
  expect([online.library.state.get().refusal, names()]).toEqual([null, ['Chêne clair']])
})

test('what this device could not write down as due stays on it, and is not taken for a removal of the account', async () => {
  const { server, iPad } = await signedIn()
  const tablet = deviceOf(server, iPad)
  const { online, shelf, names } = await tablet.open()
  const { noteLibrary } = tablet.copies
  tablet.copies.noteLibrary = () => Promise.reject(new Error('No room on this device'))
  shelf.keepMine(brick)
  await settled()
  tablet.copies.noteLibrary = noteLibrary
  await exchanged(online)
  expect(names()).toEqual(['Brique rouge'])
  // Changed again once there is room, it reaches the account.
  shelf.keepMine({ ...brick, name: 'Brique du port' })
  await exchanged(online)
  expect((await iPad.ask<{ library: Mine[] }>('POST /api/library', send({}))).library.map(({ name }) => name)).toEqual(['Brique du port'])
})
