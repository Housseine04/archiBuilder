import { expect, test } from 'vitest'
import type { Kept } from '../src/app/keep'
import { keptHere } from '../src/app/opening'
import type { Part } from '../src/app/part'
import { add } from '../src/app/projects/actions'
import { createBringer, isLeaving } from '../src/app/projects/bring'
import { forgetSheets } from '../src/app/sheets/used'
import { createStore } from '../src/app/store'
import { Lost, Refused } from '../src/online/api'
import type { Online } from '../src/online/online'
import type { ProjectCard } from '../src/online/types'
import { emptyProject, type Project } from '../src/project'
import { filesOf, type Cabinet } from '../src/sheets/files'
import { device, settled } from './projects-memory'

const full = () => new Refused({ code: 'full', text: "Il n'y a plus de place." })

/** What is online, and the devices that send there. Each step can fail: before it, or after it, when only the answer is lost. */
function service() {
  const there = new Map<string, { card: ProjectCard; project: Project; version: number; files: number }>()
  const fails: Partial<Record<'put' | 'answer' | 'files', Error>> = {}
  const state = createStore({ cards: [] as readonly ProjectCard[] })
  /** What the list says once the server has answered. */
  const read = () => state.set({ cards: [...there.values()].map(({ card }) => card) })
  const online = {
    state,
    client: { ask: async (_: string, { at }: { at: { id: string } }) => ({ version: there.get(at.id)!.version }) },
    async bring(project: Project) {
      if (fails.put) throw fails.put
      const card = { id: project.id, name: project.name, created: 1, changed: 1, isArchived: false, removed: null, used: 0 }
      if (!there.has(project.id)) there.set(project.id, { card, project, version: 1, files: 0 })
      if (fails.answer) throw fails.answer
      read()
    },
    async remove(id: string) {
      const one = there.get(id)!
      one.card = { ...one.card, removed: { at: 1, ends: 2 } }
      read()
    },
  } as unknown as Online
  const files: Part = { keeping: { async brought(_, to) { if (fails.files) throw fails.files; there.get(to)!.files++ } } }
  const names = () => [...there.values()].filter(({ card }) => !card.removed).map(({ project }) => project.name)
  return { online, there, fails, files, read, names }
}

async function start() {
  const { tab, kept } = device()
  const server = service()
  /** The app opened on this device, now or later. */
  const open = async () => {
    const shelf = await tab()
    const bringer = createBringer(shelf, server.online, [{}, server.files])
    const now = (id: string) => shelf.state.get().all.get(id)!
    /** As the list shows them under « Sur cet appareil seulement ». */
    const here = () => keptHere(shelf.state.get().all.values()).filter((one) => !isLeaving(one, server.online.state.get().cards)).map(({ project }) => project!.name)
    const change = (id: string, name: string) => shelf.put({ ...now(id), project: { ...now(id).project!, name }, changed: now(id).changed + 1 })
    return { shelf, bringer, now, here, change }
  }
  const app = await open()
  const id = add(app.shelf, emptyProject('x', 'Maison des Tilleuls'))
  return { ...server, ...app, kept, id, open }
}

test('a project goes online, and leaves this device once everything has arrived', async () => {
  const { bringer, id, names, here, there, now } = await start()
  const as = await bringer.bring(id)
  expect([names(), here(), there.get(as)!.files, now(id).removed !== null]).toEqual([['Maison des Tilleuls'], [], 1, true])
})

test('without room for the files it is in one list only, and the next attempt goes on with the same one', async () => {
  const { bringer, id, names, here, there, fails } = await start()
  fails.files = full()
  await expect(bringer.bring(id)).rejects.toThrow()
  expect([names(), here()]).toEqual([['Maison des Tilleuls'], []])
  // Asked once by the app itself: without room, it does not ask again for ever.
  let asked = 0
  Object.defineProperty(fails, 'files', { get: () => { asked++; return full() }, configurable: true })
  for (let i = 0; i < 3; i++) await bringer.settle(undefined)
  expect(asked).toBe(2)
  Object.defineProperty(fails, 'files', { value: undefined })
  await bringer.bring(id)
  expect([there.size, names(), here()]).toEqual([1, ['Maison des Tilleuls'], []])
})

test('the page was closed while the files were sent: the app opened again ends it by itself', async () => {
  const { bringer, id, names, there, fails, open } = await start()
  fails.files = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  await settled()
  const again = await open()
  expect([names(), again.here()]).toEqual([['Maison des Tilleuls'], []])
  fails.files = undefined
  await again.bringer.settle(undefined)
  expect([there.size, [...there.values()][0]!.files, again.here(), again.now(id).removed !== null]).toEqual([1, 1, [], true])
})

test('a project that arrived without its answer is recognised when the list comes back', async () => {
  const { bringer, id, names, here, there, fails, read } = await start()
  fails.answer = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  fails.answer = undefined
  // Until then it is where the architect was told: on this device.
  expect(here()).toEqual(['Maison des Tilleuls'])
  read()
  await bringer.settle(undefined)
  expect([there.size, names(), here()]).toEqual([1, ['Maison des Tilleuls'], []])
})

test('worked on here since, the one of this device is the good one, and there is no other', async () => {
  const { bringer, id, names, here, fails, read, change } = await start()
  fails.answer = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  fails.answer = undefined
  change(id, 'Maison agrandie')
  read()
  await bringer.settle(id)
  expect([names(), here()]).toEqual([[], ['Maison agrandie']])
  await bringer.bring(id)
  expect([names(), here()]).toEqual([['Maison agrandie'], []])
})

test('open on this device, it is not taken away under the hand', async () => {
  const { bringer, id, names, here, fails, read } = await start()
  fails.answer = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  read()
  await bringer.settle(id)
  expect([names(), here()]).toEqual([[], ['Maison des Tilleuls']])
})

test('worked on in both places, both stay', async () => {
  const { bringer, id, names, here, there, fails, read, change } = await start()
  fails.answer = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  const [one] = there.values()
  Object.assign(one!, { version: 2, project: { ...one!.project, name: 'Maison vue au chantier' } })
  change(id, 'Maison agrandie')
  read()
  await bringer.settle(undefined)
  expect([names(), here()]).toEqual([['Maison vue au chantier'], ['Maison agrandie']])
})

test('a project that never arrived stays on this device, and is not sent without being asked', async () => {
  const { bringer, id, names, here, now, fails, read } = await start()
  fails.put = new Lost()
  await expect(bringer.bring(id)).rejects.toThrow()
  fails.put = undefined
  read()
  await bringer.settle(undefined)
  expect([names(), here(), now(id).sent]).toEqual([[], ['Maison des Tilleuls'], undefined])
})

test('when the account leaves this device, so do the projects that went online, with the pictures that no other one needs', async () => {
  const { bringer, id, shelf, kept } = await start()
  const picture = (name: string): Project['sheets'] =>
    ({ [name]: { id: name, name, shows: { kind: 'unknown' }, size: [4, 3], file: { id: `file-${name}`, name: `${name}.jpg` }, source: { corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false } } })
  const put = (one: string, sheets: Project['sheets']) => shelf.put({ ...shelf.state.get().all.get(one)!, project: { ...shelf.state.get().all.get(one)!.project!, sheets } })
  const other = add(shelf, emptyProject('y', 'Atelier du Verger'))
  put(id, { ...picture('own'), ...picture('shared') })
  put(other, picture('shared'))
  const deleted = add(shelf, emptyProject('z', 'Essai'))
  shelf.put({ ...shelf.state.get().all.get(deleted)!, removed: Date.now() })
  await bringer.bring(id)
  const gone = [shelf.state.get().all.get(id)!] as Kept[]
  // There is no database for the pictures outside of a browser: they are tried below.
  await bringer.forget().catch(() => undefined)
  await settled()
  // What was only ever here stays, also what was deleted and can be taken back.
  expect([...kept.keys()].sort()).toEqual([other, deleted].sort())

  // Each sheet has its file, its straight picture and its small one.
  const files = new Set(await filesOf({ ...picture('own'), ...picture('shared') }))
  expect(files.size).toBe(6)
  await forgetSheets(gone, shelf, { remove: async (name) => void files.delete(name) } as Cabinet)
  expect([...files].sort()).toEqual((await filesOf(picture('shared'))).sort())
})
