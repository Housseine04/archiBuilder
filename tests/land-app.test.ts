import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'
import { WorkshopContext, type Workshop } from '../src/app/context'
import { signsOn } from '../src/app/land/on-plan'
import { LandSign } from '../src/app/panels/land-sign'
import { sceneOf } from '../src/app/scene'
import { createSelection } from '../src/app/selection'
import { createStage } from '../src/app/stage'
import { createStore } from '../src/app/store'
import { standsOf } from '../src/app/visit/start'
import { boxOf } from '../src/app/framing'
import { differences } from '../src/core/outputs'
import type { Mark } from '../src/draw/types'
import { createLandscaper, heightOfLand, type Land } from '../src/ground'
import { analyse, apply, type Command, type Ground, type Id, type Project } from '../src/project'
import { createShaper, type Shape } from '../src/shapes'
import { above, box, flat, given, house, point, volumeOf } from './ground-building'
import { ground, halvesIn } from './land-house'

const after = (project: Project, ...commands: Command[]): Project => {
  const result = apply(project, commands, 'architect')
  if (!result.ok) throw new Error(result.reason)
  return result.project
}
const shaper = await createShaper()

/** The app on a project, without a screen: what the worker sends comes by hand. */
function open(project: Project) {
  const state = createStore({ project, rooms: analyse(project).rooms, land: null as Land | null })
  let give = (_: ReadonlyMap<Id, Shape | null>) => {}
  const desk = { state, onShapes: (listener: typeof give) => { give = listener } }
  const stage = createStage(desk as never, createSelection(desk as never))
  give(shaper.update(project))
  return { state, stage }
}
const landOf = async (project: Project) => (await createLandscaper())(project)!

describe('the maquette and its ground', () => {
  test('the cut reaches the lowest cellar floor as soon as the land opens', async () => {
    const project = halvesIn()
    const { state, stage } = open(project)
    // Level ground hides the cellar. The walls of the east part go down to −0,80.
    expect(stage.state.get().extent!.min[2]).toBeCloseTo(-0.8, 6)
    const before = stage.state.get().extent!
    state.set({ land: await landOf(project) })
    const { extent } = stage.state.get()
    // The floor at −3,00 is 0,20 m thick.
    expect(extent!.min[2]).toBeCloseTo(-3.2, 6)
    // A cut is placed from the middle of what stands out of the ground, which did not move.
    expect([extent!.min[0], extent!.min[1], extent!.max]).toEqual([before.min[0], before.min[1], before.max])
    state.set({ land: null })
    expect(stage.state.get().extent).toEqual(before)
  })

  test('one can stand in the garden where the garden is, and not at level 0,00 above it', () => {
    const project = after(house, { do: 'add', to: 'elements', entry: { id: 'garden', type: 'room', storey: 'cellar', name: 'Jardin', at: [30, 4], use: 'terrace' } })
    const volumes = new Map([...shaper.update(project)].flatMap(([id, shape]) => (shape && boxOf(shape) ? [[id, boxOf(shape)!] as const] : [])))
    const stands = (land: number) => standsOf(project, sceneOf(project, analyse(project).rooms), volumes, () => land).filter(({ at }) => at[0] === 30)
    expect(stands(0)).toEqual([])
    expect(stands(-2.9).map(({ at }) => at)).toEqual([[30, 4, -3]])
  })

  test('says what is not known of the ground that it shows, and leads to where it is given', async () => {
    const workshop = (land: Land | null) => ({ desk: { state: createStore({ land }) }, stage: { state: createStore({ mode: 'maquette', picture: 'shown', extent: {} }) } }) as unknown as Workshop
    const read = (land: Land | null) => renderToStaticMarkup(createElement(WorkshopContext, { value: workshop(land) }, createElement(LandSign, { onOpen() {} }))).replace(/<[^>]+>/g, '').replaceAll('&#x27;', "'").replace(/[\u00a0\u202f]/g, ' ')
    expect(read(await landOf(house) ?? null)).toBe("Sol montré au niveau 0,00 : sa hauteur n'est pas donnée.")
    expect(read(await landOf(halvesIn()) ?? null)).toBe('')
    expect(read(null)).toBe('')
  })
})

describe('the land is worked out again only when it changed', () => {
  const moveWall = (id: Id, y: number): Command => ({ do: 'set', in: 'elements', id, field: ['path'], to: { points: [[0, y], [8, y]] } })
  test('a wall of a storey above the ground leaves it alone', async () => {
    const landscape = await createLandscaper()
    const project = halvesIn()
    expect(landscape(project)).toBeTruthy()
    const moved = after(project, { do: 'add', to: 'elements', entry: { id: 'new', type: 'wall', storey: 'mezzanine', path: { points: [[1, 6], [4, 6]] }, assembly: 'walls', line: 'centre', external: false, base: { level: 'gallery' }, top: { level: 'roof' } } })
    const changed = differences(project, moved)
    expect(changed.length).toBeGreaterThan(0)
    expect(changed).not.toContain('ground')
    expect(landscape(moved, changed)).toBeUndefined()
  })

  test('nor does a partition on a floor that lies under the land around it', async () => {
    const landscape = await createLandscaper()
    // The land is 0,50 m higher than the ground floor.
    const project = halvesIn(ground(0.5))
    const first = landscape(project)!
    const partition = (x: number, top: string) => after(project, { do: 'add', to: 'elements', entry: { id: 'new', type: 'wall', storey: 'ground', path: { points: [[x, 1.5], [x, 4.5]] }, assembly: 'walls', line: 'centre', external: false, base: { level: 'zero' }, top: { level: top } } })
    for (const moved of [partition(3, 'gallery'), partition(4, 'roof')]) {
      const changed = differences(project, moved)
      expect(changed).toContain('ground')
      expect(landscape(moved, changed)).toBeUndefined()
    }
    // Outside of the building the same wall takes the place of its own earth: 3 m by 0,30 m, 0,50 m deep.
    const outside = after(project, { do: 'add', to: 'elements', entry: { id: 'new', type: 'wall', storey: 'ground', path: { points: [[-3, 1.5], [-3, 4.5]] }, assembly: 'walls', line: 'centre', external: false, base: { level: 'zero' }, top: { level: 'roof' } } })
    const second = landscape(outside, differences(project, outside))!
    expect(volumeOf(first.earth!) - volumeOf(second.earth!)).toBeCloseTo(3 * 0.3 * 0.5, 1)
  })

  test('a wall of the cellar digs another place', async () => {
    const landscape = await createLandscaper()
    const project = halvesIn()
    landscape(project)
    const moved = after(project, moveWall('c0', -1))
    expect(landscape(moved, differences(project, moved))).toBeTruthy()
  })
})

const wordsOf = (marks: readonly Mark[] | undefined) => marks?.flatMap((mark) => (mark.kind === 'text' ? [mark.text] : []))

describe('the land on the plans', () => {
  const land: Ground = { ...ground(-0.3), marks: [point('p', [-10, -10], above(-0.3)), flat('t', box(-12, 12, -6, 18), -0.5)] }
  const project = halvesIn(land)

  test('is whole around the ground floor, and only what is dug is on the plan of the cellar', () => {
    const texts = wordsOf(signsOn(project, 'ground')!(10))!
    expect(texts).toEqual(expect.arrayContaining(['−0,30', '−0,50', '−3,00']))
    expect(wordsOf(signsOn(project, 'cellar')!(10))).toEqual(['−3,00'])
  })

  test('has no contour line where the building stands, split level included', () => {
    // From west to east the ground floor is at x = 0 to 8 and the half storey at x = 8 to 14, both at y = 0 to 8.
    const slope: Ground = { ...land, marks: [point('w', [-16, 0], above(-1)), point('v', [-16, 20], above(-1)), point('e', [24, 0], above(1)), point('f', [24, 20], above(1))], digs: [] }
    const lines = signsOn(halvesIn(slope), 'ground')!(10).flatMap((mark) => (mark.kind === 'line' && mark.ink === 'finish' ? [mark.points] : []))
    expect(lines.length).toBeGreaterThan(3)
    const inside = lines.flat().filter(([x, y]) => x > 0.1 && x < 139.9 && y > 0.1 && y < 79.9)
    expect(inside).toEqual([])
  })

  test('is not on the plans of the storeys above, nor on those of a project without land', () => {
    expect(signsOn(project, 'mezzanine')).toBeNull()
    expect(signsOn(house, 'ground')).toBeNull()
  })

  test('stays the same drawing while something else of the building changes', () => {
    const signs = signsOn(project, 'ground')
    const sill = after(project, { do: 'set', in: 'elements', id: 'entrance', field: ['width'], to: given(0.9) })
    expect(signsOn(sill, 'ground')).toBe(signs)
    const higher = after(project, { do: 'settings', field: ['ground', 'marks', 0, 'height', 'value'], to: given(-0.4) })
    expect(wordsOf(signsOn(higher, 'ground')!(10))).toContain('−0,40')
  })
})
