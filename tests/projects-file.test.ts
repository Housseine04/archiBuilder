import { expect, test } from 'vitest'
import { blank, contentOf } from '../src/app/desk'
import { VERSION, type SavedView } from '../src/app/keep'
import { add, duplicate, nameOf, needsCopy, readFile, rename } from '../src/app/projects/actions'
import { dayText } from '../src/app/projects/card'
import { copyOf, readCopy } from '../src/app/projects/file'
import type { Project } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { device } from './projects-memory'

const view: SavedView = {
  id: 'v1', name: 'Matin', camera: { position: [12, -9, 6], target: [5, 4, 1.5], field: 40 },
  display: { furniture: true, labels: false, storey: null, apart: 0, cut: { kind: 'horizontal', height: 4.2 }, sun: { date: new Date('2027-03-21T08:30:00Z') } },
}
const villa = () => ({ ...sampleVilla(), id: 'mine', name: 'Maison des Tilleuls' })
const text = (project: unknown, change: object = {}) => JSON.stringify({ format: 'archibuilder', version: VERSION, project, views: [], ...change })

const OTHER = "Ce fichier n'est pas un projet archiBuilder."
const DAMAGED = "Ce fichier est endommagé : le projet ne peut pas être ouvert. Rien n'a été changé sur cet appareil."
const NEWER = "Ce fichier vient d'une version plus récente d'archiBuilder. Rechargez la page, puis ouvrez-le à nouveau."

test('a copy holds the whole project and its views, under the name of the project and the day', async () => {
  const file = copyOf('Maison des Tilleuls', { project: villa(), views: [view] }, new Date(2027, 0, 9))
  expect(file.name).toBe('Maison des Tilleuls - 2027-01-09.archibuilder')
  expect(readCopy(await file.text())).toEqual({ project: villa(), views: [view] })
})

test('a copy holds the surroundings as the architect changed them, and refuses those that no gesture makes', async () => {
  const given = { status: 'confirmed', value: 21, origin: { kind: 'architect' } }
  const around = (own: object) => ({
    extract: 'carte', at: [0, 0], zero: given, heights: { storey: given, building: given, tree: given }, credits: [],
    corrections: { voisin: { height: 7, outline: [{ outer: [[40, 0], [52, 0], [52, 9], [40, 9]], holes: [] }] }, arbre: { moved: [2, -1] } }, own,
  })
  const placed = (own: object) => ({ ...villa(), settings: { ...villa().settings, around: around(own) } }) as unknown as Project
  const project = placed({ 'a-1': { outline: [{ outer: [[0, 40], [9, 40], [9, 52]], holes: [] }], height: 6 }, 'a-2': { at: [18, -22] } })
  expect(readCopy(await copyOf('Essai', { project, views: [] }).text())).toEqual({ project, views: [] })
  // The app of before these changes wrote version 3 and would misread them: it takes this copy for a newer one, and asks to reload the page.
  expect(JSON.parse(await copyOf('Essai', { project, views: [] }).text()).version).toBeGreaterThan(3)
  expect(readCopy(text(placed({ 'a-1': { outline: [{ outer: [[0, 40], [9, 40], [0, 52], [9, 52]], holes: [] }] } })))).toBe(DAMAGED)
  expect(readCopy(text(placed({ 'a-1': { at: [1e300, 0] } })))).toBe(DAMAGED)
})

test('what was not answered yet is still unknown in a copy', async () => {
  const project = incompleteVilla()
  expect(readCopy(await copyOf('Essai', { project, views: [] }).text())).toEqual({ project, views: [] })
})

test('a file that is not a project is refused', () => {
  for (const content of ['', 'bonjour', '[]', 'null', '42', '{"format":"autre"}', JSON.stringify(villa())]) expect(readCopy(content)).toBe(OTHER)
})

test('a damaged copy is refused: cut short, without a part, with a figure that is none, or with a wall that lost its composition', () => {
  const whole = text(villa())
  const broken = (change: (project: Project) => void) => {
    const project = villa()
    change(project)
    return text(project)
  }
  const files = [
    whole.slice(0, 5000), whole.slice(0, -1),
    text(null), text('villa'), text({}),
    broken((project) => { delete (project as Partial<Project>).elements }),
    broken((project) => { project.globals['door-height']!.value = { status: 'confirmed', value: '2,10' as unknown as number, origin: { kind: 'architect' } } }),
    broken((project) => { project.assemblies = {} }),
    broken((project) => { project.name = ' ' }),
    broken((project) => { (project.elements as Record<string, unknown>)['x'] = null }),
    text(villa(), { views: [{ ...view, camera: null }] }),
    text(villa(), { views: 'none' }),
  ]
  expect(files.map(readCopy)).toEqual(files.map(() => DAMAGED))
})

test('a copy made by a newer version of the app is refused and says so', () => {
  expect(readCopy(text(villa(), { version: VERSION + 1 }))).toBe(NEWER)
  expect(readCopy(text({ ...villa(), format: 2 }))).toBe(NEWER)
  expect(readCopy(text({ what: 'nobody knows yet' }, { version: VERSION + 1 }))).toBe(NEWER)
})

test('opening a file adds a project and never replaces the one it was copied from', async () => {
  const shelf = await device().tab()
  const file = copyOf('Maison des Tilleuls', { project: villa(), views: [view] })
  const copy = await readFile(file)
  if (typeof copy === 'string') throw new Error(copy)
  const [one, two] = [add(shelf, copy.project, copy.views), add(shelf, copy.project, copy.views)]
  expect(one).not.toBe(two)
  const kept = shelf.state.get().all.get(two)!
  expect(kept.project).toEqual({ ...villa(), id: two })
  expect(kept).toMatchObject({ example: null, views: [view], uncopied: 0 })

  expect(await readFile(new File(['bonjour'], 'note.txt'))).toBe(OTHER)
  expect(shelf.state.get().all.size).toBe(2)
})

test('an example can be duplicated into a project of its own', async () => {
  const shelf = await device().tab()
  const id = duplicate(shelf, { ...blank('villa', 'villa', null), views: [view] })
  const kept = shelf.state.get().all.get(id)!
  expect([nameOf(kept), kept.example, kept.views]).toEqual(["Villa d'exemple (copie)", null, [view]])
  expect(contentOf(kept).elements).toEqual(sampleVilla().elements)
})

test('a project takes another name, and refuses an empty one in the words of the core', async () => {
  const shelf = await device().tab()
  const id = duplicate(shelf, blank('villa', 'villa', null))
  const kept = () => shelf.state.get().all.get(id)!
  expect(rename(shelf, null, kept(), ' Atelier du Verger ')).toBeNull()
  expect(nameOf(kept())).toBe('Atelier du Verger')
  expect(rename(shelf, null, kept(), ' ')).toMatch(/texte non vide/)
  expect(nameOf(kept())).toBe('Atelier du Verger')
})

test('a copy is asked for after many changes, never for an example', () => {
  const mine = blank('mine', null, villa())
  expect([0, 49, 50].map((uncopied) => needsCopy({ ...mine, uncopied }))).toEqual([false, false, true])
  expect(needsCopy({ ...blank('villa', 'villa', null), uncopied: 80 })).toBe(false)
})

test('the date of a project is written as one says it', () => {
  const now = new Date(2027, 2, 4, 18, 0)
  expect(dayText(new Date(2027, 2, 4, 9, 5).getTime(), now)).toBe("aujourd'hui à 09:05")
  expect(dayText(new Date(2027, 2, 1, 9, 5).getTime(), now)).toBe('1 mars')
  expect(dayText(new Date(2026, 10, 26).getTime(), now)).toBe('26 nov. 2026')
})

test('a file that is too heavy is not called the file of something else', async () => {
  const line = { text: () => Promise.reject(new Error('Never read')), arrayBuffer: () => Promise.resolve(new ArrayBuffer(0)) }
  const heavy = { ...line, size: 101 * 1024 * 1024, slice: () => line } as unknown as File
  expect(await readFile(heavy)).toBe('Ce fichier est trop lourd : un projet archiBuilder pèse moins de 100 Mo.')
  const lost = { size: 10, slice: () => ({ arrayBuffer: () => Promise.reject(new Error('Gone')) }) } as unknown as File
  expect(await readFile(lost)).toBe("Ce fichier n'a pas pu être lu. Choisissez-le à nouveau.")
})

test('a copy that another program put on several lines is one of ours, whole or cut short', async () => {
  const lines = JSON.stringify(JSON.parse(text(villa())), null, 2)
  expect(await readFile(new File([lines], 'copie.archibuilder'))).toEqual({ project: villa(), views: [] })
  expect(readCopy(lines.slice(0, 5000))).toBe(DAMAGED)
})

test('numbers that no building has are refused, before anything tries to draw them', () => {
  const of = (type: string, change: (element: Record<string, unknown>) => void) => {
    const project = villa()
    change(Object.values(project.elements).find((one) => one.type === type) as unknown as Record<string, unknown>)
    return readCopy(text(project))
  }
  const given = (value: number) => ({ status: 'confirmed', value, origin: { kind: 'architect' } })
  expect(of('stair', (stair) => { stair['risers'] = given(5e7) })).toBe(DAMAGED)
  expect(of('opening', (opening) => { opening['panels'] = given(5e7) })).toBe(DAMAGED)
  expect(of('wall', (wall) => { wall['path'] = { points: [[0, 0], [1e300, 0]] } })).toBe(DAMAGED)
  const project = villa()
  const [assembly] = Object.values(project.assemblies)
  ;(assembly as { layers: unknown[] }).layers = Array.from({ length: 5000 }, () => assembly!.layers[0])
  expect(readCopy(text(project))).toBe(DAMAGED)
})
