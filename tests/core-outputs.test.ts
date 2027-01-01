import { describe, expect, test } from 'vitest'
import { outputs } from '../src/core'
import type { Command, Element, Path, Project } from '../src/core'
import { add, after, building, done, given, set, storey, unknown, written } from './core-sample'
import { cpuTime } from './cpu-time'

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
      const start = cpuTime()
      done(tall, [set('window1', ['width'], given(1.6 + i / 100))])
      return cpuTime() - start
    })
    expect(times.sort((a, b) => a - b)[7]).toBeLessThan(50)
  })

  test('stays immediate on a site with forty houses side by side', () => {
    const one = building()
    const house = (element: Element, i: number): Element => {
      const moved = (path: Path): Path => ({ ...path, points: path.points.map(([x, y]) => [x + 20 * i, y]) })
      const id = `${element.id}-${i}`
      switch (element.type) {
        case 'wall': return { ...element, id, path: moved(element.path) }
        case 'slab': return { ...element, id, outline: moved(element.outline) }
        case 'opening': return { ...element, id, wall: `${element.wall}-${i}` }
        case 'room': return { ...element, id, at: [element.at[0] + 20 * i, element.at[1]] }
        default: return element
      }
    }
    const houses = Array.from({ length: 40 }, (_, i) => Object.values(one.elements).map((element) => house(element, i))).flat()
    let site: Project = { ...one, elements: Object.fromEntries(houses.map((element) => [element.id, element])) }
    const times = Array.from({ length: 15 }, (_, i) => {
      const start = cpuTime()
      const result = done(site, [set('window1-0', ['width'], given(1.6 + i / 100))])
      expect(result.changed.sort()).toEqual(['elevation:south', 'plan:S1', 'section:B', 'solid:south1-0', 'tables'])
      site = result.project
      return cpuTime() - start
    })
    // About 4 ms on the machine where it was written, for 1200 elements.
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

  test('a stair is drawn on that plan as well when its arrival is written as a height above its own floor', () => {
    const project = after(building(3), [add('elements', {
      id: 'stair', type: 'stair', storey: 'S0', path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17),
      from: { level: 'L0' }, to: { level: 'L0', offset: given(3.05) }, thickness: given(0.15),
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

  test('at a corner of three walls, the highest ones form it: when the garden wall becomes low, its neighbours are cut differently', () => {
    const garden = add('elements', {
      id: 'garden', type: 'wall', storey: 'S0', path: { points: [[0, 0], [0, -4]] }, line: 'centre', external: true, assembly: 'facade', base: { level: 'L0' }, top: { level: 'L1' },
    })
    const result = changed(after(building(1), [garden]), set('garden', ['top'], { level: 'L0', offset: given(1) }))
    expect(result).toEqual(expect.arrayContaining(['solid:garden', 'solid:south0', 'solid:west0']))
    expect(result).not.toContain('solid:east0')
  })

  test('a wall that stops beside a corner is cut differently when the corner is', () => {
    // The light wall ends 1 m above the corner of three façade walls, where they still take room.
    const at = (id: string, points: number[][], more: object) => add('elements', {
      id, type: 'wall', storey: 'S0', path: { points }, line: 'right', external: true, assembly: 'facade', base: { level: 'L0' }, top: { level: 'L1' }, ...more,
    })
    const project = after(building(1), [
      ...Object.keys(building(1).elements).sort((a) => (/^(window|door)/.test(a) ? -1 : 1)).map((id): Command => ({ do: 'remove', from: 'elements', id })),
      at('w0', [[2, 0], [2, 1]], {}), at('w1', [[1, 3], [2, 0]], {}), at('w2', [[0, 2], [2, 0]], {}),
      at('w3', [[3, 1], [2, 1]], { assembly: 'light', line: 'centre' }),
    ])
    expect(changed(project, set('w2', ['top'], { level: 'L1', offset: given(-0.5) }))).toContain('solid:w3')
  })

  test('the height of a wall that stops in the middle of others changes no room', () => {
    expect(changed(building(1), set('partition0', ['top'], { level: 'L1', offset: given(-0.5) }))).toEqual([
      'plan:S0', 'section:A', 'section:B', 'solid:partition0',
    ])
  })

  test('raising every wall of a storey together leaves its rooms alone', () => {
    const result = changed(building(2), set('L1', ['elevation'], given(3.2), 'levels'))
    expect(result.filter((id) => id.startsWith('room:'))).toEqual([])
    expect(result).toContain('solid:south0')
  })

  test('a room name is in the plan, the sections and the tables, but the room keeps its shape', () => {
    expect(changed(building(2), set('living0', ['name'], 'Salon'))).toEqual(['plan:S0', 'section:A', 'section:B', 'tables'])
  })

  test('a room replaced by the same one under another identifier changes the tables, whose rows carry it', () => {
    const project = after(building(1), [{ do: 'remove', from: 'elements', id: 'bedroom0' }])
    const { id: _, ...room } = project.elements.living0!
    const result = changed(project, { do: 'remove', from: 'elements', id: 'living0' }, add('elements', { id: 'lounge', ...room }))
    expect(result).toEqual(['room:living0', 'room:lounge', 'tables'])
  })

  test('a hole in a floor changes the rooms of its storey', () => {
    const hole = { points: [[1, 1], [2, 1], [2, 2], [1, 2]] }
    expect(changed(building(2), set('slab1', ['holes'], [hole]))).toEqual(expect.arrayContaining(['room:living1', 'room:bedroom1', 'tables']))
    expect(changed(building(2), set('slab1', ['holes'], [hole])).filter((id) => id.endsWith('0') && id.startsWith('room:'))).toEqual([])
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

describe('the façades that show an element', () => {
  const facade = (id: string, points: number[][], height?: number) => add('elements', {
    id, type: 'wall', storey: 'S0', path: { points }, line: 'centre', external: true, assembly: 'facade',
    base: { level: 'L0' }, top: height === undefined ? { level: 'L1', offset: { global: 'under-slab' } } : { level: 'L0', offset: given(height) },
  })
  const elevations = (project: Project, ...commands: Command[]) => changed(project, ...commands).filter((output) => output.startsWith('elevation:'))
  /** A new finish leaves every shape as it is, so only the façades that show the wall change. */
  const showing = (project: Project, id: string) => elevations(project, set(id, ['finish'], 'brick'))
  const everywhere = ['elevation:east', 'elevation:north', 'elevation:south', 'elevation:west']
  const lower = (ids: string[], level: string, height: number) => ids.map((id) => set(id, ['top'], { level, offset: given(height) }))

  test('a wall drawn in the other direction is still seen from its outside', () => {
    const project = after(building(), [set('south0', ['path'], { points: [[10, 0], [0, 0]] })])
    expect(showing(project, 'south0')).toEqual(['elevation:south'])
  })

  test('a wall on its own is seen from both sides, and by its two ends, which are 0,40 m wide', () => {
    const alone = after(building(), [
      ...['south0', 'east0', 'north0', 'west0', 'partition0'].map((id): Command => ({ do: 'remove', from: 'elements', id })), facade('alone', [[0, 0], [5, 0]]),
    ])
    expect(showing(alone, 'alone')).toEqual(everywhere)
  })

  test('a slanted wall is seen by the two façades that it faces', () => {
    // The south-east corner is cut from (7, 0) to (10, 3).
    const project = after(building(), [
      set('south0', ['path'], { points: [[0, 0], [7, 0]] }), set('east0', ['path'], { points: [[10, 3], [10, 8]] }), facade('cut', [[7, 0], [10, 3]]),
    ])
    expect(showing(project, 'cut')).toEqual(['elevation:east', 'elevation:south'])
  })

  test.each<[string, number[][][]]>([
    ['in front of the house and behind it', [[[-5, -5], [15, -5]], [[-5, 13], [15, 13]]]],
    ['all around the house', [[[-5, -5], [15, -5], [15, 13], [-5, 13], [-5, -5]]]],
  ])('a garden wall 1 m high %s hides no window', (_, paths) => {
    const project = after(building(1), paths.map((points, i) => facade(`garden${i}`, points, 1)))
    expect(elevations(project, set('window0', ['width'], given(2)))).toEqual(['elevation:south'])
  })

  test('a garden wall as high as the house hides it', () => {
    // The walls of the house stop at 2.85 m and the edge of its floor is below 0.00.
    const project = after(building(1), [facade('garden', [[-5, -5], [15, -5]], 3)])
    expect(elevations(project, set('window0', ['width'], given(2)))).toEqual([])
  })

  test('what stands on a roof terrace is seen above its parapets, from every side', () => {
    const project = after(building(2), [
      ...lower(['south1', 'east1', 'north1', 'west1'], 'L1', 0.6),
      add('elements', {
        id: 'railing', type: 'railing', storey: 'S1', path: { points: [[0.4, 0.4], [9.6, 0.4], [9.6, 7.6], [0.4, 7.6], [0.4, 0.4]] },
        base: { level: 'L1' }, height: given(1.1), style: 'bars',
      }),
      add('elements', {
        id: 'post', type: 'pillar', storey: 'S1', outline: { points: [[5, 4], [5.1, 4], [5.1, 4.1], [5, 4.1]] },
        base: { level: 'L1' }, top: { level: 'L1', offset: given(2.5) },
      }),
    ])
    // 1.10 m and 2.50 m, behind 0.60 m.
    expect(elevations(project, set('railing', ['height'], given(1.2)))).toEqual(everywhere)
    expect(showing(project, 'post')).toEqual(everywhere)
    expect(elevations(project, { do: 'remove', from: 'elements', id: 'post' })).toEqual(everywhere)
    // Behind parapets of 2.60 m, the same post is hidden.
    expect(showing(after(project, lower(['south1', 'east1', 'north1', 'west1'], 'L1', 2.6)), 'post')).toEqual([])
  })

  test('a wall that sticks out of the façade is seen by its sides and by its end', () => {
    expect(showing(after(building(1), [facade('fin', [[5, -3], [5, 0]])]), 'fin')).toEqual(['elevation:east', 'elevation:south', 'elevation:west'])
    // The east wall goes on 2 m in front of the south façade. Seen from the west, only that part is left.
    const longer = after(building(1), [set('east0', ['path'], { points: [[10, -2], [10, 8]] })])
    expect(showing(longer, 'east0')).toEqual(['elevation:east', 'elevation:south', 'elevation:west'])
  })

  test('a wall higher than the others is seen from its inner side as well', () => {
    expect(showing(after(building(1), lower(['south0', 'east0', 'north0'], 'L0', 1)), 'west0')).toEqual(everywhere)
    expect(showing(building(1), 'west0')).toEqual(['elevation:west'])
  })

  test('a free opening shows what is behind it, a window does not', () => {
    // The partition is at x = 4.
    const open = (kind: string) => after(building(1), [add('elements', {
      id: 'hole', type: 'opening', storey: 'S0', wall: 'south0', kind, position: given(3), width: given(2), sill: given(0), height: given(2.4),
    })])
    expect(showing(open('void'), 'partition0')).toEqual(['elevation:south'])
    expect(showing(open('glazed'), 'partition0')).toEqual([])
  })

  test('furniture is hidden between façades and under a floor, and seen without them', () => {
    const chair = add('elements', { id: 'chair', type: 'item', storey: 'S0', model: 'chair', at: [7, 4], rotation: 0 })
    const turned = set('chair', ['rotation'], 90)
    expect(elevations(after(building(2), [chair]), turned)).toEqual([])
    // Without the north wall, nothing says how far it goes on that side.
    expect(elevations(after(building(2), [chair, { do: 'remove', from: 'elements', id: 'north0' }]), turned)).toContain('elevation:north')
  })

  test('nothing is taken as hidden by a wall whose height is not known', () => {
    const project = after(building(1), [set('south0', ['top', 'offset'], unknown)])
    expect(showing(project, 'partition0')).toEqual(['elevation:south'])
  })
})

test.each([100, 1000])('a level typed at %i m is answered at once, and every façade is made again', (height) => {
  const start = cpuTime()
  const result = changed(building(2), set('L2', ['elevation'], given(height), 'levels'))
  expect(cpuTime() - start).toBeLessThan(1000)
  expect(result).toEqual(expect.arrayContaining(['elevation:east', 'elevation:north', 'elevation:south', 'elevation:west']))
})
