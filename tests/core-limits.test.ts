import { describe, expect, test } from 'vitest'
import type { Assembly, Command, Point, Project, Stair } from '../src/core'
import { elevationDrawing, planDrawing, sectionDrawing } from '../src/draw'
import { analyse, emptyProject } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { add, after, building, given, refusal, set } from './core-sample'

/** Numbers that no building has: they used to stop the page, the client link and the server, because drawings were made of them without end. */

const villa = sampleVilla()
const stair = Object.values(villa.elements).find((element): element is Stair => element.type === 'stair')!
const wall = villa.elements['ground-south']!
const zigzag = (points: number) => ({ points: Array.from({ length: points }, (_, i): Point => [i * 0.3, 40 + (i % 2)]) })
const layers = (count: number, thickness: number) => Array.from({ length: count }, () => ({ name: 'Isolant', role: 'insulation', thickness: given(thickness) }))
const around = { extract: 'x', at: [0, 0], zero: given(0), heights: { storey: given(3), building: given(8), tree: given(6) }, corrections: {}, credits: [] }

test.each<[string, Command, string]>([
  ['a thousand billion steps', set(stair.id, ['risers'], given(1e12)), 'Nombre de contremarches : il faut 500 au plus.'],
  ['a window of 501 leaves', set('ground-south-1', ['panels'], 501), 'Nombre de vantaux : il faut 500 au plus.'],
  ['a width of 100.1 m', set('ground-south-1', ['width'], given(100.1)), 'Largeur : il faut 100 m au plus.'],
  ['a width that nobody can see', set('ground-south-1', ['width'], given(1e-9)), 'Largeur : il faut 0,1 mm au moins.'],
  ['11 m of insulation', set('facade', ['layers', 0, 'thickness'], given(11), 'assemblies'), 'Épaisseur : il faut 10 m au plus.'],
  ['a level at 20 000 km', set('ground', ['elevation'], given(2e7), 'levels'), 'Hauteur du niveau : il faut une valeur entre −1\u202f000 et 1\u202f000 m.'],
  ['a wall that ends at 1e13 m', set('ground-south', ['path', 'points', 0], [-1e13, 0]), 'Points du tracé : il faut des coordonnées entre −1\u202f000 et 1\u202f000 m.'],
  // Half the chord times the bulge: 50 m × 3 = 150 m beside the wall.
  ['a curve that leaves its wall by 150 m', set('ground-south', ['path'], { points: [[0, 0], [100, 0]], bulges: { 0: 3 } }), "Courbures : la courbe s'éloigne trop."],
  ['a curve that is nearly a whole circle', set('ground-south', ['path'], { points: [[0, 0], [1, 0]], bulges: { 0: 100_000 } }), 'Courbures : il faut un nombre entre −10 et 10.'],
  ['a wall of 301 points', set('ground-south', ['path'], zigzag(301)), 'Points du tracé : il en faut 300 au plus.'],
  ['a wall of 31 layers', set('facade', ['layers'], layers(31, 0.01), 'assemblies'), 'Couches : il en faut 30 au plus.'],
  ['a name of 1 001 letters', set('ground-hall', ['name'], 'a'.repeat(1001)), 'Nom : il faut 1\u202f000 caractères au plus.'],
  ['a storey so high that counting up to it has no end', set('ground', ['order'], 1e12, 'storeys'), "Ordre de l'étage : il faut un nombre entier entre −500 et 500."],
  ['a drawing at 1:1', { do: 'settings', field: ['scales', 'plan'], to: 1 }, '« scales.plan » : il faut 1:10 ou plus petit.'],
  ['plans cut at 1 km', { do: 'settings', field: ['planCut'], to: 1000 }, '« planCut » : il faut 100 m au plus.'],
])('%s: refused in words', (_name, command, reason) => {
  expect(refusal(villa, [command])).toBe(reason)
})

test('a shared value is held by the limits of what follows it', () => {
  const shared = after(villa, [
    add('globals', { id: 'thick', name: 'Isolant', unit: 'm', value: given(0.2) }), set('facade', ['layers', 1, 'thickness'], { global: 'thick' }, 'assemblies'),
  ])
  // 12 m would be right for a height, not for a layer.
  expect(refusal(shared, [set('thick', ['value'], given(12), 'globals')])).toContain('« Isolant » ne convient pas pour la composition')
  expect(refusal(shared, [set('thick', ['value'], given(12), 'globals')])).toContain('il faut 10 m au plus')
})

describe('what a building in the real world needs stays possible', () => {
  test('a level 0.00 at 2 450 m above the sea, and a neighbour of 180 m', () => {
    const high = { ...around, zero: given(2450), corrections: { tower: { height: 180 } } }
    expect(refusal(emptyProject('p', 'Refuge'), [{ do: 'settings', field: ['around'], to: high }])).toBe('accepted')
  })

  test('a sheet of 20 000 by 14 000 pixels, where a figure is read at its edge', () => {
    const project = after(building(), [add('sheets', { id: 'large', name: 'Plan', shows: { kind: 'unknown' }, size: [20_000, 14_000] })])
    const dimension = { id: 'd', sheet: 'large', value: 12.5, measures: { kind: 'length', label: 'Mur' }, at: [[19_990, 13_000], [19_990, 13_900]] }
    expect(refusal(project, [add('dimensions', dimension)])).toBe('accepted')
  })
})

/** The villa with one thing at its limit, and everything that the architect would look at. */
async function shown(project: Project): Promise<unknown[]> {
  analyse(project)
  const shaper = await createShaper()
  shaper.update(project)
  return [
    ...Object.keys(project.storeys).map((id) => planDrawing(project, id)),
    ...Object.keys(project.sections).map((id) => sectionDrawing(project, id, shaper.all())),
    ...Object.keys(project.elevations).map((id) => elevationDrawing(project, id, shaper.all())),
  ]
}

test.each<[string, Command[]]>([
  ['500 steps', [set(stair.id, ['risers'], given(500))]],
  ['a window of 500 leaves', [set('ground-south-1', ['panels'], 500)]],
  ['10 m of insulation', [set('facade', ['layers', 1, 'thickness'], given(10), 'assemblies')]],
  ['30 layers', [set('facade', ['layers'], layers(30, 0.02) as unknown as Assembly['layers'], 'assemblies')]],
  ['a wall that ends 1 km away', [add('elements', { ...wall, id: 'far', path: { points: [[0, -5], [1000, -5]] } })]],
  ['a wall of 300 points', [add('elements', { ...wall, id: 'long', path: zigzag(300) })]],
  ['a level 1 km high', [set('roof', ['elevation'], given(1000), 'levels')]],
])('%s: every drawing of the villa still comes', async (_name, commands) => {
  const drawings = await shown(after(villa, commands))
  // 3 plans, 2 sections and 4 façades.
  expect(drawings).toHaveLength(9)
  for (const drawing of drawings) expect(drawing).not.toHaveProperty('missing')
}, 90_000)
