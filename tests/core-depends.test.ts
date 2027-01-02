import { describe, expect, test } from 'vitest'
import type { Command, Id, Project } from '../src/core'
import { add, after, building, done, given, set, unknown } from './core-sample'

/** What has to be made again. The sample is 10 m by 8 m, with a storey every 3,05 m, plans cut at 1,20 m and no roof. */

const element = (type: string, id: Id, storey: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey, ...own })
const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to })
const at = (level: Id, offset?: number) => ({ level, ...(offset !== undefined && { offset: given(offset) }) })
const box = (left: number, low: number, right: number, high: number) => ({ points: [[left, low], [right, low], [right, high], [left, high]] })
const changed = (project: Project, ...commands: Command[]) => done(project, commands).changed.sort()
const of = (kind: string, outputs: readonly string[]) => outputs.filter((id) => id.startsWith(`${kind}:`))

const house = after(building(2), [choose('planCut', 1.2)])
const views = ['elevation:east', 'elevation:north', 'elevation:south', 'elevation:west', 'section:A', 'section:B']

describe('the land', () => {
  const mark = (height: unknown) => ({ id: 'street', kind: 'point', at: [0, -5], height: { above: 'zero', value: height } })
  const land = (height: unknown) => choose('ground', { outline: box(-10, -10, 20, 18), marks: [mark(height)], digs: [] })

  test('is an output as soon as something is said of it', () => {
    expect(changed(house, choose('groundLevel', unknown))).toEqual([])
    expect(changed(house, choose('groundLevel', given(-0.15)))).toEqual([...views, 'ground', 'plan:S0', 'plan:S1'].sort())
    expect(changed(after(house, [land(given(-0.3))]), land(given(-0.4)))).toEqual([...views, 'ground', 'plan:S0', 'plan:S1'].sort())
  })

  test('is made again when what stands in it changes, and not for the parts above it', () => {
    // The walls of the ground floor begin at 0,00 and its floor at −0,20. Those of the first floor begin at 3,05.
    const high = after(house, [land(given(0.4))])
    const moved = (id: Id) => set(id, ['path'], { points: [[4.2, 0], [4.2, 8]] })
    expect(changed(high, moved('partition0'))).toContain('ground')
    expect(changed(high, moved('partition1'))).not.toContain('ground')
    expect(changed(high, set('window0', ['width'], given(1.2)), set('south0', ['finish'], 'brick'))).not.toContain('ground')
    // At −0,30 nothing of the building reaches it.
    expect(changed(after(house, [land(given(-0.3))]), moved('partition0'))).not.toContain('ground')
    // As long as its height is not known, everything can stand in it.
    expect(changed(after(house, [land(unknown)]), moved('partition1'))).toContain('ground')
  })
})

describe('what bounds a room', () => {
  test('a wall that goes on through the storey above counts in both plans', () => {
    // The south wall goes up to 5,90 and is cut at 1,20 and at 3,05 + 1,20 = 4,25.
    const tall = after(house, [
      { do: 'remove', from: 'elements', id: 'window1' }, { do: 'remove', from: 'elements', id: 'south1' }, set('south0', ['top'], at('L0', 5.9)),
    ])
    expect(of('plan', changed(tall, set('window0', ['width'], given(1.2))))).toEqual(['plan:S0', 'plan:S1'])
    expect(of('room', changed(tall, set('south0', ['assembly'], 'light')))).toEqual(['room:bedroom0', 'room:bedroom1', 'room:living0', 'room:living1'])
    // At 4,20 it stops under the second cut.
    const short = after(tall, [set('south0', ['top'], at('L0', 4.2))])
    expect(of('plan', changed(short, set('window0', ['width'], given(1.2))))).toEqual(['plan:S0'])
  })

  test('the edge of a floor does, and so does its height beside another one', () => {
    const half = after(house, [
      set('slab1', ['outline'], box(0, 0, 5, 8)), element('slab', 'high', 'S1', { outline: box(5, 0, 10, 8), holes: [], assembly: 'floor', top: at('L1', 1.4) }),
    ])
    const rooms = ['room:bedroom1', 'room:living1']
    expect(of('room', changed(half, set('high', ['outline'], box(6, 0, 10, 8))))).toEqual(rooms)
    expect(of('room', changed(half, set('high', ['top', 'offset'], given(0.3))))).toEqual(rooms)
    expect(of('room', changed(half, choose('roomStep', given(0.5))))).toHaveLength(4)
  })

  test('a limit does, without standing anywhere', () => {
    const limit = element('limit', 'limit', 'S0', { path: { points: [[4, 4], [10, 4]] } })
    // Sections print the names of the rooms.
    expect(changed(house, limit)).toEqual(['plan:S0', 'room:bedroom0', 'room:living0', 'section:A', 'section:B', 'tables'])
    expect(changed(after(house, [limit]), set('limit', ['name'], 'Limite du séjour'))).toEqual([])
  })

  test('a stair does when the architect does not count it', () => {
    const stair = element('stair', 'stair', 'S0', { path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17), from: at('L0'), to: at('L1'), thickness: given(0.15) })
    const counted = after(house, [stair])
    const wider = set('stair', ['width'], given(1.1))
    expect(of('room', changed(counted, wider))).toEqual([])
    expect(of('room', changed(after(counted, [choose('stairsInRooms', true)]), wider))).toEqual([])
    // It takes its place in the storey where it starts, and its hole in the one where it arrives.
    expect(of('room', changed(after(counted, [choose('stairsInRooms', false)]), wider))).toEqual(['room:bedroom0', 'room:bedroom1', 'room:living0', 'room:living1'])
  })

  test('a slope does where it comes down below the height from which areas count', () => {
    // 45°, edges at 6,10, 0,20 m thick: its underside is 0,20 / cos 45° = 0,28 m lower at the edges, at 5,82.
    const roof = element('roof', 'roof', 'S1', { outline: box(0, 0, 10, 8), holes: [], assembly: 'floor', top: at('L2'), slopes: { 0: given(45), 2: given(45) } })
    const steeper = set('roof', ['slopes', 0], given(50))
    // From 3,05, areas count up to 3,05 + 1,80 = 4,85 m, and the plan is cut at 4,25: the roof is above both.
    const high = after(house, [roof, choose('headroom', given(1.8))])
    expect(changed(high, steeper).filter((id) => /^(room|plan)/.test(id))).toEqual(['plan:S1'])
    // With edges at 4,10 it comes down to 3,82: below 4,85, and still above 0,00 + 1,80.
    const low = after(high, [set('roof', ['top'], at('L1', 1.05))])
    expect(changed(low, steeper).filter((id) => /^(room|plan)/.test(id))).toEqual(['plan:S1', 'room:bedroom1', 'room:living1'])
    // An edge that goes 2,50 m past the wall goes down by as much: 3,82 − 2,50 = 1,32, below 1,80.
    const wide = after(low, [set('roof', ['sides'], { 0: { overhang: given(2.5) } })])
    expect(of('plan', changed(wide, steeper))).toEqual(['plan:S0', 'plan:S1'])
  })

  test('the roof of the storey below is on the plan, with its overhangs and the windows in it', () => {
    const roof = element('roof', 'roof', 'S0', { outline: box(10, 0, 14, 8), holes: [], assembly: 'floor', top: at('L1'), slopes: { 1: given(30) }, sides: { 1: { overhang: given(0.4) } } })
    expect(of('plan', changed(after(house, [roof]), set('roof', ['sides', 1, 'overhang'], given(0.6))))).toContain('plan:S1')
  })

  test('an open part of the floor above is a room without an area, and changes the tables', () => {
    expect(changed(house, set('living1', ['use'], 'void'))).toEqual(['plan:S1', 'room:living1', 'section:A', 'section:B', 'tables'])
  })
})

describe('what follows something else', () => {
  test('a stair that arrives on the upper half of a split level is on its plan', () => {
    const split = after(house, [
      element('slab', 'high', 'S1', { outline: box(5, 0, 10, 8), holes: [], assembly: 'floor', top: at('L1', 1.4) }),
      element('stair', 'stair', 'S0', { path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17), from: at('L0'), to: at('L0', 4.45), thickness: given(0.15) }),
    ])
    // 3,05 + 1,40 = 4,45.
    expect(of('plan', changed(split, set('stair', ['risers'], given(18))))).toEqual(['plan:S0', 'plan:S1'])
    // With that floor elsewhere, the stair passes the storey: it is still on its plan, cut and dashed. One that ends under the floor is not.
    const passing = after(split, [set('high', ['top', 'offset'], given(1.2))])
    expect(of('plan', changed(passing, set('stair', ['risers'], given(18))))).toEqual(['plan:S0', 'plan:S1'])
    expect(of('plan', changed(after(passing, [set('stair', ['to'], at('L0', 2))]), set('stair', ['risers'], given(18))))).toEqual(['plan:S0'])
  })

  test('a railing beside a stair changes with its steps', () => {
    const project = after(house, [
      element('stair', 'stair', 'S0', { path: { points: [[5, 1], [9, 1]] }, width: given(1), risers: given(17), from: at('L0'), to: at('L1'), thickness: given(0.15) }),
      element('railing', 'railing', 'S0', { path: { points: [[5, 1.5], [9, 1.5]] }, base: at('L0'), height: given(0.9), style: 'bars', stair: 'stair' }),
    ])
    expect(of('solid', changed(project, set('stair', ['risers'], given(18))))).toEqual(['solid:railing', 'solid:stair'])
    expect(of('solid', changed(project, set('stair', ['landings'], [{ at: given(2), length: given(0.9) }])))).toEqual(['solid:railing', 'solid:stair'])
  })

  test('a chair stands on the highest floor under it', () => {
    const step = element('slab', 'step', 'S0', { outline: box(6, 3, 8, 5), holes: [], assembly: 'floor', top: at('L0', 0.15) })
    const chair = (place: [number, number]) => element('item', 'chair', 'S0', { model: 'chair', at: place, rotation: 0 })
    const higher = set('step', ['top', 'offset'], given(0.3))
    expect(of('solid', changed(after(house, [step, chair([7, 4])]), higher))).toEqual(['solid:chair', 'solid:step'])
    expect(of('solid', changed(after(house, [step, chair([2, 4])]), higher))).toEqual(['solid:step'])
  })

  test('a window whose top is on a level changes with it', () => {
    const project = after(building(2), [set('south1', ['top'], at('L1', 2.8)), set('window1', ['headAt'], at('L2', -0.4))])
    expect(changed(project, set('L2', ['elevation'], given(6.3), 'levels'))).toEqual(expect.arrayContaining(['solid:south1', 'tables', 'elevation:south', 'plan:S1']))
  })
})

describe('the façades that show an element', () => {
  const east = (project: Project, id: Id) => changed(project, set(id, ['finish'], 'brick')).includes('elevation:east')

  test('a sill and a cap that come out are seen from the side, past the corner', () => {
    expect(east(house, 'south0')).toBe(false)
    expect(east(after(house, [set('window0', ['ledge'], { side: 'right', out: given(0.05), thickness: given(0.04) })]), 'south0')).toBe(true)
    expect(east(after(house, [set('south0', ['cap'], { thickness: given(0.03), right: given(0.04) })]), 'south0')).toBe(true)
  })

  test('between slanted jambs, one sees through what is open on the outside', () => {
    // The wall is 0,40 m thick on both sides of its path, 0,20 each. A free opening from 3,00 to 5,00, and the partition at x = 4.
    const open = (jambs: unknown) => after(house, [element('opening', 'hole', 'S0', {
      wall: 'south0', kind: 'void', position: given(3), width: given(2), sill: given(0), height: given(2.4), ...(jambs !== undefined && { jambs }),
    })])
    const south = (project: Project) => changed(project, set('partition0', ['finish'], 'brick')).includes('elevation:south')
    expect(south(open(undefined))).toBe(true)
    // At 173° the first jamb goes back towards the inside, by 0,20 / tan 7° = 1,63 m: the outside face is open from 4,63 only.
    expect(south(open({ start: given(173) }))).toBe(false)
  })
})
