import { Vector3 } from 'three'
import { describe, expect, test } from 'vitest'
import { differences } from '../src/core/outputs'
import type { Element, Id, Item, Point, Project } from '../src/core/types'
import { elevationDrawing, planDrawing, sectionDrawing, type Drawing } from '../src/draw'
import { seatsAround, modelOf, personOf } from '../src/library'
import { createShaper } from '../src/shapes'
import { createBuilding } from '../src/view/building'
import type { Looks } from '../src/view/looks'
import type { Shared } from '../src/view/materials'
import { firstHit } from '../src/view/solids'
import { drawn, withSettings } from './draw-reading'
import { site } from './edit-hand'
import { box, building, roomWith } from './furnish-rooms'

/** People have their own switch in the maquette and on the drawings. Nobody is seen until it is on. */

const item = (id: Id, model: Id, at: Point, rotation = 0): Item => ({ id, type: 'item', storey: 'ground', model, at, rotation })
const HEIGHT = modelOf('person-standing')!.size[2]

/** A room of 5 × 4 m with a glazed bay of 2 m in its south wall, two people and a table, and someone out in the sun. */
const room = building(roomWith('living', 'Séjour', box(5, 4), [['bay', 1, 1.5, 2]]))
const added: Element[] = [item('behind-bay', 'person-standing', [2.5, 2]), item('behind-wall', 'person-standing', [0.6, 2]), item('outside', 'person-standing', [4.5, -2]), item('table', 'table-rect', [2.5, 3.2])]
const project: Project = withSettings({
  ...room,
  elements: { ...room.elements, ...Object.fromEntries(added.map((one) => [one.id, one])) },
  elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 } },
  sections: { a: { id: 'a', name: 'Coupe AA', from: [-1, 1], to: [6, 1] } },
})
const withPeople = (of: Project): Project => ({ ...of, settings: { ...of.settings, style: { ...of.settings.style, people: true } } })
const shaper = await createShaper()
shaper.update(project)
const shapes = shaper.all()

describe('in the maquette', () => {
  const view = createBuilding({ uPixel: { value: null } } as unknown as Shared, { take: () => 0, release: () => undefined } as unknown as Looks)
  view.setScene({ storeys: [{ id: 'ground', name: 'RDC', order: 0, elevation: 0 }], finishes: [], rooms: [], north: null, location: null })
  view.setShapes(shapes)
  /** What a finger touches at a place, seen from above. */
  const touched = ([x, y]: Point) => firstHit(view.solids.values(), new Vector3(x, y, 9), new Vector3(0, 0, -1), { sight: view.sight(new Vector3(x, y, 9), new Vector3(0, 0, -1)) })?.id
  const show = (furniture: boolean, people: boolean) => view.show({ storey: null, apart: 0, cut: null, furniture, people }, 0, true)

  test('the switch of the people leaves the furniture alone, and the other way round', () => {
    show(true, false)
    expect([touched([4.5, -2]), touched([2.5, 3.2])]).toEqual([undefined, 'table'])
    show(true, true)
    expect([touched([4.5, -2]), touched([2.5, 3.2])]).toEqual(['outside', 'table'])
    show(false, true)
    expect([touched([4.5, -2]), touched([2.5, 3.2])]).toEqual(['outside', undefined])
  })

  test('the building keeps its place in the picture when someone stands outside', () => {
    // The outer faces of the walls are at −0.20 and 4.20 m. Someone at y = −2 does not count.
    show(true, true)
    expect(view.centre()[1]).toBeCloseTo(2, 2)
  })
})

describe('on the drawings', () => {
  const people = ({ marks }: Drawing) => marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'person' ? mark.rings : []))
  /** In metres, on the right of the origin of the project and above level 0,00. */
  const spots = (drawing: Drawing) => people(drawing).flat().map(([x, y]) => [x - drawing.origin[0], y - drawing.origin[1]].map((one) => (one * drawing.scale) / 1000) as [number, number])
  const near = (drawing: Drawing, x: number) => spots(drawing).filter((spot) => Math.abs(spot[0] - x) < 0.6)
  const south = (of: Project) => drawn(elevationDrawing(of, 'south', shapes))
  const cut = (of: Project) => drawn(sectionDrawing(of, 'a', shapes))

  test('nobody is there until the switch is on', () => {
    expect([...people(south(project)), ...people(cut(project))]).toEqual([])
    const lines = (of: Project) => drawn(planDrawing(of, 'ground')).marks.filter(({ ink }) => ink === 'furniture').length
    expect(lines(withPeople(project))).toBeGreaterThan(lines(project))
    const bare = { ...project, settings: { ...project.settings, style: { hides: ['furniture' as const] } } }
    expect(lines(bare)).toBe(0)
    expect(lines(withPeople(bare))).toBe(lines(withPeople(project)) - lines(project))
  })

  test('a façade shows who is outside, and nobody of the rooms', () => {
    const drawing = south(withPeople(project))
    expect(near(drawing, 4.5).length).toBeGreaterThan(0)
    // The glass of a window is drawn as a surface, so that it hides the room behind it.
    expect([...near(drawing, 0.6), ...near(drawing, 2.5)]).toEqual([])
    // Who is on the ground is as high as in the library.
    expect(Math.max(...near(drawing, 4.5).map(([, v]) => v))).toBeCloseTo(HEIGHT, 1)
  })

  test('a section shows who is in the room beyond the cut, and not who is behind the one who looks', () => {
    // The plane is at y = 1 and looks to the north: both people of the room are at y = 2, the one outside at y = −2.
    const drawing = cut(withPeople(project))
    expect([near(drawing, 0.6).length > 0, near(drawing, 2.5).length > 0, near(drawing, 4.5).length]).toEqual([true, true, 0])
  })

  test('their one light tone comes under every line of the building', () => {
    for (const { marks } of [south(withPeople(project)), cut(withPeople(project))]) {
      const last = marks.findLastIndex(({ ink }) => ink === 'person')
      expect(last).toBeGreaterThanOrEqual(0)
      expect(last).toBeLessThan(marks.findIndex(({ kind, ink }) => kind === 'line' && (ink === 'edge' || ink === 'far-edge')))
    }
  })
})

test('someone who moves has the drawings made again that show it', () => {
  const shifted = (id: Id, at: Point): Project => ({ ...project, elements: { ...project.elements, [id]: { ...project.elements[id] as Item, at } } })
  expect(differences(project, shifted('outside', [4, -2]))).toEqual(expect.arrayContaining(['solid:outside', 'plan:ground', 'elevation:south']))
  expect(differences(project, shifted('behind-wall', [1, 2]))).toEqual(expect.arrayContaining(['section:a']))
})

describe('the tool of the plan', () => {
  const placed = (hand: ReturnType<typeof site>) => hand.all('item').at(-1) as Item
  const chair = { ...item('chair', 'chair', [3, 2], 90) }

  test('someone who sits goes on the chair that is near, turned with it, and the hand lifts the person off again', () => {
    const hand = site([{ do: 'add', to: 'elements', entry: chair }])
    hand.board.setTool('item')
    hand.board.choose({ item: { model: 'person-seated', rotation: 0 } })
    hand.tap([3.2, 2.1])
    const [seat] = seatsAround(personOf('person-seated')!, undefined, [chair], [3, 2], 1)
    expect(placed(hand).at).toEqual(seat!.at.map((one) => expect.closeTo(one, 3)))
    expect(placed(hand).rotation).toBe(90)
    expect(hand.steps()).toEqual(['Placer une personne'])
    // The chair is taken: the next one stays where the hand is.
    hand.tap([3.2, 2.1])
    expect(placed(hand).at).toEqual([3.2, 2.1])
  })

  test('someone who stands does not turn with a wall, and who leans does', () => {
    const wall = { id: 'wall', type: 'wall', storey: 'ground', path: { points: [[0, 0], [6, 0]] }, line: 'left', external: true, assembly: 'facade', base: { level: 'L0' }, top: { level: 'L1' } } as Element
    const hand = site([{ do: 'add', to: 'elements', entry: { ...wall } }])
    hand.board.setTool('item')
    hand.board.choose({ item: { model: 'person-standing', rotation: 0 } })
    hand.tap([3, 0.4])
    expect(placed(hand)).toMatchObject({ at: [3, 0.4], rotation: 0 })
    hand.board.choose({ item: { model: 'person-leaning', rotation: 0 } })
    hand.tap([4, 0.3])
    // The back against the face at y = 0: the front looks to +y.
    expect(placed(hand).rotation).toBe(180)
    expect(placed(hand).at[1]).toBeCloseTo(modelOf('person-leaning')!.size[1] / 2, 2)
  })
})
