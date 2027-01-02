import { describe, expect, test } from 'vitest'
import { garmentsOf, withColour, withLook, withPosture } from '../src/app/people/choice'
import { enliven } from '../src/app/people/enliven'
import { createSession } from '../src/core/session'
import type { Element, Id, Item, Opening, Point, Project } from '../src/core/types'
import { isPerson, modelOf, sizeOf } from '../src/library'
import { storeyPlan } from '../src/plan'
import { apply } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { makeItem } from '../src/shapes/items'
import { isWithin, onFloor } from './furnish-checks'
import { box, building, roomWith } from './furnish-rooms'
import { known, straight, wall } from './plan-building'

const villa = sampleVilla()
const added = (project: Project): Item[] => (enliven(project)?.commands ?? []).map((command) => (command as unknown as { entry: Item }).entry)
const withItems = (project: Project, ...items: Element[]): Project => ({ ...project, elements: { ...project.elements, ...Object.fromEntries(items.map((one) => [one.id, one])) } })
const item = (id: Id, model: Id, at: Point, rotation = 0, variant?: string): Item => ({ id, type: 'item', storey: 'ground', model, at, rotation, ...(variant && { variant }) })

/** Every corner of the volume of an item, seen from above. */
const cornersOf = (project: Project, one: Item): Point[] => makeItem(project, one).pieces.flatMap(({ positions }) =>
  Array.from({ length: positions.length / 3 }, (_, i): Point => [positions[3 * i]!, positions[3 * i + 1]!]))

/** The rectangle that an item takes on the floor. */
const frameOf = (one: Item): Point[] => {
  const [width, depth] = sizeOf(modelOf(one.model)!, one.variant)
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => onFloor(one, [(x! * width) / 2, (y! * depth) / 2]))
}

const wallsOf = (project: Project, storey: Id): Point[][] => [...storeyPlan(project, storey).walls.values()].flatMap((wall) => (wall.ok ? [wall.outline.outer as Point[]] : []))

describe('« Animer la scène » in the villa', () => {
  const people = added(villa)
  const inRoom = (room: string) => people.filter(({ id }) => id.startsWith(`${room}-person-`))

  test('someone comes in, people sit and talk in the living room and at the table, and the terrace is lived in', () => {
    expect(inRoom('ground-hall').map(({ model }) => model)).toEqual(['person-bag', 'person-walking'])
    expect(inRoom('ground-living-room').map(({ model }) => model)).toEqual(['person-sofa', 'person-talking'])
    expect(inRoom('ground-dining-room').map(({ model }) => model)).toEqual(['person-table', 'person-table'])
    expect(inRoom('second-terrace')).toHaveLength(2)
    // A few people give the scale: 2 at the front door + 2 living rooms of 2 + 2 at the table + 2 outdoor places of 2.
    expect(people).toHaveLength(12)
  })

  test('who comes in has the front door behind, and the one who talks looks at the one who sits', () => {
    const [visitor] = inRoom('ground-hall')
    // The front door is in the south façade, 4.10 m from its start. At 180 degrees a person looks to the north.
    expect(visitor!.rotation).toBe(180)
    expect(Math.abs(visitor!.at[0] - 4.1)).toBeLessThan(0.3)
    expect(visitor!.at[1]).toBeLessThan(2.5)
    const [seated, talker] = inRoom('ground-living-room')
    const [dx, dy] = [seated!.at[0] - talker!.at[0], seated!.at[1] - talker!.at[1]]
    const angle = (talker!.rotation * Math.PI) / 180
    const ahead = (Math.sin(angle) * dx - Math.cos(angle) * dy) / Math.hypot(dx, dy)
    expect(ahead).toBeGreaterThan(0.99)
  })

  test('nobody is in a wall, a door, a stair, the lift or a railing', () => {
    // From the drawing of the villa: the stair and its opening, and the lift shaft.
    const closed = [box(2.5, 2.33, [5.1, 8.67]), box(1.6, 1.9, [7.85, 8.95])]
    for (const person of people) {
      const corners = cornersOf(villa, person)
      for (const shape of [...closed, ...wallsOf(villa, person.storey)]) expect(corners.filter((at) => isWithin(shape, at))).toEqual([])
      const placed = [...storeyPlan(villa, person.storey).walls.values()].flatMap((wall) => (wall.ok ? wall.openings : []))
      const doors = placed.filter(({ id }) => (villa.elements[id] as Opening).kind === 'door')
      expect(doors.length).toBeGreaterThan(3)
      for (const { polygon: { outer } } of doors) {
        const [x, y] = [0, 1].map((k) => outer.reduce((sum, at) => sum + at[k]!, 0) / outer.length) as [number, number]
        // A leaf is at most 1.10 m wide here: nobody stands within 0.70 m of the middle of a door.
        expect(Math.min(...corners.map((at) => Math.hypot(at[0] - x, at[1] - y)))).toBeGreaterThan(0.7)
      }
    }
  })

  test('who stands is clear of the furniture, and who sits is on a seat', () => {
    const furniture = Object.values(villa.elements).filter((one): one is Item => one.type === 'item' && one.model !== 'rug')
    for (const person of people) {
      const touched = furniture.filter((one) => one.storey === person.storey && cornersOf(villa, person).some((at) => isWithin(frameOf(one), at)))
      const isSeated = ['person-sofa', 'person-table'].includes(person.model)
      expect(touched.some(({ model }) => ['sofa', 'armchair', 'chair'].includes(model))).toBe(isSeated)
      if (!isSeated) expect(touched).toEqual([])
    }
  })

  test('the same building always gets the same people, whatever the order of its elements', () => {
    const shuffled = { ...villa, elements: Object.fromEntries(Object.entries(villa.elements).reverse()) }
    expect(enliven(shuffled)).toEqual(enliven(villa))
  })

  test('is one step, which one undo takes back', () => {
    const session = createSession(villa)
    const scene = enliven(session.project)!
    expect(scene.label).toBe('Animer la scène')
    const result = session.run(scene.commands, { author: 'architect', label: scene.label })
    expect(result.ok).toBe(true)
    expect(session.history()).toHaveLength(1)
    expect(Object.values(session.project.elements).filter((one) => one.type === 'item' && isPerson(one.model))).toHaveLength(12)
    session.undo()
    expect(session.project.elements).toEqual(villa.elements)
  })

  test('pressed again, it adds nobody to a room where someone is', () => {
    const after = apply(villa, enliven(villa)!.commands, 'architect')
    if (!after.ok) throw new Error(after.reason)
    expect(enliven(after.project)).toBeNull()
  })
}, 30_000)

describe('« Animer la scène » in one room', () => {
  const terrace = (width: number, depth: number, ...more: Element[]) => withItems(building(roomWith('terrace', 'Terrasse', box(width, depth), [['door', 1, 0.5, 0.9]], { use: 'terrace' })), ...more)

  test('two people on a terrace, 1.05 m apart and face to face', () => {
    const [one, other] = added(terrace(5, 4)) as [Item, Item]
    expect(Math.hypot(one.at[0] - other.at[0], one.at[1] - other.at[1])).toBeCloseTo(1.05, 2)
    expect(Math.abs(one.rotation - other.rotation)).toBe(180)
  })

  test('one person where two have no room, and nobody where the door needs all of it', () => {
    expect(added(terrace(1.9, 1.9))).toHaveLength(1)
    expect(enliven(terrace(1.2, 1.2))).toBeNull()
  })

  test('not in a shaft that fills the middle of the floor', () => {
    const shaft = box(2, 1.6, [1.5, 1.4])
    const lift = { id: 'lift', type: 'lift', storey: 'ground', name: 'Ascenseur', outline: straight(...shaft), base: { level: 'level' }, top: { level: 'top' } } as Element
    const [without, project] = [terrace(5, 4), terrace(5, 4, lift)]
    const inShaft = (of: Project) => added(of).flatMap((one) => cornersOf(of, one)).filter((at) => isWithin(shaft, at)).length
    expect(inShaft(without)).toBeGreaterThan(0)
    expect(added(project).length).toBeGreaterThan(0)
    expect(inShaft(project)).toBe(0)
  })

  test('an entrance needs a door to the outside', () => {
    const hall = building(roomWith('hall', 'Entrée', box(3, 4), [['door', 1, 1, 0.9]]))
    const [visitor, next] = added(hall) as [Item, Item]
    // The door is in the south wall, from 1.00 to 1.90 m. Who walks to it outside looks to the north as well, at 180 degrees.
    expect([visitor.model, next.model]).toEqual(['person-bag', 'person-walking'])
    expect(visitor.at[1]).toBeGreaterThan(0)
    expect(next.at).toEqual([1.45, -2.4])
    expect([visitor.rotation, next.rotation]).toEqual([180, 180])
    const inside = { ...hall, elements: Object.fromEntries(Object.entries(hall.elements).map(([id, one]) => [id, one.type === 'wall' ? { ...one, external: false } : one])) }
    expect(enliven(inside)).toBeNull()
  })

  test('who walks to the door stands on the ground as it is there, and nowhere when it is too far from the floor behind the door', () => {
    const hall = building(roomWith('hall', 'Entrée', box(3, 4), [['door', 1, 1, 0.9]]))
    const outside = (ground: (at: Point) => number | null, of = hall) => (enliven(of, ground)?.commands ?? []).map((command) => (command as unknown as { entry: Item }).entry.at).filter(([, y]) => y < 0)
    const raised = { ...hall, levels: { ...hall.levels, level: { ...hall.levels.level!, elevation: known(1.2) } } }
    expect(added(raised).map(({ model }) => model)).toEqual(['person-bag'])
    // The land around a house that stands 1,20 m higher is as high on one side, and a flat ground 0,50 m under the door is too low.
    expect(outside(() => 1.1, raised)).toEqual([[1.45, -2.4]])
    expect(outside(() => -0.5)).toEqual([])
    // Land that goes down by 10 cm each metre from the house: 0,24 m at the first place, which is too much.
    expect(outside(([, y]) => y / 10)).toEqual([])
    // A bank 0,30 m under the floor along the house, and land 0,10 m under it from 2,50 m on: the first place there is 2,60 m before the door.
    expect(outside(([, y]) => (y > -2.5 ? -0.3 : -0.1))).toEqual([[1.45, -2.6]])
    // Nobody in what is dug before the house, up to 2,90 m from it.
    expect(outside(([, y]) => (y > -2.9 ? null : 0))).toEqual([[1.45, -3]])
  })

  test('who walks to the door has no wall on the way', () => {
    const hall = building(roomWith('hall', 'Entrée', box(3, 4), [['door', 1, 1, 0.9]]))
    const walking = (...more: Element[]) => added(withItems(hall, ...more)).filter(({ model }) => model === 'person-walking').map(({ at }) => at)
    const garden = (from: number, to: number) => ({ ...wall('garden', straight([from, -1.5], [to, -1.5]), 'wall'), top: { level: 'top' } }) as Element
    expect(walking()).toEqual([[1.45, -2.4]])
    // A garden wall before the door, from x = 1 m on: one comes around its end.
    expect(walking(garden(1, 8))).toEqual([[-0.15, -2.4]])
    // All along the house, it leaves no way.
    expect(walking(garden(-6, 8))).toEqual([])
  })

  test('nobody stands in the void over a living room', () => {
    const living = building(roomWith('living', 'Vide sur séjour', box(5, 4.5), [['door', 1, 0.3, 0.9]]))
    expect(added(living).length).toBeGreaterThan(0)
    expect(enliven({ ...living, elements: { ...living.elements, living: { ...living.elements.living!, use: 'void' } as Element } })).toBeNull()
  })

  test('sits on the sofa of the living room, or talks when there is none', () => {
    const living = building(roomWith('living', 'Séjour', box(5, 4.5), [['door', 1, 0.3, 0.9]]))
    expect(added(living).map(({ model }) => model)).toEqual(['person-talking', 'person-standing'])
    // Its back against the wall at y = 4.50.
    const [seated] = added(withItems(living, item('sofa', 'sofa', [2.5, 4.5 - 0.475], 0, 'two')))
    expect(seated!.model).toBe('person-sofa')
    expect(seated!.at[1]).toBeLessThan(4.1)
    expect(Math.abs(seated!.at[0] - 2.5)).toBeCloseTo(0.3275, 2)
  })

  test('a room that is not closed, or a building without rooms, gets nobody', () => {
    expect(enliven(building([]))).toBeNull()
    const open = terrace(5, 4)
    const { 'terrace-w3': _, ...elements } = open.elements
    expect(enliven({ ...open, elements })).toBeNull()
  })

  test('the names of the new people are not those of elements that exist', () => {
    const project = terrace(5, 4, item('terrace-person-1', 'plant', [4.6, 3.6]))
    expect(added(project).map(({ id }) => id)).toEqual(['terrace-person-2', 'terrace-person-3'])
  })
})

describe('choosing a person', () => {
  const walker = withPosture(null, 'person-walking')

  test('starts with the usual look, said in one word', () => {
    expect(walker).toEqual({ model: 'person-walking', variant: modelOf('person-walking')!.variants[0]!.id })
  })

  test('another posture keeps the build, the skin and the hair', () => {
    const chosen = withLook(withLook(walker, { build: 'man-broad' }), { skin: '5', cut: 'shaved' })
    expect(withPosture(chosen, 'person-sofa').variant).toMatch(/^man-broad\.5\.shaved\./)
    // A child has none of these builds.
    expect(withPosture(chosen, 'person-child').variant).toBe('child-7')
  })

  test('a colour that was chosen stays with another build, and can be taken back', () => {
    const second = withColour(walker, 'second', '#aa3355')
    const other = withLook(second, { build: 'man' })
    expect(garmentsOf(other).find(({ part }) => part === 'second')!.colour).toBe('#aa3355')
    const back = withColour(other, 'second', undefined)
    expect(back.variant).toBe('man')
    expect(garmentsOf(back).every(({ colour, usual }) => colour === usual)).toBe(true)
  })

  test('the first garment is the colour of the item, as for a piece of furniture', () => {
    const red = withColour(walker, 'first', '#aa3355')
    expect(red).toEqual({ ...walker, colour: '#aa3355' })
    expect(garmentsOf(red)[0]!.colour).toBe('#aa3355')
    const shape = makeItem(villa, { ...item('someone', red.model, [2, 2]), ...red })
    expect(shape.pieces.filter(({ colour }) => colour === '#aa3355')).toHaveLength(1)
    expect(withColour(red, 'first', undefined)).toEqual(walker)
  })
})

test('a person has a height on the floor, turned and placed like any item', () => {
  const upstairs = makeItem(villa, { ...item('someone', 'person-standing', [6, 5], 90), storey: 'first' })
  const heights = upstairs.pieces.flatMap(({ positions }) => [...positions].filter((_, i) => i % 3 === 2))
  // The first floor is 3.20 m above the ground floor.
  expect(Math.min(...heights)).toBeCloseTo(3.2, 3)
  expect(known(Math.max(...heights) - 3.2)).toMatchObject({ value: expect.closeTo(modelOf('person-standing')!.size[2], 1) })
})
