import { beforeEach, expect, test } from 'vitest'
import { apply, type Sheet } from '../src/project'
import { createArrivals } from '../src/app/sheets/arrivals'
import { createDrawer, type Drawer } from '../src/app/sheets/drawer'
import { nameOf, optionsOf, showsOf, valueOf } from '../src/app/sheets/shows'
import type { Corners, Darkroom, SheetFile, SheetFiles, Source } from '../src/sheets/types'
import { sampleVilla } from '../src/samples/villa'

const villa = sampleVilla()
const FOUND: Corners = [[10, 10], [390, 12], [388, 290], [12, 288]]

/** Makes no picture, but says what was asked of it: the content of a « picture » is the source that it was made with. */
function createFakes() {
  const kept = new Map<string, SheetFile>()
  const asked: string[] = []
  let busy = 0
  async function work<T>(name: string, make: () => T): Promise<T> {
    expect(++busy, 'one picture at a time').toBe(1)
    asked.push(name)
    await new Promise((resolve) => setTimeout(resolve, 1))
    busy--
    return make()
  }
  const darkroom: Darkroom = {
    pages: (file) => work('pages', () => {
      if ((file as File).name.startsWith('broken')) throw new Error('Ce fichier ne s\'ouvre pas.')
      return (file as File).name.endsWith('.pdf') ? 3 : 1
    }),
    look: (file, page) => work(`look ${page}`, () => ({ size: { width: 400, height: 300 }, found: file.type === 'image/jpeg' ? FOUND : null, isVector: false, advice: [], preview: new Blob() })),
    straighten: (_, source, most) => work(most === Infinity ? 'straighten' : 'trial', () => ({ size: { width: 380, height: 278 }, picture: new Blob([JSON.stringify(source.corners)]), small: new Blob() })),
    sharpen: () => Promise.reject(new Error('not asked here')),
    dispose() {},
  }
  const files: SheetFiles = {
    put: async (_, sheet, file) => void kept.set(sheet, file),
    get: async (_, sheet) => kept.get(sheet) ?? null,
    remove: async (_, sheet) => void kept.delete(sheet),
    list: async () => [...kept.keys()],
  }
  return { asked, kept, drawer: createDrawer('p', files, darkroom) }
}

const pdf = new File(['pdf'], 'Plans du rez.pdf', { type: 'application/pdf' })
const photo = new File(['photo'], 'IMG_0042.JPG', { type: 'image/jpeg' })

let fakes: ReturnType<typeof createFakes>
let drawer: Drawer
beforeEach(() => {
  fakes = createFakes()
  drawer = fakes.drawer
})

/** Until every card has its picture, or the reason why not. */
async function arrived(names: File[], known = 0) {
  const arrivals = createArrivals(drawer, known)
  arrivals.take(names)
  await expect.poll(() => arrivals.state.get().cards.every(({ picture, failure }) => picture || failure)).toBe(true)
  return arrivals
}

test('a PDF gives one card for each page, a photo one card, in the order given', async () => {
  const { state } = await arrived([pdf, photo], 4)
  expect(state.get().cards.map(({ name, page }) => [name, page])).toEqual([
    ['Plans du rez, page 1', 1], ['Plans du rez, page 2', 2], ['Plans du rez, page 3', 3],
    // The name that the tablet gave says nothing. The project has 4 sheets, the PDF is the fifth file, this is the sixth.
    ['Feuille 6', null],
  ])
})

test('a photo is straightened and evened at once, a page is left as it is', async () => {
  const { state } = await arrived([pdf, photo])
  const { cards } = state.get()
  expect(cards[0]!.source).toEqual({ page: 1, corners: [[0, 0], [400, 0], [400, 300], [0, 300]], evened: false })
  expect(cards[3]!.source).toEqual({ corners: FOUND, evened: true })
  expect(await cards[3]!.picture!.text()).toBe(JSON.stringify(FOUND))
})

test('what was chosen becomes sheets in one step, with the originals kept', async () => {
  const arrivals = await arrived([pdf, photo])
  const [first, second, third, last] = arrivals.state.get().cards
  arrivals.change(first!.id, { shows: { kind: 'plan', storey: Object.keys(villa.storeys)[0]! } })
  arrivals.change(second!.id, { isKept: false })
  arrivals.change(third!.id, { isKept: false })
  const commands = await arrivals.finish()
  const result = apply(villa, commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  const added = Object.values(result.project.sheets).filter(({ id }) => id === first!.id || id === last!.id)
  expect(added).toMatchObject([{ name: 'Plans du rez, page 1', size: [380, 278], shows: { kind: 'plan' } }, { name: 'Feuille 2', shows: { kind: 'unknown' } }])
  // Nothing says the scale yet, and nothing is supposed.
  expect(added.every((sheet) => sheet.placed === undefined)).toBe(true)
  expect([...fakes.kept.keys()]).toEqual([first!.id, last!.id])
  expect(fakes.kept.get(last!.id)!.original).toBe(photo)
})

test('a file that does not open says why, and the others arrive', async () => {
  const arrivals = await arrived([new File([''], 'broken.pdf'), photo])
  const [broken, good] = arrivals.state.get().cards
  expect(broken).toMatchObject({ failure: 'Ce fichier ne s\'ouvre pas.', isKept: false })
  expect(good).toMatchObject({ failure: null, isKept: true })
  expect(await arrivals.finish()).toHaveLength(1)
})

test('two turns in a row: the picture that stays is the one of the last', async () => {
  const arrivals = await arrived([photo])
  const { id, source } = arrivals.state.get().cards[0]!
  const once: Source = { ...source!, corners: [FOUND[3], FOUND[0], FOUND[1], FOUND[2]] }
  const twice: Source = { ...source!, corners: [FOUND[2], FOUND[3], FOUND[0], FOUND[1]] }
  arrivals.recut(id, once)
  arrivals.recut(id, twice)
  await arrivals.finish()
  expect(await arrivals.state.get().cards[0]!.picture!.text()).toBe(JSON.stringify(twice.corners))
  expect(fakes.kept.get(id)!.source).toEqual(twice)
})

test('after « Annuler » on the corners, the picture is made again with the corners that came back', async () => {
  const arrivals = await arrived([photo])
  await arrivals.finish()
  const { id, source } = arrivals.state.get().cards[0]!
  const sheet: Sheet = { id, name: 'Feuille 1', shows: { kind: 'unknown' }, source: source! }
  await drawer.open(sheet)
  expect(fakes.asked.filter((name) => name === 'straighten')).toHaveLength(1)
  const other: Source = { ...source!, corners: [[0, 0], [400, 0], [400, 300], [0, 300]] }
  const file = await drawer.open({ ...sheet, source: other })
  expect(await file!.straight.text()).toBe(JSON.stringify(other.corners))
  expect(file!.original).toBe(photo)
  expect(await drawer.open({ ...sheet, id: 'of another device' })).toBeNull()
})

test('a sheet shows a storey, a section, a façade, or nothing yet', () => {
  const project = villa
  const options = optionsOf(project)
  for (const { value, name } of options) {
    expect(valueOf(showsOf(value))).toBe(value)
    expect(nameOf(project, showsOf(value))).toBe(name)
  }
  expect(options.length).toBeGreaterThan(Object.keys(project.storeys).length)
  expect(nameOf(project, showsOf(null))).toBe('À préciser')
})
