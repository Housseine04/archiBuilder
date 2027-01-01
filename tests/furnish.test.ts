import { describe, expect, test } from 'vitest'
import type { Element, Item, Point, Project } from '../src/core/types'
import { furnish } from '../src/edit/furnish'
import { callingOf } from '../src/edit/furnish/names'
import { apply } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { away, backOf, count, faults, furnished, isWithin, modelsOf, onFloor, pointsOf } from './furnish-checks'
import { box, building, roomWith, type Hole } from './furnish-rooms'
import { known, pillar, room as marker, unknown } from './plan-building'

/** One room with its furniture, in a building of one room. Checked on the way: nothing is in the way of anything. */
function furnish1(name: string, corners: Point[], holes: Hole[], more: { use?: 'terrace'; at?: Point; with?: Element[] } = {}): Item[] {
  const project = building([...roomWith('room', name, corners, holes, more), ...(more.with ?? [])])
  const { items } = furnished(project, 'room')
  expect(faults(corners, holes, items)).toEqual([])
  return items
}

const one = (items: readonly Item[], model: string): Item => {
  const found = items.find((item) => item.model === model)
  if (!found) throw new Error(`No ${model} in ${modelsOf(items).join(', ')}`)
  return found
}
const placed = (id: string, model: string, at: Point, rotation = 0, variant?: string): Item => ({ id, type: 'item', storey: 'ground', model, at, rotation, ...(variant && { variant }) })
/** Distance from a point to the walls of a box whose corner is at 0. */
const toBox = ([x, y]: Point, width: number, depth: number) => Math.min(x, width - x, y, depth - y)

const without = (project: Project, isGone: (element: Element) => boolean): Project =>
  ({ ...project, elements: Object.fromEntries(Object.entries(project.elements).filter(([, element]) => !isGone(element))) })

describe('bedrooms', () => {
  // 3.60 × 4.00 m: 14.4 m². The door is on the left of the wall at the bottom, the window in the wall at the top.
  const items = furnish1('Chambre', box(3.6, 4), [['door', 1, 0.15, 0.8], ['window', 3, 1.1, 1.4]])

  test('have a double bed, its head against a wall, and a wardrobe', () => {
    const bed = one(items, 'bed-double')
    expect(toBox(backOf(bed), 3.6, 4)).toBeCloseTo(0.02)
    expect(modelsOf(items)).toContain('wardrobe')
  })

  test('have no bed in front of the door', () => {
    // 0.70 m in front of the door, over its width.
    const front: Point[] = [[0.15, 0.1], [0.55, 0.1], [0.95, 0.1], [0.15, 0.7], [0.55, 0.7], [0.95, 0.7]]
    for (const item of items) for (const at of front) expect(away(item, at)).toBeGreaterThan(0)
  })

  test('of children have a single bed and a desk', () => {
    const own = furnish1('Chambre enfant', box(2.6, 3.9), [['door', 1, 0.15, 0.8], ['window', 3, 0.7, 1.2]])
    expect(modelsOf(own)).toEqual(expect.arrayContaining(['bed-single', 'desk', 'chair']))
    expect(count(own, 'bed-double')).toBe(0)
  })

  test('that are larger get more', () => {
    const small = furnish1('Chambre', box(3, 3.4), [['door', 1, 0.15, 0.8], ['window', 3, 0.9, 1.2]])
    const large = furnish1('Chambre', box(5.2, 4.6), [['door', 1, 0.15, 0.8], ['window', 3, 0.9, 1.2]])
    expect(modelsOf(small).sort()).toEqual(['bed-double', 'wardrobe'])
    expect(modelsOf(large)).toEqual(expect.arrayContaining(['bed-double', 'wardrobe', 'desk', 'armchair']))
  })
})

describe('kitchens', () => {
  const items = furnish1('Cuisine', box(4.2, 3.4), [['door', 4, 0.2, 0.9], ['window', 3, 1.2, 1.6]])

  test('have cabinets along a wall, a fridge, and a table with chairs', () => {
    expect(toBox(backOf(one(items, 'kitchen-run')), 4.2, 3.4)).toBeCloseTo(0.02)
    expect(toBox(backOf(one(items, 'fridge')), 4.2, 3.4)).toBeCloseTo(0.02)
    expect(count(items, 'chair')).toBeGreaterThanOrEqual(2)
  })

  test('have room to cook: 0.90 m in front of the cabinets', () => {
    const run = one(items, 'kitchen-run')
    // 0.30 m of cabinet from its middle to its front, then 0.90 m of floor.
    for (const x of [-0.9, 0, 0.9]) for (const y of [0.4, 0.8, 1.2]) {
      for (const item of items) if (item !== run) expect(away(item, onFloor(run, [x, -y]))).toBeGreaterThan(0)
    }
  })

  test('that are small keep the cabinets and leave the table out', () => {
    const small = modelsOf(furnish1('Cuisine', box(1.9, 3.2), [['door', 1, 0.1, 0.8], ['window', 3, 0.5, 0.9]]))
    expect(small).toContain('kitchen-run')
    expect(small).not.toContain('table-rect')
  })
})

describe('living and dining rooms', () => {
  test('a living room has a sofa with its back to a wall, and a low table in front of it', () => {
    const items = furnish1('Séjour', box(4.6, 5.2), [['door', 4, 0.2, 0.9], ['bay', 3, 0.8, 3]])
    const sofa = one(items, 'sofa')
    expect(toBox(backOf(sofa), 4.6, 5.2)).toBeCloseTo(0.02)
    const low = one(items, 'table-rect')
    const ahead = onFloor(sofa, [0, -1.4])
    expect(Math.hypot(low.at[0] - ahead[0], low.at[1] - ahead[1])).toBeLessThan(0.6)
  })

  test('keeps a wall of a living room free', () => {
    const items = furnish1('Séjour', box(5.4, 5.2), [['door', 4, 0.2, 0.9], ['bay', 3, 0.8, 3]])
    const walls: Array<(at: Point) => number> = [([, y]) => y, ([x]) => 5.4 - x, ([, y]) => 5.2 - y, ([x]) => x]
    const isFree = walls.map((depth) => items.every((item) => pointsOf(item).every((at) => depth(at) > 0.45 || at[0] < 0.6 || at[0] > 4.8 || at[1] < 0.6 || at[1] > 4.6)))
    expect(isFree).toContain(true)
  })

  test('a dining room has a table with chairs around it, and 0.60 m behind them', () => {
    const items = furnish1('Salle à manger', box(3.6, 3.8), [['void', 4, 1.2, 1.4], ['bay', 3, 0.6, 2.4]])
    const chairs = items.filter(({ model }) => model === 'chair')
    expect(chairs.length).toBeGreaterThanOrEqual(4)
    // A chair is 0.51 m deep: 0.255 m to its back, which is away from the table.
    for (const chair of chairs) expect(toBox(onFloor(chair, [0, 0.255 + 0.6]), 3.6, 3.8)).toBeGreaterThan(0)
  })

  test('a large living room also takes the table, unless the house has a dining room', () => {
    const living = roomWith('living', 'Séjour', box(7, 5), [['door', 4, 0.3, 0.9], ['bay', 3, 1, 3]])
    const alone = furnished(building(living), 'living').items
    const beside = furnished(building([...living, ...roomWith('dining', 'Salle à manger', box(3, 3, [8, 0]), [['door', 1, 0.3, 0.9]])]), 'living').items
    expect([count(alone, 'chair') >= 4, count(beside, 'chair')]).toEqual([true, 0])
  })

  test('two rooms in one space each get their part of it', () => {
    const corners = box(8, 4.4)
    const holes: Hole[] = [['door', 4, 0.2, 0.9], ['bay', 3, 1, 3], ['window', 1, 1, 1.6]]
    const start = building([...roomWith('kitchen', 'Cuisine', corners, holes, { at: [1.5, 2] }), { ...marker('lounge', [6, 2]), name: 'Salon' } as Element])
    const cooking = furnished(start, 'kitchen')
    const sitting = furnished(cooking.project, 'lounge')
    expect(modelsOf(cooking.items)).toContain('kitchen-run')
    expect(modelsOf(cooking.items)).not.toContain('sofa')
    expect(modelsOf(sitting.items)).toContain('sofa')
    expect(one(cooking.items, 'kitchen-run').at[0]).toBeLessThan(one(sitting.items, 'sofa').at[0])
    expect(faults(corners, holes, [...cooking.items, ...sitting.items])).toEqual([])
  })
})

describe('other rooms', () => {
  test('a toilet room has a toilet, and a washbasin when it is large enough', () => {
    expect(modelsOf(furnish1('WC', box(0.95, 1.7), [['door', 1, 0.1, 0.73, { leaf: { hinge: 'start', side: 'right' } }]]))).toEqual(['wc'])
    expect(modelsOf(furnish1('WC', box(1.4, 2.4), [['door', 1, 0.2, 0.73]])).sort()).toEqual(['sink', 'wc'])
  })

  test('a toilet room without space for a toilet gets nothing, not even a washbasin', () => {
    expect(furnish(building(roomWith('room', 'WC', box(0.8, 0.9), [])), 'room')).toBeNull()
  })

  test('a bathroom has a bathtub, and « salle d\'eau » a shower', () => {
    const bath = modelsOf(furnish1('Salle de bains', box(2.1, 2.6), [['door', 1, 0.1, 0.8], ['window', 3, 0.6, 0.8]]))
    expect(bath.sort()).toEqual(['bathtub', 'sink', 'wc'])
    const shower = modelsOf(furnish1("Salle d'eau", box(1.8, 2.5), [['door', 1, 0.1, 0.73]]))
    expect(shower.sort()).toEqual(['shower', 'sink', 'wc'])
  })

  test('an office has a desk that one can sit at, and shelves', () => {
    const items = furnish1('Bureau', box(3, 3.4), [['door', 1, 0.15, 0.8], ['window', 3, 0.9, 1.2]])
    expect(modelsOf(items)).toEqual(expect.arrayContaining(['desk', 'chair', 'shelf']))
    expect(away(one(items, 'desk'), one(items, 'chair').at)).toBeLessThan(0.4)
  })

  test('a dressing has wardrobes along its walls', () => {
    expect(new Set(modelsOf(furnish1('Dressing', box(2.2, 2.8), [['door', 1, 0.7, 0.8]])))).toEqual(new Set(['wardrobe']))
  })

  test('an entrance keeps 0.90 m from one door to the next', () => {
    const corners = box(2.2, 3.6)
    const holes: Hole[] = [['door', 1, 0.6, 1], ['door', 4, 0.3, 0.8], ['void', 3, 0.5, 1.2]]
    const { items } = furnished(building(roomWith('room', 'Entrée', corners, holes)), 'room')
    expect(modelsOf(items)).toContain('wardrobe')
    expect(faults(corners, holes, items, 0.9)).toEqual([])
  })

  test('a terrace gets outdoor furniture, and nothing that fears the rain', () => {
    const items = furnish1('Terrasse', box(7, 4), [['bay', 3, 2, 2.4]], { use: 'terrace' })
    expect(modelsOf(items)).toEqual(expect.arrayContaining(['outdoor-table', 'sun-lounger', 'plant']))
    for (const model of modelsOf(items)) expect(['outdoor-table', 'chair', 'sun-lounger', 'plant']).toContain(model)
  })
})

describe('odd shapes', () => {
  test('nothing stands on a pillar', () => {
    const pier: Point[] = [[3.3, 2.3], [3.7, 2.3], [3.7, 2.7], [3.3, 2.7]]
    const items = furnish1('Séjour', box(7, 5), [['door', 4, 0.3, 0.9], ['bay', 3, 1, 3]], { at: [1, 1], with: [pillar('pier', { points: pier })] })
    expect(modelsOf(items)).toContain('sofa')
    for (const item of items) expect(pointsOf(item).some((at) => isWithin(pier, at))).toBe(false)
  })

  test('nothing stands on a stair, nor where one steps on it', () => {
    const stair: Element = {
      type: 'stair', id: 'stair', storey: 'ground', path: { points: [[3, 4.5], [6.4, 4.5]] }, width: known(1), risers: known(16),
      from: { level: 'level' }, to: { level: 'top' }, thickness: known(0.2),
    }
    const items = furnish1('Séjour', box(7.5, 5), [['door', 4, 0.3, 0.9], ['bay', 1, 2.5, 3]], { with: [stair] })
    expect(modelsOf(items)).toContain('sofa')
    // 0.60 m in front of the first step, and the 3.40 m of the stair, over its width of 1 m.
    for (const item of items) expect(pointsOf(item).some(([x, y]) => x > 2.4 && x < 6.4 && y > 4)).toBe(false)
  })

  test('a round room has its furniture along the curve, inside of it', () => {
    const ring = Array.from({ length: 24 }, (_, i): Point => [3 + 3 * Math.cos((i * Math.PI) / 12), 3 + 3 * Math.sin((i * Math.PI) / 12)])
    const items = furnish1('Salon', ring, [])
    expect(modelsOf(items)).toContain('sofa')
  })

  test('a door whose width is not known keeps the rest of its wall free', () => {
    const items = furnish1('Chambre', box(3.6, 4), [['door', 1, 0.3, 0.8, { width: unknown }], ['window', 3, 1.1, 1.4]])
    expect(modelsOf(items)).toContain('bed-double')
    // The door starts at 0.30 m and may reach the corner: 0.90 m for a leaf, wherever it is.
    for (const item of items) expect(pointsOf(item).some(([x, y]) => x > 0.3 && y < 0.9), item.model).toBe(false)
  })
})

describe('what is there already', () => {
  const corners = box(3.6, 4)
  const holes: Hole[] = [['door', 1, 0.15, 0.8], ['window', 3, 1.1, 1.4]]
  const project = building(roomWith('room', 'Chambre', corners, holes))

  test('stays where it is, and is not given twice', () => {
    const own = placed('own', 'bed-single', [3, 2.9])
    const given = apply(project, [{ do: 'add', to: 'elements', entry: { ...own } }], 'architect')
    if (!given.ok) throw new Error(given.reason)
    const { project: after, items } = furnished(given.project, 'room')
    expect(after.elements['own']).toEqual(own)
    expect(modelsOf(items).filter((model) => model.startsWith('bed'))).toEqual([])
    expect(modelsOf(items)).toContain('wardrobe')
    expect(faults(corners, holes, [own, ...items])).toEqual([])
  })

  test('a second press adds no second bed, and its items have new names', () => {
    const first = furnished(project, 'room')
    const second = furnished(first.project, 'room')
    expect(modelsOf(second.items).filter((model) => modelsOf(first.items).includes(model))).toEqual([])
    expect(faults(corners, holes, [...first.items, ...second.items])).toEqual([])
  })

  test('the same room always gets the same furniture', () => {
    expect(furnish(project, 'room')).toEqual(furnish(structuredClone(project), 'room'))
  })
})

describe('when nothing can be proposed', () => {
  const door: Hole[] = [['door', 1, 0.3, 0.8]]
  test.each([
    ['a name that says nothing', building(roomWith('room', 'Local 12', box(4, 4), door)), 'room'],
    ['no name', building(roomWith('room', '', box(4, 4), door)), 'room'],
    ['a room that is open on one side', without(building(roomWith('room', 'Chambre', box(4, 4), door)), ({ id }) => id === 'room-w3'), 'room'],
    ['a room too small for a bed', building(roomWith('room', 'Chambre', box(1.2, 1.2), door)), 'room'],
    ['an element that is not a room', building(roomWith('room', 'Chambre', box(4, 4), door)), 'room-w1'],
    ['nothing with that id', building([]), 'room'],
  ])('%s', (_, project, id) => expect(furnish(project, id)).toBeNull())

  test('walls whose thickness is not known', () => {
    const project = building(roomWith('room', 'Chambre', box(4, 4), door))
    const wall = project.assemblies['wall']!
    const vague = { ...project, assemblies: { wall: { ...wall, layers: [{ ...wall.layers[0]!, thickness: unknown }] } } }
    expect(furnish(vague, 'room')).toBeNull()
  })
})

describe('names', () => {
  test.each([
    ['Chambre 2', ['sleeping']], ['CHAMBRE PARENTALE', ['sleeping']], ['Séjour / cuisine', ['kitchen', 'living']], ['Salle à manger', ['dining']],
    ["Salle d’eau", ['bathing']], ['Salle de bains de la chambre', ['bathing']], ['W.C.', ['toilet']], ['Arrière-cuisine', ['storing']],
    ['Hall de nuit', ['landing']], ["Hall d'entrée", ['entrance']], ['Salle de réunion', ['meeting']], ['Garage', []],
  ])('%s', (name, purposes) => expect(callingOf({ name, use: 'interior' }).purposes).toEqual(purposes))

  test('what is outside is a terrace, whatever its name', () => {
    expect(callingOf({ name: 'Coin repas', use: 'terrace' }).purposes).toEqual(['outside'])
  })
})

describe('the villa', () => {
  const villa = without(sampleVilla(), ({ type }) => type === 'item')
  const all = Object.values(villa.elements).filter(({ type }) => type === 'room')
  let project = villa
  for (const { id } of all) project = furnished(project, id).project
  const items = Object.values(project.elements).filter((element): element is Item => element.type === 'item')
  const inRoom = (id: string) => items.filter((item) => item.id.startsWith(`${id}-item-`))

  test('every room but the stairwells has furniture', () => {
    expect(all.filter(({ id }) => inRoom(id).length === 0).map(({ id }) => id)).toEqual(['ground-stairwell', 'first-stairwell', 'second-stairwell'])
  })

  test('each room has what its name says', () => {
    const main = (id: string, model: string) => expect(modelsOf(inRoom(id)), id).toContain(model)
    main('ground-living-room', 'sofa')
    main('ground-dining-room', 'chair')
    main('ground-kitchen', 'kitchen-run')
    main('ground-office-room', 'desk')
    main('ground-toilet', 'wc')
    for (const id of ['first-bedroom-1', 'first-bedroom-2', 'first-bedroom-3', 'first-bedroom-4', 'first-suite-room', 'second-bedroom']) main(id, 'bed-double')
    main('second-bathroom', 'bathtub')
    main('second-terrace', 'sun-lounger')
  })

  test('nothing stands on anything else', () => {
    const standing = items.filter(({ model }) => model !== 'rug')
    const wrong = standing.flatMap((item, i) => standing.slice(i + 1)
      .filter((other) => other.storey === item.storey && Math.hypot(other.at[0] - item.at[0], other.at[1] - item.at[1]) < 3 && pointsOf(item).some((at) => away(other, at) === 0))
      .map((other) => `${item.id} on ${other.id}`))
    expect(wrong).toEqual([])
  })
}, 120_000)

test('the checks of these tests see what is wrong', () => {
  const corners = box(3.6, 4)
  const holes: Hole[] = [['door', 1, 0.15, 0.8], ['door', 3, 0.15, 0.8]]
  // The middle of a bed of 1.70 × 2.10 m is on the door, in the wall, and on the wardrobe.
  expect(faults(corners, holes, [placed('a', 'bed-double', [1, 1.06], 180, 'usual')])).toContain('bed-double is in front of a door')
  expect(faults(corners, holes, [placed('a', 'bed-double', [0.5, 2], 180, 'usual')])).toContain('bed-double is in a wall')
  expect(faults(corners, holes, [placed('a', 'bed-double', [2, 2], 0, 'usual'), placed('b', 'wardrobe', [2, 2.5], 0, 'two')])).toContain('bed-double overlaps wardrobe')
  // Two beds side by side from wall to wall: 3.40 m of 3.60 m.
  const barrier = [placed('a', 'bed-double', [0.9, 2], 0, 'usual'), placed('b', 'bed-double', [2.65, 2], 0, 'usual')]
  expect(faults(corners, holes, barrier)).toContain('one cannot walk to the door')
})
