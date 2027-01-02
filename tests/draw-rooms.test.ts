import { describe, expect, test } from 'vitest'
import type { Element, Id, Point, Project } from '../src/core/types'
import { pageOf, planDrawing, type Drawing, type Ink, type Mark } from '../src/draw'
import { boxOf } from '../src/draw/paper'
import { projectRooms } from '../src/plan'
import { contains } from '../src/plan/polygon'
import { sampleVilla } from '../src/samples/villa'
import { crossedFigures } from './draw-collisions'
import { drawn, textsOf, withSettings } from './draw-reading'
import { box, building, roomWith } from './furnish-rooms'
import { assembly, loop, opening, known, room, storey, straight, unknown, wall } from './plan-building'

describe('a wall whose thickness nobody gave', () => {
  // Inside faces at 0 and 8 m, and at 0 and 5 m. Three walls are 0.30 m thick, the one on the right is unknown.
  const shell = loop([[0, 0], [8, 0], [8, 5], [0, 5]], 'plain', 'left').map((one) => (one.id === 'w2' ? { ...one, assembly: 'party' } : one))
  const plan = (thickness: typeof unknown) => drawn(planDrawing(withSettings(storey(
    [assembly('plain', 0.3), assembly('party', { name: 'pierre', role: 'structure', thickness })],
    [...shell, opening('door', 'w1', known(1), known(0.9), { kind: 'door', sill: known(0) })],
  )), 'ground'))

  test('is never counted as zero: the lengths that end at it are to be completed', () => {
    const { marks } = plan(unknown)
    // Counted as zero, the whole would be 0.30 + 8.00 = 8.30 m, and the last part 8.00 − 1.00 − 0.90 = 6.10 m.
    for (const wrong of ['8,30', '8,00', '6,10']) expect(textsOf(marks, 'dimension'), wrong).not.toContain(wrong)
    expect(textsOf(marks, 'incomplete')).toContain('?')
    // The depth does not depend on it: 0.30 + 5.00 + 0.30.
    expect(textsOf(marks, 'dimension')).toContain('5,60')
  })

  test('has its figures as soon as it is known', () => {
    const { marks } = plan(known(0.4))
    // 0.30 + 8.00 + 0.40.
    expect(textsOf(marks, 'dimension')).toContain('8,70')
    expect(textsOf(marks, 'incomplete')).not.toContain('?')
  })
})

describe('the list of the rooms that are too small for their name', () => {
  /** Storerooms of 1.20 by 1.20 m, twelve in a row, and a hall of 14.40 by 9.00 m above them. */
  const [ACROSS, SIDE, HALL] = [12, 1.2, 9]
  const width = ACROSS * SIDE
  const shop = (count: number): Project => {
    const rows = Math.ceil(count / ACROSS)
    const deep = rows * SIDE
    const rooms = Array.from({ length: count }, (_, i) => ({ ...room(`r${i}`, [(i % ACROSS + 0.5) * SIDE, (Math.floor(i / ACROSS) + 0.5) * SIDE]), name: `Réserve ${i + 1}` }) as Element)
    return storey([assembly('plain', 0.3), assembly('thin', 0.1)], [
      ...loop([[0, 0], [width, 0], [width, deep + HALL], [0, deep + HALL]], 'plain', 'left'),
      ...Array.from({ length: rows }, (_, i) => wall(`across${i}`, straight([0, (i + 1) * SIDE], [width, (i + 1) * SIDE]), 'thin')),
      ...Array.from({ length: Math.min(count, ACROSS - 1) }, (_, i) => wall(`up${i}`, straight([(i + 1) * SIDE, 0], [(i + 1) * SIDE, deep]), 'thin')),
      ...rooms, { ...room('hall', [width / 2, deep + HALL / 2]), name: 'Halle' } as Element,
    ])
  }
  const titleBlock = { project: 'Magasin', client: '', author: '' }
  const planAt = (scale: number, count: number): [Project, Drawing] => {
    const project = withSettings(shop(count), { scales: { plan: scale, section: scale, elevation: scale }, sheetFormat: 'A4', titleBlock, north: known(0) })
    return [project, drawn(planDrawing(project, 'ground'))]
  }
  const names = ({ marks }: Drawing) => marks.filter((mark): mark is Extract<Mark, { kind: 'text' }> => mark.kind === 'text' && mark.text.startsWith('Réserve'))

  test('stands outside the building, and never in a large empty room', () => {
    const [, plan] = planAt(100, 5)
    expect(names(plan)).toHaveLength(5)
    // The hall is 144 by 90 mm on paper: five lines would fit in it. The building goes from −0.30 to 14.70 m, and from −0.30 to 1.20 + 9.00 + 0.30 m, at 10 mm for a metre.
    const inside = names(plan).filter(({ at: [x, y] }) => {
      const [u, v] = [(x - plan.origin[0]) / 10, (y - plan.origin[1]) / 10]
      return u > -0.3 && u < width + 0.3 && v > -0.3 && v < SIDE + HALL + 0.3
    })
    expect(inside).toEqual([])
  })

  // One column of 48 lines of 3.75 mm is 180 mm high, with the plan under it more than any A4 sheet has.
  test.each([200, 250, 500])('leaves the plan on an A4 sheet at 1:%i', (scale) => {
    const [project, plan] = planAt(scale, 48)
    expect(pageOf(project, plan)).not.toHaveProperty('missing')
  })
})

describe('the inside dimensions of the rooms', () => {
  const HEADING = 'Cotes intérieures sans place sur le plan'
  const isCorner = (ring: readonly Point[], i: number) => {
    const [[ax, ay], [x, y], [bx, by]] = [ring.at(i - 1)!, ring[i]!, ring[(i + 1) % ring.length]!]
    return Math.abs((x - ax) * (by - y) - (y - ay) * (bx - x)) > 1e-9
  }
  /** The figures that stand in each room, and what the plan says beside the building about the rooms that have no place for theirs. */
  const sizesOn = (project: Project, storeyId: Id) => {
    const plan = drawn(planDrawing(project, storeyId))
    const shapes = projectRooms(project)
    const onPaper = (ring: readonly Point[]): Point[] => ring.map(([x, y]) => [(x * 1000) / plan.scale + plan.origin[0], (y * 1000) / plan.scale + plan.origin[1]])
    const rooms = Object.values(project.elements).flatMap((one) => {
      const boundary = one.type === 'room' && one.storey === storeyId ? shapes.get(one.id)?.boundary : undefined
      if (one.type !== 'room' || !boundary) return []
      const shape = { outer: onPaper(boundary.outer), holes: boundary.holes.map(onPaper) }
      return [{
        name: one.name, isRectangle: boundary.holes.length === 0 && boundary.outer.filter((_, i) => isCorner(boundary.outer, i)).length === 4,
        figures: plan.marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'dimension' && contains(shape, [...mark.at]) ? [mark.text] : [])).sort(),
      }]
    })
    const written = plan.marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'text' ? [mark] : []))
    const heading = written.findIndex(({ text }) => text === HEADING)
    return { plan, rooms, beside: heading < 0 ? [] : written.slice(heading) }
  }
  const figuresIn = (rooms: ReturnType<typeof sizesOn>['rooms']) => Object.fromEntries(rooms.map(({ name, figures }) => [name, figures]))
  const atScale = (project: Project, plan: number): Project => ({ ...project, settings: { ...project.settings, scales: { ...project.settings.scales, plan } } })
  /** The straight lines of one ink, on paper. */
  const linesOf = ({ marks }: Drawing, ink: Ink) => marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === ink
    ? mark.points.map((from, i) => [from, mark.points[(i + 1) % mark.points.length]!] as const).slice(0, mark.closed ? undefined : -1) : []))

  // The cloakroom is 1.375 m wide behind its wardrobe and its door: its depth has no line that is free.
  test.each([['ground', ['Vestiaire', '2,35 × 1,375']], ['first', []], ['second', []]] as const)('each rectangular room of the villa has its two sizes on the plan of the storey %s at 1:50, in it or beside the plan', (storeyId, listed) => {
    const { plan, rooms, beside } = sizesOn(sampleVilla(), storeyId)
    const rectangles = rooms.filter(({ isRectangle }) => isRectangle)
    expect(rectangles.length).toBeGreaterThan(3)
    expect(rectangles.filter(({ figures }) => figures.length !== 2).map(({ name }) => name)).toEqual(listed.slice(0, 1))
    expect(beside.slice(1).map(({ text }) => text)).toEqual(listed)
    // The stairwell is 2.50 by 4.40 m on every storey.
    expect(figuresIn(rooms)["Cage d'escalier"]).toEqual(['2,50', '4,40'])
    expect(crossedFigures(plan)).toEqual([])
  })

  test('at 1:100, a room of the villa without a place for a size is in the list', () => {
    const { plan, rooms, beside } = sizesOn(atScale(sampleVilla(), 100), 'ground')
    const listed = beside.slice(1).map(({ text }) => text)
    for (const { name, figures } of rooms.filter(({ isRectangle }) => isRectangle)) expect(figures.length === 2 || listed.includes(name ?? ''), name).toBe(true)
    expect(listed.filter((_, i) => i % 2 === 0)).toEqual(["Cage d'escalier", 'Entrée', 'Vestiaire', 'WC'])
    // The figure of its length would stand in the only place of its depth: the depth is placed first.
    expect(figuresIn(rooms).Séjour).toEqual(['6,40', '8,45'])
    expect(crossedFigures(plan)).toEqual([])
  })

  test.each([50, 100])('at 1:%i, no dimension of the villa runs nearer than 2,5 mm along the face of a wall', (scale) => {
    for (const storeyId of ['ground', 'first', 'second']) {
      const { plan } = sizesOn(atScale(sampleVilla(), scale), storeyId)
      const faces = linesOf(plan, 'cut')
      // Longer than the strokes of a chain.
      for (const [[ax, ay], [bx, by]] of linesOf(plan, 'dimension')) {
        const length = Math.hypot(bx - ax, by - ay)
        if (length < 8) continue
        const [dx, dy] = [(bx - ax) / length, (by - ay) / length]
        const beside = faces.filter(([[px, py], [qx, qy]]) => {
          const [from, to] = [(px - ax) * dx + (py - ay) * dy, (qx - ax) * dx + (qy - ay) * dy].sort((a, b) => a - b) as [number, number]
          const [away, other] = [(px - ax) * dy - (py - ay) * dx, (qx - ax) * dy - (qy - ay) * dx]
          return Math.abs(away - other) < 1e-6 && Math.min(to, length) - Math.max(from, 0) > 1.5 && Math.abs(away) < 2.49
        })
        expect(beside, `${storeyId}: a dimension of ${(length * scale) / 1000} m`).toEqual([])
      }
    }
  })

  /** Rooms with their own walls of 0.20 m, and a passage of 0.80 m from the bedroom to the hall. */
  const flat = (...more: Element[]) => withSettings(building([
    ...roomWith('living', 'Séjour', box(5, 4), [['door', 1, 0.4, 0.9], ['window', 3, 1.5, 1.6]]),
    ...roomWith('bedroom', 'Chambre', box(3.4, 3, [5.4, 0]), [['door', 2, 1, 0.8]]),
    ...roomWith('shower', "Salle d'eau", box(1.8, 2.2, [5.4, 3.4]), [['door', 1, 0.3, 0.7]]),
    ...roomWith('hall', 'Hall', box(1.2, 3, [9.2, 0]), [['void', 4, 1.2, 0.8]]),
    ...more,
  ]))
  /** A cupboard of 0.30 m, and a corridor of 1.20 m that its name fills from wall to wall: no line along it is free. */
  const SMALL = [...roomWith('duct', 'Placard', box(0.3, 0.3, [7.6, 3.4]), []), ...roomWith('corridor', 'Dégagement', box(1.2, 3, [10.8, 0]), [])]

  test('each room of a flat has its two sizes in it at 1:50, and the plan lists nothing', () => {
    const { plan, rooms, beside } = sizesOn(flat(), 'ground')
    expect(figuresIn(rooms)).toEqual({ Séjour: ['4,00', '5,00'], Chambre: ['3,00', '3,40'], "Salle d'eau": ['1,80', '2,20'], Hall: ['1,20', '3,00'] })
    expect(beside).toEqual([])
    expect(crossedFigures(plan)).toEqual([])
  })

  test('a room without a place for one of its sizes has both beside the building', () => {
    const { plan, rooms, beside } = sizesOn(flat(...SMALL), 'ground')
    expect(figuresIn(rooms)).toMatchObject({ Placard: [], Dégagement: ['1,20'], Séjour: ['4,00', '5,00'], Hall: ['1,20', '3,00'] })
    // In the order of the alphabet.
    expect(beside.map(({ text }) => text)).toEqual([HEADING, 'Dégagement', '3,00 × 1,20', 'Placard', '0,30 × 0,30'])
    const walls = boxOf(plan.marks.filter(({ ink }) => ink === 'cut'))
    for (const { at: [x, y] } of beside) expect(x > walls.minX && x < walls.maxX && y > walls.minY && y < walls.maxY).toBe(false)
  })

  test('says nothing at a scale that is too small for most of them', () => {
    const project = flat(...SMALL)
    const { beside } = sizesOn({ ...project, settings: { ...project.settings, scales: { plan: 500, section: 500, elevation: 500 } } }, 'ground')
    expect(beside).toEqual([])
  })

  /** One space of 8 by 4 m between four walls, inside faces at 0 and 8 m, and at 0 and 4 m. */
  const shell = loop([[0, 0], [8, 0], [8, 4], [0, 4]], 'plain', 'left')
  const hall = (...more: Element[]) => sizesOn(withSettings(storey([assembly('plain', 0.3)], [...shell, ...more])), 'ground')

  test('two rooms of one open space say its depth once', () => {
    const { rooms } = hall(
      { type: 'limit', id: 'limit', storey: 'ground', path: straight([5, 0], [5, 4]) },
      { ...room('kitchen', [6.5, 2]), name: 'Cuisine' } as Element, { ...room('living', [2.5, 2]), name: 'Séjour' } as Element,
    )
    const figures = Object.values(figuresIn(rooms)).flat()
    expect(figures.sort()).toEqual(['3,00', '4,00', '5,00'])
  })

  test('no dimension goes on where the face of a wall ends', () => {
    // A wall of 0.30 m comes in from the left at mid-height, 2 m long: its faces are at y = 1.85 and y = 2.15. A millimetre of paper is 0.05 m.
    const { plan } = hall(wall('spur', straight([0, 2], [2, 2]), 'plain'), { ...room('hall', [6, 2]), name: 'Halle' } as Element)
    const across = plan.marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === 'dimension' ? [[mark.points[0]!, mark.points.at(-1)!] as const] : []))
      .filter(([[ax, ay], [bx, by]]) => Math.abs(ay - by) < 1e-6 && Math.abs(bx - ax) > 20)
      .map(([[, y]]) => ((y - plan.origin[1]) * plan.scale) / 1000).filter((y) => y > 0 && y < 4)
    expect(across.length).toBeGreaterThan(0)
    for (const y of across) for (const face of [1.85, 2.15]) expect(Math.abs(y - face)).toBeGreaterThan(0.04)
  })
})
