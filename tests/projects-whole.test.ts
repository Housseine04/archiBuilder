import { expect, test } from 'vitest'
import { readExtract, writeExtract } from '../src/around/file'
import { deviceExtracts, type ExtractStore } from '../src/app/around/extracts'
import { keepMaps } from '../src/app/around/keeping'
import { readFile } from '../src/app/projects/actions'
import { hasBeside, wholeCopy } from '../src/app/projects/file'
import type { Online } from '../src/online/online'
import type { Upload } from '../src/online/types'
import type { Project, Sheet } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { idOf, pictureId, type Cabinet } from '../src/sheets/files'
import type { Source } from '../src/sheets/types'
import { around, box, given, neighbour, town } from './around-town'
import { put, signedIn, type Browser } from './server-kit'

/** A project with sheets and surroundings leaves one browser in a file, or the server in a ZIP, and is the same in an empty browser. */

const MAPS = 'b5f0e2c4-1111-4222-8333-444455556666'
const source: Source = { corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false }
const plans = new File(['%PDF-1.7 plans\nwith lines\n'], 'plans.pdf', { type: 'application/pdf' })
const photo = new File([Uint8Array.of(0, 0, 0, 24), 'ftypheic a photo of a section'], 'IMG_1.HEIC', { type: 'image/heic' })
const extract = town({ id: MAPS, neighbours: [neighbour('hall', box(-6, 16, 12, 8), { height: 9 })], trees: [{ id: 'elm', at: [4, -20], height: 8 }] })

async function villa(): Promise<Project> {
  const start = sampleVilla()
  const sheet = async (id: string, file: File, page?: number): Promise<[string, Sheet]> =>
    [id, { id, name: `Feuille ${id}`, shows: { kind: 'unknown' }, size: [4, 3], file: { id: await idOf(file), name: file.name }, source: { ...source, ...(page !== undefined && { page }) } }]
  return {
    ...start, id: 'mine', name: 'Maison du Verger',
    sheets: { ...start.sheets, ...Object.fromEntries([await sheet('a', plans, 1), await sheet('b', plans, 2), await sheet('c', photo)]) },
    settings: {
      ...start.settings, north: given(90),
      // What the architect added and changed only shows over the maps.
      around: around({ extract: MAPS, at: [-7, -4.5], corrections: { hall: { height: 11 } }, own: { 'a-shed': { outline: [{ outer: box(-30, 5, 6, 4), holes: [] }], height: 3.2 }, 'a-elm': { at: [18, -22] } } }),
    },
  }
}

/** The pictures of a project: its originals, and what the iPad made of the photo that a laptop cannot open. */
async function picturesOf(): Promise<Map<string, Blob>> {
  const [straight, small] = [await pictureId(await idOf(photo), source, 'straight'), await pictureId(await idOf(photo), source, 'small')]
  return new Map<string, Blob>([
    [await idOf(plans), plans], [await idOf(photo), photo],
    [small, new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0), 'for the list'], { type: 'image/jpeg' })], [straight, new Blob([Uint8Array.of(0xff, 0xd8, 0xff, 0xe0), 'seen by all'], { type: 'image/jpeg' })],
  ])
}

/** What a browser keeps: the pictures of the sheets, and the maps beside each project. */
function browser(pictures = new Map<string, Blob>()) {
  const maps = new Map<string, ArrayBuffer>()
  const cabinet = { get: async (id: string) => pictures.get(id) ?? null, put: async (id: string, file: Blob) => void (pictures.has(id) || pictures.set(id, file)) } as unknown as Cabinet
  const store: ExtractStore = {
    get: async (name) => maps.get(name),
    put: async (name, bytes) => void maps.set(name, bytes),
    delete: async (name) => void maps.delete(name),
    names: async (start) => [...maps.keys()].filter((name) => name.startsWith(start)),
  }
  return { pictures, maps, cabinet, store }
}

const bytesOf = async (file: Blob) => [...new Uint8Array(await file.arrayBuffer())]

test('a copy of a project with sheets and surroundings brings all of it to an empty browser', async () => {
  const project = await villa()
  const here = browser(await picturesOf())
  const file = await writeExtract(extract)
  await deviceExtracts(here.store, project.id).keep(MAPS, file)
  const whole = await wholeCopy(project.name, { project, views: [] }, { get: here.cabinet.get, maps: deviceExtracts(here.store, project.id).read }, new Date(2027, 0, 1))
  expect(whole).toMatchObject({ missing: [], hasPictures: true, hasMaps: true, lacksMaps: false })
  expect(whole.file.name).toBe('Maison du Verger - 2027-01-01.archibuilder')

  const there = browser()
  const opened = await readFile(whole.file, there.cabinet)
  if (typeof opened === 'string') throw new Error(opened)
  expect([opened.project, opened.views]).toEqual([project, []])
  expect([...there.pictures.keys()]).toEqual([...here.pictures.keys()])
  // It is a project of its own there, with the maps beside it as if the place had been chosen on that device.
  await keepMaps('another', opened.project, opened.maps, null, there.store)
  const kept = (await deviceExtracts(there.store, 'another').read(MAPS))!
  expect(await bytesOf(kept)).toEqual(await bytesOf(file))
  const read = await readExtract(kept)
  expect([read.id, read.neighbours.map(({ id, height }) => [id, height]), read.trees]).toEqual([MAPS, [['hall', 9]], extract.trees])
})

test('a copy says when the maps stay behind, and the project still opens', async () => {
  const project = await villa()
  const here = browser(await picturesOf())
  const whole = await wholeCopy(project.name, { project, views: [] }, { get: here.cabinet.get, maps: deviceExtracts(here.store, project.id).read })
  expect(whole).toMatchObject({ hasMaps: false, lacksMaps: true, hasPictures: true })
  const there = browser()
  expect(await readFile(whole.file, there.cabinet)).toEqual({ project, views: [] })

  // Maps that are another file than the one of the project are left where they are.
  const maps = await writeExtract(extract)
  const other = { ...project, settings: { ...project.settings, around: { ...project.settings.around!, extract: 'other' } } }
  const mixed = await wholeCopy(project.name, { project: other, views: [] }, { get: async () => null, maps: async () => maps })
  const line = JSON.parse((await mixed.file.text()).split('\n')[0]!) as { files: Array<{ id: string }> }
  line.files[0]!.id = MAPS
  expect(await readFile(new File([JSON.stringify(line), '\n', maps], 'x.archibuilder'), there.cabinet)).toEqual({ project: other, views: [] })

  // Cut short on its way, in the maps: the pictures arrived, and the maps are not kept half.
  const full = await wholeCopy(project.name, { project, views: [] }, { get: here.cabinet.get, maps: async () => maps })
  const cut = browser()
  expect(await readFile(new File([full.file.slice(0, full.file.size - 3)], 'cut.archibuilder'), cut.cabinet)).toEqual({ project, views: [] })
  expect(cut.pictures.size).toBe(here.pictures.size)

  expect([hasBeside(project), hasBeside(sampleVilla()), hasBeside(null), hasBeside({ ...sampleVilla(), settings: project.settings })]).toEqual([true, false, false, true])
})

test('the maps of an opened copy go online with the project, and stay on this device when they cannot leave', async () => {
  const project = await villa()
  const maps = await writeExtract(extract)
  const calls: string[] = []
  let refusal: Error | null = null
  const files = {
    keepHere: async (to: string, id: string, file: Blob) => void calls.push(`here ${to} ${id} ${file.size}`),
    async send(to: string, file: File, { id }: { id: string }) {
      calls.push(`sent ${to} ${id} ${file.size} ${file.type}`)
      if (refusal) throw refusal
    },
  }
  await keepMaps('online-1', project, maps, { files } as unknown as Online)
  expect(calls).toEqual([`sent online-1 ${MAPS} ${maps.size} application/vnd.archibuilder.surroundings`])
  // Sending keeps a copy on this device first, and drops it when the server refuses the file.
  refusal = new Error('full')
  await keepMaps('online-1', project, maps, { files } as unknown as Online)
  expect(calls.slice(1)).toEqual([`sent online-1 ${MAPS} ${maps.size} application/vnd.archibuilder.surroundings`, `here online-1 ${MAPS} ${maps.size}`])
  await keepMaps('online-1', project, undefined, { files } as unknown as Online)
  expect(calls).toHaveLength(3)
  // A connection that never comes back does not hold the project.
  const never = { files: { send: () => new Promise(() => undefined) } } as unknown as Online
  await keepMaps('online-2', project, maps, never, undefined, 10)
})

async function upload(iPad: Browser, project: string, id: string, file: Blob, name: string) {
  const bytes = new Uint8Array(await file.arrayBuffer())
  const started = await iPad.ask<Upload>(`POST /api/projects/${project}/files`, { id, name, size: bytes.length })
  for (const n of started.missing) await iPad.send(`PUT /api/projects/${project}/files/${id}/pieces/${n}`, bytes.slice(n * started.pieceSize, (n + 1) * started.pieceSize))
}

test('the complete copy of an online project opens as it is, with its sheets and its maps', async () => {
  const { iPad } = await signedIn()
  const given = await villa()
  const id = await put(iPad, given)
  const project = { ...given, id }
  const pictures = await picturesOf()
  const maps = await writeExtract(extract)
  // Two sheets have a file of the same name, and one file is of no sheet.
  const names = ['plans.pdf', 'IMG_1.HEIC', 'Feuille c (vignette).jpg', 'Feuille c (redressée).jpg']
  for (const [at, [name, file]] of [...pictures].entries()) await upload(iPad, id, name, file, names[at]!)
  await upload(iPad, id, MAPS, maps, 'alentours.gz')
  await upload(iPad, id, crypto.randomUUID(), new Blob(['%PDF-1.7 of long ago']), 'plans.pdf')
  await iPad.ask(`POST /api/projects/${id}/changes`, { id: crypto.randomUUID(), base: 1, operation: { do: 'save', name: 'Esquisse' } })

  const zip = new File([await (await iPad.send(`GET /api/projects/${id}/copy`)).arrayBuffer()], 'Maison du Verger.zip')
  const there = browser()
  const opened = await readFile(zip, there.cabinet)
  if (typeof opened === 'string') throw new Error(opened)
  expect([opened.project, opened.views]).toEqual([project, []])
  // The versions and the steps stay in the ZIP, and the architect is told so.
  expect(opened.note).toContain('elles restent dans le fichier ZIP')
  expect(await zip.text()).toContain('versions/Esquisse.archibuilder')
  expect([...there.pictures.keys()].sort()).toEqual([...pictures.keys()].sort())
  expect(there.pictures.get(await idOf(photo))!.type).toBe('image/heic')
  expect(await bytesOf(there.pictures.get(await idOf(plans))!)).toEqual(await bytesOf(plans))
  expect(await bytesOf(opened.maps!)).toEqual(await bytesOf(maps))

  // The ZIP says itself what it is for.
  expect(await zip.text()).toContain('« Ouvrir un fichier », puis choisissez ce fichier ZIP tel quel')
})

test('a ZIP that is no complete copy is refused with what such a copy is, and one of before opens without its files', async () => {
  const refused = "Ce fichier ZIP n'est pas une copie complète faite par archiBuilder. Une telle copie s'ouvre telle qu'elle a été téléchargée, sans la décompresser."
  const { iPad } = await signedIn()
  const id = await put(iPad, await villa())
  const zip = new Uint8Array(await (await iPad.send(`GET /api/projects/${id}/copy`)).arrayBuffer())
  const there = browser()
  expect(await readFile(new File([zip.slice(0, zip.length - 30)], 'cut.zip'), there.cabinet)).toBe(refused)
  expect(await readFile(new File([Uint8Array.of(0x50, 0x4b, 3, 4), 'anything else'], 'other.zip'), there.cabinet)).toBe(refused)
  // Its list says that a name goes on after the end of the file.
  const long = zip.slice()
  new DataView(long.buffer).setUint16(new DataView(long.buffer).getUint32(long.length - 6, true) + 28, 60_000, true)
  expect(await readFile(new File([long], 'long.zip'), there.cabinet)).toBe(refused)
  // Another program made it again, and compressed what it holds.
  const packed = zip.slice()
  const list = new DataView(packed.buffer).getUint32(packed.length - 6, true)
  packed[list + 10] = 8
  expect(await readFile(new File([packed], 'packed.zip'), there.cabinet)).toBe(refused)

  // Without the list of its files, as before this list existed.
  const old = zip.slice()
  const at = new TextDecoder('latin1').decode(old).lastIndexOf('fichiers.json')
  old.set(new TextEncoder().encode('fichiers.jso_'), at)
  const opened = await readFile(new File([old], 'old.zip'), there.cabinet)
  expect(typeof opened === 'string' ? opened : [opened.project.name, opened.maps]).toEqual(['Maison du Verger', undefined])
})
