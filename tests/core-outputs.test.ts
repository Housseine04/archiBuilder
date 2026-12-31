import { describe, expect, test } from 'vitest'
import { outputs } from '../src/core'
import type { Command, Project } from '../src/core'
import { add, after, building, done, given, set, storey, unknown, written } from './core-sample'

const changed = (project: Project, ...commands: Command[]) => done(project, commands).changed.sort()

test('the outputs are the solids, rooms, plans, sections, façades and tables', () => {
  expect([...outputs(building(1)).keys()].sort()).toEqual([
    'elevation:east', 'elevation:north', 'elevation:south', 'elevation:west', 'plan:S0', 'room:bedroom0', 'room:living0',
    'section:A', 'section:B', 'solid:east0', 'solid:north0', 'solid:partition0', 'solid:slab0', 'solid:south0', 'solid:west0', 'tables',
  ])
})

describe('changing one window of the south wall', () => {
  // Section A looks north, so it cannot show the south wall. Section B can.
  const expected = ['elevation:south', 'plan:S1', 'section:B', 'solid:south1', 'tables']

  test.each<[string, unknown]>([['width', given(1.6)], ['height', given(1.2)], ['sill', given(1)], ['position', given(3)], ['width', unknown]])(
    'its %s', (field, value) => {
      expect(changed(building(), set('window1', [field], value))).toEqual(expected)
    })

  test('removing it', () => {
    expect(changed(building(), { do: 'remove', from: 'elements', id: 'window1' })).toEqual(expected)
  })

  test('concerns as many outputs when the building has twice as many storeys, and stays immediate', () => {
    const tall = building(20)
    expect(changed(tall, set('window1', ['width'], given(1.6)))).toEqual(expected)
    const times = Array.from({ length: 15 }, (_, i) => {
      const start = performance.now()
      done(tall, [set('window1', ['width'], given(1.6 + i / 100))])
      return performance.now() - start
    })
    expect(times.sort((a, b) => a - b)[7]).toBeLessThan(50)
  })
})

describe('changing a global value', () => {
  test('the height of the inside doors changes what shows the partitions, and no room or façade', () => {
    expect(changed(building(2), set('door-height', ['value'], given(2.15), 'globals'))).toEqual([
      'plan:S0', 'plan:S1', 'section:A', 'section:B', 'solid:partition0', 'solid:partition1', 'tables',
    ])
  })

  test('leaves out an element that has its own value', () => {
    const project = after(building(2), [set('door0', ['height'], given(2.1))])
    expect(changed(project, set('door-height', ['value'], given(2.15), 'globals'))).toEqual([
      'plan:S1', 'section:A', 'section:B', 'solid:partition1', 'tables',
    ])
  })

  test('the thickness of the partitions also changes the rooms', () => {
    expect(changed(building(1), set('partition', ['value'], given(0.12), 'globals'))).toEqual([
      'plan:S0', 'room:bedroom0', 'room:living0', 'section:A', 'section:B', 'solid:partition0', 'tables',
    ])
  })

  test('a thicker façade also cuts the partition that stops against it', () => {
    const project = building(2)
    const result = changed(project, set('insulation', ['value'], given(0.2), 'globals'))
    expect(result).toEqual([...outputs(project).keys()].filter((id) => !id.startsWith('solid:slab')).sort())
  })

  test('a value that nothing uses changes nothing', () => {
    const project = after(building(1), [add('globals', { id: 'spare', name: 'Inutilisée', unit: 'm', value: given(1) })])
    expect(changed(project, set('spare', ['value'], given(2), 'globals'))).toEqual([])
  })
})

describe('changing something else', () => {
  test('a partition is not seen from outside', () => {
    expect(changed(building(2), set('partition0', ['path'], { points: [[4.2, 0], [4.2, 8]] }))).toEqual([
      'plan:S0', 'room:bedroom0', 'room:living0', 'section:A', 'section:B', 'solid:partition0', 'tables',
    ])
  })

  test('a stair is drawn on the plan of the storey where it arrives', () => {
    const project = after(building(3), [add('elements', {
      id: 'stair', type: 'stair', storey: 'S0', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17),
      from: { level: 'L0' }, to: { level: 'L1' }, thickness: given(0.15),
    })])
    expect(changed(project, set('stair', ['risers'], given(18)))).toEqual(['plan:S0', 'plan:S1', 'section:B', 'solid:stair'])
  })

  test('raising the last level changes the last storey and every view that draws the levels', () => {
    expect(changed(building(2), set('L2', ['elevation'], given(6.3), 'levels'))).toEqual([
      'elevation:east', 'elevation:north', 'elevation:south', 'elevation:west', 'plan:S1', 'section:A', 'section:B',
      'solid:east1', 'solid:north1', 'solid:partition1', 'solid:south1', 'solid:west1',
    ])
  })

  test('a scale changes only the drawings that use it', () => {
    expect(changed(building(2), { do: 'settings', field: ['scales', 'plan'], to: 50 })).toEqual(['plan:S0', 'plan:S1'])
  })

  test('a room name is in the plan and the tables, but the room keeps its shape', () => {
    expect(changed(building(2), set('living0', ['name'], 'Salon'))).toEqual(['plan:S0', 'tables'])
  })

  test('a name or an accepted value changes nothing that is calculated', () => {
    const project = after(building(), [set('window0', ['width'], written(1.4))])
    expect(changed(project, { do: 'accept', values: [{ in: 'elements', id: 'window0', field: ['width'] }] })).toEqual([])
    expect(changed(project, { do: 'rename', name: 'Autre' }, set('south0', ['name'], 'Rue'))).toEqual([])
    expect(changed(building(), set('door0', ['height'], given(2.1)))).toEqual([])
  })

  test('outputs that appear and disappear are listed', () => {
    const project = after(building(2), Object.keys(building(2).elements).filter((id) => /^(south|east|north|west|partition|slab|living|bedroom)1$/.test(id))
      .map((id) => ({ do: 'remove', from: 'elements', id })))
    expect(changed(project, ...storey(1))).toEqual(expect.arrayContaining(['solid:south1', 'room:living1', 'plan:S1']))
    expect(changed(project, { do: 'remove', from: 'storeys', id: 'S1' })).toEqual(['plan:S1', 'tables'])
    expect(changed(project, { do: 'remove', from: 'sections', id: 'A' })).toContain('section:A')
  })
})

describe('walls that are hard to place', () => {
  const wall = (id: string, from: number[], to: number[]) => add('elements', {
    id, type: 'wall', storey: 'S0', path: { points: [from, to] }, line: 'centre', external: true, assembly: 'facade', base: { level: 'L0' }, top: { level: 'L1' },
  })
  const facades = (project: Project, id: string) =>
    changed(project, set(id, ['top'], { level: 'L1', offset: given(0.5) })).filter((output) => output.startsWith('elevation:'))

  test('a wall drawn in the other direction is still seen from its outside', () => {
    const project = after(building(), [set('south0', ['path'], { points: [[10, 0], [0, 0]] })])
    expect(facades(project, 'south0')).toEqual(['elevation:south'])
  })

  test('a wall on its own can be seen from both sides', () => {
    const alone = after(building(), [
      ...['south0', 'east0', 'north0', 'west0', 'partition0'].map((id): Command => ({ do: 'remove', from: 'elements', id })), wall('alone', [0, 0], [5, 0]),
    ])
    expect(facades(alone, 'alone')).toEqual(['elevation:north', 'elevation:south'])
  })

  test('a slanted wall is seen by the two façades that it faces', () => {
    // The south-east corner is cut from (7, 0) to (10, 3).
    const project = after(building(), [
      set('south0', ['path'], { points: [[0, 0], [7, 0]] }), set('east0', ['path'], { points: [[10, 3], [10, 8]] }), wall('cut', [7, 0], [10, 3]),
    ])
    expect(facades(project, 'cut')).toEqual(['elevation:east', 'elevation:south'])
  })
})
