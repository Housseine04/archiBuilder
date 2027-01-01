import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { sceneOf } from '../src/app/scene'
import { storeyMap } from '../src/app/worker/map'
import { elevationDrawing, pageOf, planDrawing, sectionDrawing } from '../src/draw'
import { analyse, emptyProject, tables, type Command, type Id, type Project } from '../src/project'
import { createShaper } from '../src/shapes'
import { createBuilding } from '../src/view/building'
import type { Looks } from '../src/view/looks'
import type { Shared } from '../src/view/materials'
import { firstHit } from '../src/view/solids'
import { add, after, given, unknown } from './core-sample'
import { settings } from './draw-reading'

/** Everything that the app works out for a project that has just been started, at each step of its first minutes. */

const FINISHES = { floor: 'oak', walls: 'oak', ceiling: 'oak' }
const level = (id: Id) => ({ level: id })
const element = (type: string, id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey: 'ground', name: id, ...own })

const views: Command[] = [
  add('sections', { id: 'A', name: 'Coupe AA', from: [-1, 1], to: [5, 1] }),
  add('elevations', { id: 'south', name: 'Façade sud', towards: 90 }),
]
const storeys = (elevation: unknown): Command[] => [
  add('levels', { id: 'floor', name: 'RDC', elevation }),
  add('levels', { id: 'above', name: 'Toiture', elevation: unknown }),
  add('storeys', { id: 'ground', name: 'RDC', order: 0, level: 'floor' }),
]
const materials = (thickness: unknown): Command[] => [
  add('finishes', { id: 'oak', name: 'Chêne', pattern: 'wood', colour: '#b98d5c' }),
  add('assemblies', { id: 'made', name: 'Mur', layers: [{ name: 'Bloc', role: 'structure', thickness }, { name: 'Enduit', role: 'finish', thickness, material: 'oak' }] }),
]
const wall = (id: Id, from: readonly [number, number], to: readonly [number, number], top: unknown = level('above')) =>
  element('wall', id, { path: { points: [from, to] }, assembly: 'made', line: 'centre', external: true, base: level('floor'), top })
const room = element('room', 'room', { at: [2, 1.5], use: 'interior', finishes: FINISHES })
const square = { points: [[0, 0], [4, 0], [4, 3], [0, 3]] }
const nowhere = { level: 'above', offset: unknown }

const started = (...commands: Command[]): Project => after(emptyProject('new', 'Maison inventée'), commands)
const known = [...views, ...storeys(given(0)), ...materials(given(0.1))]

const PROJECTS: Array<[name: string, project: Project]> = [
  ['nothing at all', started()],
  ['no storey', started(...views)],
  ['a storey whose level is unknown', started(...views, ...storeys(unknown))],
  ['a storey without walls', started(...known)],
  ['a room without walls', started(...known, room)],
  ['one wall alone', started(...known, wall('w', [0, 0], [4, 0]))],
  ['one wall alone, with its height', started(...known, wall('w', [0, 0], [4, 0], { level: 'floor', offset: given(2.5) }))],
  ['walls that do not close', started(...known, room, ...([[[0, 0], [4, 0]], [[4, 0], [4, 3]], [[4, 3], [1, 3]]] as const)
    .map(([from, to], i) => wall(`w${i}`, from, to, { level: 'floor', offset: given(2.5) })))],
  ['everything unknown', started(
    ...views, ...storeys(unknown), ...materials(unknown), room,
    wall('s', [0, 0], [4, 0], nowhere), wall('e', [4, 0], [4, 3], nowhere), wall('n', [4, 3], [0, 3], nowhere), wall('w', [0, 3], [0, 0], nowhere),
    element('opening', 'window', { wall: 's', kind: 'window', position: unknown, width: unknown, sill: unknown, height: unknown }),
    element('opening', 'door', { wall: 'e', kind: 'door', position: unknown, width: unknown, sill: unknown, height: unknown, leaf: { hinge: 'start', side: 'left' } }),
    element('slab', 'slab', { outline: square, holes: [], assembly: 'made', top: nowhere }),
    element('roof', 'flat', { outline: square, holes: [], assembly: 'made', slopes: {}, top: nowhere }),
    element('roof', 'pitched', { outline: square, holes: [], assembly: 'made', slopes: { 0: unknown, 2: unknown }, top: nowhere }),
    element('stair', 'turning', { path: { points: [[1, 1], [3, 1], [3, 2]] }, width: unknown, risers: unknown, from: nowhere, to: nowhere, thickness: unknown }),
    element('stair', 'landing', { path: { points: [[1, 1], [3, 1], [3, 2]] }, corners: 'landing', width: unknown, risers: unknown, from: nowhere, to: nowhere, thickness: unknown }),
    element('pillar', 'pillar', { outline: square, base: nowhere, top: nowhere }),
    element('lift', 'lift', { outline: square, base: nowhere, top: nowhere }),
    element('footing', 'footing', { outline: square, top: nowhere, depth: unknown }),
    element('railing', 'railing', { path: { points: [[0, 0], [4, 0]] }, base: nowhere, height: unknown, style: 'bars' }),
    element('item', 'chair', { model: 'chair', at: [2, 1], rotation: 0 }),
  )],
]

/** Every number of what was made, whatever its form. */
function numbersIn(made: unknown): number[] {
  if (typeof made === 'number') return [made]
  if (made instanceof Map) return [...made.values()].flatMap(numbersIn)
  if (ArrayBuffer.isView(made)) return Array.from(made as Float32Array)
  return typeof made === 'object' && made !== null ? Object.values(made).flatMap(numbersIn) : []
}

describe.each(PROJECTS)('with %s', (_, project) => {
  test.each<[string, Project]>([['before any choice for the drawings', project], ['with every choice made', { ...project, settings }]])('everything can be worked out %s', async (_, project) => {
    const shaper = await createShaper()
    const shapes = shaper.update(project)
    const { rooms, questions } = analyse(project)
    const drawings = [
      ...Object.keys(project.storeys).map((id) => planDrawing(project, id)),
      ...Object.keys(project.sections).map((id) => sectionDrawing(project, id, shaper.all())),
      ...Object.keys(project.elevations).map((id) => elevationDrawing(project, id, shaper.all())),
    ]
    const pages = drawings.map((drawing) => ('missing' in drawing ? drawing : pageOf(project, drawing)))
    const maps = Object.keys(project.storeys).map((id) => storeyMap(project, id))
    const scene = sceneOf(project, rooms)
    expect(numbersIn([shapes, drawings, pages, maps, scene, tables(project), [...rooms.values()]]).filter((value) => !Number.isFinite(value))).toEqual([])
    // A drawing that cannot be made says what it waits for, and what has no volume says why.
    for (const drawing of drawings) if ('missing' in drawing) expect(drawing.missing).not.toEqual([])
    for (const { id, type, pieces, incomplete } of shaper.all().values()) if (type !== 'room' && pieces.length === 0) expect(incomplete, id).not.toEqual([])
    expect(questions.every(({ text }) => text.length > 0)).toBe(true)
  })

  test('the 3D view has a place to look at, whatever is displayed', async () => {
    const shaper = await createShaper()
    const looks = { take: () => 0, release: () => undefined } as unknown as Looks
    const building = createBuilding({ uPixel: { value: null } } as unknown as Shared, looks)
    building.setScene(sceneOf(project, analyse(project).rooms))
    building.setShapes(shaper.update(project))
    const away = { storey: null, apart: 0, cut: null, furniture: true, people: true }
    for (const display of [
      away, { ...away, storey: 'ground' }, { ...away, apart: 3 }, { ...away, cut: { kind: 'vertical', angle: 0, offset: 0 } as const }, { ...away, cut: { kind: 'horizontal', height: 1 } as const },
    ]) {
      building.show(display, 0, true)
      building.step(1)
      for (const id of Object.keys(project.elements)) building.choose([id])
      expect([...building.centre(), building.reach(), ...building.corners().flat()].every(Number.isFinite)).toBe(true)
      expect(building.reach()).toBeGreaterThan(0)
    }
    const [eye, down] = [new Vector3(2, 1, 50), new Vector3(0, 0, -1)]
    expect(() => firstHit(building.solids.values(), eye, down, { sight: building.sight(eye, down) })).not.toThrow()
    expect([...(building.setShapes(new Map([...shaper.all().keys()].map((id) => [id, null]))), building.solids)]).toEqual([])
  })
})
