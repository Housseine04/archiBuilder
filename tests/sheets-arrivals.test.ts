import { beforeEach, expect, test, vi } from 'vitest'
import { apply, type Command, type Sheet } from '../src/project'
import { createArrivals } from '../src/app/sheets/arrivals'
import { createDrawer, type Drawer } from '../src/app/sheets/drawer'
import { nameOf, optionsOf, showsOf, valueOf } from '../src/app/sheets/shows'
import { idOf, pictureId } from '../src/sheets/files'
import type { Corners, Darkroom, SheetFiles, Source } from '../src/sheets/types'
import { sampleVilla } from '../src/samples/villa'
import { wholeHouse } from './whole-house'

const villa = sampleVilla()
const FOUND: Corners = [[10, 10], [390, 12], [388, 290], [12, 288]]

/** Makes no picture, but says what was asked of it: the content of a « picture » is the source that it was made with. */
function createFakes() {
  const kept = new Map<string, Blob>()
  /** What the server says to the next file. */
  const answer: { refusal: string | null } = { refusal: null }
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
    get: async (id) => kept.get(id) ?? null,
    async put(id, file, sending) {
      asked.push(`send ${file.name}`)
      sending?.progress?.(0.5)
      await new Promise((resolve) => setTimeout(resolve, 1))
      sending?.signal?.throwIfAborted()
      if (answer.refusal) throw new Error(answer.refusal)
      kept.set(id, file)
    },
    keep: async (id, made) => void kept.set(id, made),
  }
  return { asked, kept, answer, drawer: createDrawer(files, darkroom) }
}

/** The commands that the project would get. */
async function finished(arrivals: ReturnType<typeof createArrivals>): Promise<Command[]> {
  let all: Command[] = []
  expect(await arrivals.finish((commands) => { all = commands; return null })).toBe(true)
  return all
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
  const result = apply(villa, await finished(arrivals), 'architect')
  if (!result.ok) throw new Error(result.reason)
  const added = [first, third, last].map((card) => result.project.sheets[card!.id]!)
  expect(added).toMatchObject([
    { name: 'Plans du rez, page 1', size: [380, 278], shows: { kind: 'plan' } }, { name: 'Plans du rez, page 3' }, { name: 'Feuille 2', shows: { kind: 'unknown' } },
  ])
  // Nothing says the scale yet, and nothing is supposed.
  expect(added.every((sheet) => sheet.placed === undefined)).toBe(true)
  // Two pages, one file.
  expect(added.map(({ file }) => file!.name)).toEqual(['Plans du rez.pdf', 'Plans du rez.pdf', 'IMG_0042.JPG'])
  expect(added[0]!.file!.id).toBe(added[1]!.file!.id)
  expect(fakes.asked.filter((name) => name.startsWith('send'))).toEqual(['send Plans du rez.pdf', 'send IMG_0042.JPG'])
  expect(await (await drawer.open(added[2]!))!.original.text()).toBe('photo')
})

test('a file that does not open says why, and the others arrive', async () => {
  const arrivals = await arrived([new File([''], 'broken.pdf'), new File(['scan'], 'scan.tif', { type: 'image/tiff' }), photo])
  const [broken, tiff, good] = arrivals.state.get().cards
  expect(broken).toMatchObject({ failure: 'Ce fichier ne s\'ouvre pas.', isKept: false })
  // Safari would show it, and the laptop would not.
  expect(tiff).toMatchObject({ isKept: false, failure: 'Cette image ne peut pas être ajoutée. Il faut un PDF, ou une image JPEG, PNG, WebP ou HEIC.' })
  expect(good).toMatchObject({ failure: null, isKept: true })
  expect(await finished(arrivals)).toHaveLength(1)
})

test('a file that the server refuses says why, nothing is added, and the same touch works once it is settled', async () => {
  const arrivals = await arrived([pdf, photo])
  const add = vi.fn(() => null)
  fakes.answer.refusal = "Il n'y a plus assez de place."
  expect(await arrivals.finish(add)).toBe(false)
  expect(arrivals.state.get()).toMatchObject({ refusal: "« Plans du rez.pdf » : Il n'y a plus assez de place.", adding: null })
  fakes.answer.refusal = null
  expect(await arrivals.finish(add)).toBe(true)
  expect(add).toHaveBeenCalledTimes(1)
  expect(arrivals.state.get().refusal).toBe(null)
})

test('« Arrêter » while a file is on its way: nothing is added, without a word, and everything is still there', async () => {
  const arrivals = await arrived([photo])
  const shares: Array<number | null> = []
  arrivals.state.subscribe(() => {
    const { adding } = arrivals.state.get()
    if (adding) shares.push(adding.sent)
    if (adding?.sent === 0.5) arrivals.stop()
  })
  const add = vi.fn(() => null)
  expect(await arrivals.finish(add)).toBe(false)
  expect(shares).toContain(0.5)
  expect(add).not.toHaveBeenCalled()
  expect(arrivals.state.get()).toMatchObject({ refusal: null, adding: null, cards: [{ isKept: true }] })
})

test('two turns in a row: the picture that stays is the one of the last', async () => {
  const arrivals = await arrived([photo])
  const { id, source } = arrivals.state.get().cards[0]!
  const once: Source = { ...source!, corners: [FOUND[3], FOUND[0], FOUND[1], FOUND[2]] }
  const twice: Source = { ...source!, corners: [FOUND[2], FOUND[3], FOUND[0], FOUND[1]] }
  arrivals.recut(id, once)
  arrivals.recut(id, twice)
  expect(await finished(arrivals)).toMatchObject([{ entry: { source: twice } }])
  expect(await arrivals.state.get().cards[0]!.picture!.text()).toBe(JSON.stringify(twice.corners))
})

test('other corners get their own picture, and after « Annuler » the former one is still there', async () => {
  const arrivals = await arrived([photo])
  await finished(arrivals)
  const { id, source } = arrivals.state.get().cards[0]!
  const sheet: Sheet = { id, name: 'Feuille 1', shows: { kind: 'unknown' }, source: source!, file: { id: await idOf(photo), name: photo.name } }
  const made = () => fakes.asked.filter((name) => name === 'straighten').length
  expect(await (await drawer.open(sheet))!.straight.text()).toBe(JSON.stringify(FOUND))
  expect(made()).toBe(1)
  const other: Source = { ...source!, corners: [[0, 0], [400, 0], [400, 300], [0, 300]] }
  // The reader and the plan ask for it at the same time.
  const [file] = await Promise.all([drawer.open({ ...sheet, source: other }), drawer.open({ ...sheet, source: other })])
  expect(await file!.straight.text()).toBe(JSON.stringify(other.corners))
  await drawer.open(sheet)
  expect(made()).toBe(2)
  expect(await drawer.open({ ...sheet, file: { id: 'of another device', name: 'plan.pdf' } })).toBeNull()
})

test('on a device that has only the original, the small picture is made with the straight one', async () => {
  const file = { id: await idOf(photo), name: photo.name }
  const source: Source = { corners: FOUND, evened: true }
  fakes.kept.set(file.id, photo)
  const sheet: Sheet = { id: 'a', name: 'Feuille 1', shows: { kind: 'unknown' }, source, file }
  expect(await Promise.all([drawer.small(sheet), drawer.small(sheet)])).not.toContain(null)
  expect(fakes.asked).toEqual(['straighten'])
  expect([...fakes.kept.keys()]).toEqual([file.id, await pictureId(file.id, source, 'straight'), await pictureId(file.id, source, 'small')])
  expect(await drawer.small({ id: 'b', name: 'Named only', shows: { kind: 'unknown' } })).toBeNull()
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
  // A flat roof has no plan of its own, unless a sheet already shows it.
  expect(options.map(({ name }) => name)).not.toContain('Plan de toiture')
  const shown = { ...project, sheets: { a: { id: 'a', name: 'Toit', shows: { kind: 'roof' } } } } as typeof project
  expect(optionsOf(shown)[0]).toEqual({ value: 'roof', name: 'Plan de toiture', group: 'Plans' })
  expect(optionsOf(wholeHouse()).map(({ name }) => name)).toContain('Plan de toiture')
  expect([valueOf(showsOf('roof')), nameOf(wholeHouse(), showsOf('roof'))]).toEqual(['roof', 'Plan de toiture'])
})
