import { expect, test } from 'vitest'
import { readFile } from '../src/app/projects/actions'
import { copyOf, parted } from '../src/app/projects/file'
import type { Project, Sheet } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { idOf, pictureId, type Cabinet } from '../src/sheets/files'
import { pack } from '../src/sheets/packing'
import type { Source } from '../src/sheets/types'

const source: Source = { corners: [[0, 0], [4, 0], [4, 3], [0, 3]], evened: false }
const plans = new File(['%PDF plans\nwith lines\n'], 'plans.pdf', { type: 'application/pdf' })
const photo = new File(['a photo'], 'IMG_1.HEIC', { type: 'image/heic' })

async function villaWith(...sheets: Array<[id: string, file: File, page?: number]>): Promise<Project> {
  const villa = sampleVilla()
  const entries = await Promise.all(sheets.map(async ([id, file, page]): Promise<[string, Sheet]> =>
    [id, { id, name: `Feuille ${id}`, shows: { kind: 'unknown' }, size: [4, 3], file: { id: await idOf(file), name: file.name }, source: { ...source, ...(page !== undefined && { page }) } }]))
  return { ...villa, name: 'Maison du Verger', sheets: { ...villa.sheets, ...Object.fromEntries(entries) } }
}

/** What a device holds. */
const shelfOf = (files: Map<string, Blob>) => ({ get: async (id: string) => files.get(id) ?? null, put: async (id: string, file: Blob) => void (files.has(id) || files.set(id, file)) }) as unknown as Cabinet

test('a copy brings the pictures of its sheets to another device, each file once', async () => {
  const project = await villaWith(['a', plans, 1], ['b', plans, 2], ['c', photo])
  const [straight, small] = [await pictureId(await idOf(photo), source, 'straight'), await pictureId(await idOf(photo), source, 'small')]
  const here = new Map<string, Blob>([[await idOf(plans), plans], [await idOf(photo), photo], [small, new Blob(['for the list'])], [straight, new Blob(['seen by all'], { type: 'image/jpeg' })]])
  const { files, missing } = await pack(project.sheets, shelfOf(here).get)
  expect(missing).toEqual([])
  const file = copyOf(project.name, { project, views: [] }, new Date(2027, 0, 1), files)
  const there = new Map<string, Blob>()
  expect(await readFile(file, shelfOf(there))).toEqual({ project, views: [] })
  expect([...there.keys()]).toEqual([...here.keys()])
  // The PDF has line ends of its own.
  expect(await there.get(await idOf(plans))!.text()).toBe('%PDF plans\nwith lines\n')
  // A laptop does not open a HEIC photo: it shows what the iPad made of it.
  expect(there.get(straight)!.type).toBe('image/jpeg')
})

test('the sheets that stay behind are named, with the reason', async () => {
  const [small, large] = [new File(['12345'], 'small.jpg', { type: 'image/jpeg' }), new File(['1234567890'], 'large.jpg', { type: 'image/jpeg' })]
  const project = await villaWith(['a', small], ['b', large], ['c', photo], ['d', small, 2])
  const here = new Map([[await idOf(small), small], [await idOf(large), large]])
  // 5 + 10 = 15 bytes are too many for 12. The second sheet of the small file weighs nothing more.
  const { files, missing } = await pack(project.sheets, shelfOf(here).get, 12)
  expect(files.map(({ id }) => id)).toEqual([await idOf(small)])
  expect(missing).toEqual([{ name: 'Feuille b', why: 'heavy' }, { name: 'Feuille c', why: 'absent' }])
})

test('the sheets that the sample only names are no missing pictures', async () => {
  expect(await pack(sampleVilla().sheets, async () => null)).toEqual({ files: [], missing: [] })
})

test('pictures that are damaged or that belong to no sheet are left out, and the project opens', async () => {
  const project = await villaWith(['a', plans, 1], ['b', photo])
  const copy = { project, views: [] }
  const other = new Blob(['of another project'])
  const files = [{ id: await idOf(plans), file: new Blob(['not the same bytes']) }, { id: await idOf(other), file: other }, { id: await idOf(photo), file: photo }]
  const there = new Map<string, Blob>()
  expect(await readFile(copyOf(project.name, copy, new Date(), files), shelfOf(there))).toEqual(copy)
  expect([...there.keys()]).toEqual([await idOf(photo)])
  // Cut short on its way, in the last picture.
  const whole = copyOf(project.name, copy, new Date(), files.slice(2))
  const cut = new Map<string, Blob>()
  expect(await readFile(new File([whole.slice(0, whole.size - 3)], 'cut.archibuilder'), shelfOf(cut))).toEqual(copy)
  expect(cut.size).toBe(0)
})

test('the first line ends where it ends, also beyond a megabyte and after accents', async () => {
  const line = `{"${'é'.repeat(699_998)}"}`
  const { line: first, rest } = await parted(new Blob([line, '\n', 'rest\nof it']))
  // « é » takes 2 bytes.
  expect(first.size).toBe(1_400_000)
  expect(await rest.text()).toBe('rest\nof it')
  expect((await parted(new Blob(['one line']))).line.size).toBe(8)
})
