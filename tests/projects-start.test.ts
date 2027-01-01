<<<<<<< ours
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test, vi } from 'vitest'
import { NewProject } from '../src/app/projects/new-project'
import { emptyDraft, floorsOf, started, storeysText, type StartDraft } from '../src/app/projects/start'
import { changesOf, draftOf, merged, pairOf, settingsOf } from '../src/app/projects/settings-fields'
import { recallStart, rememberStart } from '../src/app/projects/start-memory'
=======
import { expect, test } from 'vitest'
import { emptyDraft, floorsOf, problemOf, started, storeysText, type StartDraft } from '../src/app/projects/start'
import { changesOf, draftOf, pairOf, settingsOf } from '../src/app/projects/settings-fields'
>>>>>>> theirs
import { known } from '../src/core/values'
import { analyse, apply, emptyProject, type Project } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { device } from './projects-memory'

const empty = emptyDraft(emptyProject('', '').settings)
const make = (draft: Partial<StartDraft>, earlier: Project | null = null): Project => {
  const project = started('new', { ...empty, name: 'Maison du Verger', ...draft }, earlier)
  if (typeof project === 'string') throw new Error(project)
  return project
}
const elevations = (project: Project) => Object.values(project.storeys).sort((a, b) => a.order - b.order).map(({ name, level }) => [name, known(project.levels[level]!.elevation)])
const roof = (project: Project) => known(Object.values(project.levels).find(({ name }) => name === 'Toiture')!.elevation)

test('a name is enough, and nothing else is filled in', () => {
  const project = make({})
  expect(project).toMatchObject({ id: 'new', name: 'Maison du Verger', storeys: {}, levels: {}, elements: {}, globals: {} })
  expect(project.settings).toMatchObject({
    north: { status: 'unknown' }, location: null, areaRule: null, sheetFormat: null, planCut: null, titleBlock: null,
    scales: { plan: null, section: null, elevation: null },
  })
  // The compositions are there to draw with. Not one thickness has a figure.
  expect(Object.values(project.assemblies).map(({ name }) => name)).toEqual(['Mur extérieur', 'Mur porteur', 'Cloison', 'Plancher', 'Toiture'])
  for (const { layers } of Object.values(project.assemblies)) expect(layers.map(({ thickness }) => thickness)).toEqual([{ status: 'unknown' }])
})

test('the storeys are named as on plans, around the ground floor', () => {
  const floors = floorsOf({ ...empty, above: 3, below: 2 })
  expect(floors.map(({ name }) => name)).toEqual(['R-2', 'R-1', 'RDC', 'R+1', 'R+2'])
  expect(storeysText(floors)).toBe('3 étages et 2 sous-sols')
  expect(storeysText(floorsOf({ ...empty, above: 1 }))).toBe('1 étage')
  expect(storeysText([])).toBe("Pas encore d'étage")
})

test('one height for all gives every level', () => {
  // Basement 0 - 2,80 = -2,80. Then 0, and 2,80. The roof is at 2 x 2,80 = 5,60.
  const project = make({ above: 2, below: 1, heights: 'one', height: 2.8 })
  expect(elevations(project)).toEqual([['R-1', -2.8], ['RDC', 0], ['R+1', 2.8]])
  expect(roof(project)).toBe(5.6)
  expect(analyse(project).questions).toEqual([])
})

test('a height left for later is asked, and so is all that stands above it', () => {
  // R+1 stands at 3,10. Its own height is not known, so neither is R+2 nor the roof.
  const project = make({ above: 3, heights: 'each', own: { 0: { height: 3.1 }, 1: { name: 'Étage noble' }, 2: { height: 2.7 } } })
  expect(elevations(project)).toEqual([['RDC', 0], ['Étage noble', 3.1], ['R+2', undefined]])
  expect(roof(project)).toBeUndefined()
  expect(analyse(project).questions.map(({ text }) => text).join()).toContain('R+2')
})

test('heights that were typed do not count once they are left for later', () => {
  const project = make({ above: 2, heights: 'later', height: 2.8, own: { 0: { height: 3.1 } } })
  expect(elevations(project)).toEqual([['RDC', 0], ['R+1', undefined]])
})

test('a thickness that was given is the one of the composition, the others stay unknown', () => {
  const { assemblies } = make({ thicknesses: { ...empty.thicknesses, partition: 0.07 } })
  const thickness = (name: string) => Object.values(assemblies).find((one) => one.name === name)!.layers[0]!.thickness
  expect(thickness('Cloison')).toEqual({ status: 'confirmed', value: 0.07, origin: { kind: 'architect' } })
  expect(thickness('Plancher')).toEqual({ status: 'unknown' })
})

test('a thickness typed in centimetres is refused under its field, and no project is refused without a word', () => {
  // 36 cm typed as 36 is 36 m: a layer has 10 m at most.
  expect(problemOf('thickness', 36)).toBe('Il faut 10 m au plus.')
  expect(problemOf('thickness', 0.36)).toBeNull()
  expect(problemOf('size', 120)).toBe('Il faut 100 m au plus.')
  const refused = (draft: Partial<StartDraft>) => started('new', { ...empty, name: 'Maison du Verger', ...draft }, null)
  expect(refused({ thicknesses: { ...empty.thicknesses, 'external-wall': 36 } })).toBe('Épaisseur : il faut 10 m au plus.')
  // 150 storeys of 100 m end at 15 000 m.
  expect(refused({ above: 150, heights: 'one', height: 100 })).toMatch(/hauteur du niveau : il faut/i)
})

test('the compositions and finishes of an earlier project are taken over, its levels and walls are not', () => {
  const villa = sampleVilla()
  const project = make({ above: 1 }, villa)
  const layersOf = ({ assemblies, globals }: Project) => Object.values(assemblies).map(({ name, layers }) => [name, layers.map(({ name, role, thickness }) => [name, role, known('global' in thickness ? globals[thickness.global]!.value : thickness)])])
  expect(layersOf(project)).toEqual(layersOf(villa))
  expect(Object.values(project.finishes)).toEqual(Object.values(villa.finishes))
  expect(project.elements).toEqual({})
  expect(elevations(project)).toEqual([['RDC', 0]])
})

test('a place is two coordinates, pasted together or typed one by one', () => {
  expect(pairOf('50.1234, 4.5678')).toEqual(['50.1234', '4.5678'])
  expect(pairOf('50,1234 4,5678')).toEqual(['50,1234', '4,5678'])
  expect(pairOf('50,1234')).toBeNull()
  const settings = (latitude: string, longitude: string) => settingsOf({ ...empty.settings, place: { latitude, longitude, name: 'Terrain' } }, { north: { status: 'unknown' }, location: null })
  expect(settings('50,1234', '4,5678')).toMatchObject({ location: { latitude: 50.1234, longitude: 4.5678, name: 'Terrain' } })
  expect(settings('50,1234', '')).toBe('Le lieu demande une latitude et une longitude, par exemple 48,8534 et 2,3488.')
  expect(settings('95', '4')).toBe('La latitude va de −90 à 90 et la longitude de −180 à 180.')
})

test('the title block takes the name of the project, unless it says otherwise', () => {
  const block = (project: string) => make({ settings: { ...empty.settings, block: { project, client: '', author: 'Atelier' } } }).settings.titleBlock
  expect(block('')).toEqual({ project: 'Maison du Verger', client: '', author: 'Atelier' })
  expect(block('Extension')).toEqual({ project: 'Extension', client: '', author: 'Atelier' })
})

test('every choice can be changed later, and only what changed is', () => {
  const villa = sampleVilla()
  const draft = draftOf(villa.settings)
  const save = (change: Partial<typeof draft>) => {
    const next = settingsOf({ ...draft, ...change }, villa.settings)
    if (typeof next === 'string') throw new Error(next)
    return changesOf(villa.settings, next)
  }
  expect(save({})).toEqual([])
  expect(save({ sheetFormat: 'A1' })).toEqual([{ do: 'settings', field: ['sheetFormat'], to: 'A1' }])
  // A map gives more figures than the fields show: saving without touching them keeps all of them.
  const mapped = { ...villa.settings, location: { latitude: 50.84716793486232, longitude: 4.35247120913, name: 'Grand-Place 1' } }
  expect(draftOf(mapped).place).toEqual({ latitude: '50,847168', longitude: '4,352471', name: 'Grand-Place 1' })
  expect(settingsOf(draftOf(mapped), mapped)).toMatchObject({ location: mapped.location })
  // Back to « plus tard ».
  const result = apply(villa, save({ north: null, sheetFormat: null, areaRule: null, planCut: null }), 'architect')
  expect(result.ok && result.project.settings).toMatchObject({ north: { status: 'unknown' }, sheetFormat: null, areaRule: null, planCut: null })
})

test('settings sent from one tab keep what another one wrote while the form was open', () => {
  const villa = sampleVilla()
  const opened = draftOf(villa.settings)
  // Elsewhere, the client is given and the north changed. Here, only the author.
  const now = apply(villa, [
    { do: 'settings', field: ['titleBlock'], to: { ...opened.block, client: 'Madame Exemple' } },
    { do: 'settings', field: ['sheetFormat'], to: 'A0' },
  ], 'architect')
  if (!now.ok) throw new Error(now.reason)
  const draft = merged(opened, { ...opened, block: { ...opened.block, author: 'Atelier du Verger' } }, draftOf(now.project.settings))
  const next = settingsOf(draft, now.project.settings)
  if (typeof next === 'string') throw new Error(next)
  expect(changesOf(now.project.settings, next)).toEqual([{ do: 'settings', field: ['titleBlock'], to: { ...opened.block, client: 'Madame Exemple', author: 'Atelier du Verger' } }])
})

test('the answers of a project that was not created wait on this device', async () => {
  const stored = new Map<string, string>()
  vi.stubGlobal('localStorage', { getItem: (key: string) => stored.get(key) ?? null, setItem: (key: string, value: string) => stored.set(key, value), removeItem: (key: string) => stored.delete(key) })
  const shelf = await device().tab()
  const form = () => renderToStaticMarkup(createElement(NewProject, { shelf, onClose: () => undefined, onDone: () => undefined }))
  expect(form()).not.toContain('Vos réponses')
  const draft = { ...empty, name: 'Maison des pins', above: 4, heights: 'each' as const, own: { 1: { height: 2.9 } } }
  rememberStart({ draft, earlier: null })
  expect(recallStart()).toEqual({ draft, earlier: null })
  expect(form()).toContain('value="Maison des pins"')
  expect(form()).toContain('4 étages, hauteurs en partie')
  expect(form()).toContain('Repartir de zéro')
  rememberStart(null)
  expect(form()).not.toContain('Maison des pins')

  // A private window throws at each of these, and the form still opens.
  vi.stubGlobal('localStorage', undefined)
  rememberStart({ draft, earlier: null })
  expect(form()).toContain('Nouveau projet')
  vi.unstubAllGlobals()
})
