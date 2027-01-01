import { describe, expect, test } from 'vitest'
import { assemblyThickness } from '../src/plan'
import { analyse, apply, area, heightOf, outputs, storeyPlan, tables } from '../src/project'
import type { Element, ElementType, Id, Param, Project } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { after, done, given, set } from './core-sample'
import { cpuTime } from './cpu-time'

/**
 * The invented villa, checked by hand from the figures of src/samples/villa.ts.
 * Façades are drawn along their inside face. Other walls are drawn along their middle: 0.20 m for bearing walls, 0.10 m for partitions.
 */

const villa = sampleVilla()
const STOREYS = ['ground', 'first', 'second']

const elements = (project: Project, type: ElementType, storey?: Id): Element[] =>
  Object.values(project.elements).filter((element) => element.type === type && (!storey || element.storey === storey))

const areaOf = (project: Project, room: Id) => analyse(project).rooms.get(room)?.area

describe('the building', () => {
  test('its levels are 3,20 m, 3,10 m and 3,10 m apart', () => {
    expect(['ground', 'first', 'second', 'roof'].map((level) => heightOf(villa, { level }))).toEqual([0, 3.2, 6.3, 9.4])
  })

  test('it has every part that a first project needs', () => {
    const count = (type: ElementType) => elements(villa, type).length
    expect({ slabs: count('slab'), roofs: count('roof'), stairs: count('stair'), lifts: count('lift'), pillars: count('pillar'), railings: count('railing'), footings: count('footing') })
      .toEqual({ slabs: 6, roofs: 2, stairs: 2, lifts: 1, pillars: 2, railings: 3, footings: 3 })
    expect(Object.keys(villa.elevations)).toEqual(['south', 'east', 'north', 'west'])
    expect(Object.keys(villa.sections)).toEqual(['A', 'B'])
    const finishes = elements(villa, 'wall').flatMap((wall) => (wall.type === 'wall' && wall.finish ? [wall.finish] : []))
    expect(new Set(finishes)).toEqual(new Set(['brick-light', 'brick-red', 'brick-ochre', 'brick-anthracite', 'concrete-light', 'render-white']))
  })

  test('nothing is missing, contradictory or wrong', () => {
    const { questions, warnings } = analyse(villa)
    expect(questions).toEqual([])
    expect(warnings).toEqual([])
    for (const storey of STOREYS) expect(storeyPlan(villa, storey).missing).toEqual([])
  })

  test('the façade is 0,015 + 0,175 + 0,13 + 0,03 + 0,10 = 0,45 m thick', () => {
    const wall = storeyPlan(villa, 'ground').walls.get('ground-east')
    expect(wall?.ok && wall.thickness).toBeCloseTo(0.45, 9)
  })
})

describe('rooms', () => {
  /** From y = 8.67 m to the wall at y = 11 m, over the whole width: there is no floor where the stairs arrive. */
  const STAIR_HOLE = 2.5 * 2.33
  // Width × depth between finished faces, less the slanted corners: south-east 3 × 4 / 2 = 6 m², north-east 1.5 × 2 / 2 = 1.5 m².
  const ROOMS: Record<Id, Array<[room: string, area: number]>> = {
    ground: [
      ['hall', 2.4 * 6.4 + 4.1 * 1.55 + 1.7 * 2.3],
      ['living-room', 8.45 * 6.4 - 6 - 4.1 * 1.65],
      ['dining-room', 4.3 * 4.4 - 1.5],
      ['kitchen', 4.9 * 4.4],
      ['office-room', 2.95 * 3.95],
      ['cloakroom', 1.375 * 2.35],
      ['toilet', 1.425 * 2.35],
      ['stairwell', 2.5 * 4.4],
    ],
    first: [
      ['landing', 6.5 * 1.55 + 3.8 * 2.65 + 1.7 * 2.3],
      ['bedroom-1', 4.5 * 4.75],
      // Corners (8.5, 0), (11, 0), (12.77, 2.36), (9.58333, 4.75), (8.5, 4.75), along the face of the slanted partition.
      ['bedroom-2', (11 * 2.36 + (12.77 * 4.75 - 9.583333 * 2.36) + (9.583333 - 8.5) * 4.75 - 8.5 * 4.75) / 2],
      // Corners (9.65, 4.825), (12.83, 2.44), (14, 4), (14, 6.4), (9.65, 6.4).
      ['bedroom-3', (9.65 * 2.44 - 12.83 * 4.825 + (12.83 * 4 - 14 * 2.44) + 14 * 2.4 + 4.35 * 6.4 - 9.65 * 1.575) / 2],
      ['bedroom-4', 4.9 * 4.4],
      ['suite-room', 4.3 * 4.4 - 1.5],
      ['bathroom', 2.95 * 1.55],
      ['stairwell', 2.5 * 4.4 - STAIR_HOLE],
      // Up to the railing. The opening is 0.20 m narrower than the loggia.
      ['loggia', 3.1 * 1.75 + 2.9 * 0.35],
    ],
    second: [
      ['lounge', 4.9 * 3.35],
      ['studio-room', 4.9 * 2.95],
      ['landing', 4.4 * 1.8 + 1.7 * 2.3],
      ['stairwell', 2.5 * 4.4 - STAIR_HOLE],
      ['bedroom', 4.3 * 3.35],
      ['bathroom', 4.3 * 2.95 - 1.5],
      ['terrace', 14 * 4.15 - 6],
    ],
  }

  test.each(STOREYS)('%s: each room is there with its area', (storey) => {
    const { rooms } = analyse(villa)
    const expected = ROOMS[storey]!
    expect(elements(villa, 'room', storey).map(({ id }) => id).sort()).toEqual(expected.map(([room]) => `${storey}-${room}`).sort())
    for (const [room, value] of expected) expect(rooms.get(`${storey}-${room}`)?.area, room).toBeCloseTo(value, 5)
  })

  // Inside the façades, 14 × 11 m less the two slanted corners.
  const OUTLINE = 14 * 11 - 6 - 1.5
  const LIFT = 1.7 * 2.1
  test.each<[string, number, number]>([
    ['ground', OUTLINE, 0.2 * (7.8 + 4.4 + 4.4 + 4.6 + 1.7 + 4.3) + 0.1 * (6.4 + 4.85 + 4.1 + 1.55 + 2.95) + 0.15 * 2.35],
    // The loggia takes 4 × 2.2 m. The three partitions that meet at (9.6, 4.8) are 1.2 m, 4 m and 1.55 m long.
    ['first', OUTLINE - 4 * 2.2 - STAIR_HOLE, 0.2 * (7.8 + 4.4 + 4.4 + 4.6 + 1.7 + 4.3) + 0.1 * (4.6 + 2.55 + 2.55 + 1.55 + 1.2 + 4 + 1.55)],
    // The façade stands back to 4.60 m.
    ['second', OUTLINE - (14 * 4.6 - 6) - STAIR_HOLE, 0.2 * (6.4 + 2.7 + 4.4 + 6.4 + 1.7) + 0.1 * (4.9 + 4.3)],
  ])('%s: the rooms and the lift fill the outline, less the walls and the hole for the stairs', (storey, outline, walls) => {
    const inside = elements(villa, 'room', storey).filter((room) => room.type === 'room' && room.use === 'interior')
    const total = inside.reduce((sum, { id }) => sum + areaOf(villa, id)!, 0)
    expect(total + LIFT).toBeCloseTo(outline - walls, 2)
  })
})

describe('openings', () => {
  test('each storey has its own', () => {
    const { headings, rows } = tables(villa).openings
    expect(headings).toEqual(['Étage', 'Repère', 'Type', 'Largeur (m)', 'Hauteur (m)', 'Allège (m)'])
    const count = (storey: string) => {
      const kinds = rows.filter(({ cells }) => cells[0] === storey).map(({ cells }) => cells[2])
      return ['Fenêtre', 'Baie vitrée', 'Porte', 'Ouverture libre'].map((kind) => kinds.filter((one) => one === kind).length)
    }
    expect(count('RDC')).toEqual([10, 2, 8, 2])
    expect(count('R+1')).toEqual([11, 2, 8, 1])
    expect(count('R+2')).toEqual([6, 3, 6, 1])
    expect(rows.find(({ id }) => id === 'first-east-1')?.cells).toEqual(['R+1', 'F1.3', 'Fenêtre', 1.5, 1.4, 0.9])
  })

  test('the glazing of the living room goes around the corner', () => {
    const wall = storeyPlan(villa, 'ground').walls.get('ground-corner')
    const glazing = wall?.ok ? wall.openings.find(({ id }) => id === 'ground-corner-1') : undefined
    // From x = 9.20 to the corner at x = 11, then 2.40 m along the slanted façade.
    expect(glazing).toMatchObject({ from: 1.25, sill: 0, head: 2.4 })
    // Outside, the faces meet at (11.225, -0.45): 11 + 0.45 × 0.5.
    expect(glazing?.polygon.outer).toContainEqual([11.225, -0.45])
    // Two parts 0.45 m wide, and the corner between them: two triangles of 0.45 × 0.225 / 2.
    expect(area(glazing!.polygon)).toBeCloseTo((1.8 + 2.4) * 0.45 + 0.45 * 0.225, 6)
  })
})

describe('getting around', () => {
  const element = <T extends ElementType>(id: Id, type: T) => {
    const found = villa.elements[id]
    if (found?.type !== type) throw new Error(`${id} is not a ${type}`)
    return found as Extract<Element, { type: T }>
  }
  const figure = (param: Param) => ('value' in param ? param.value : undefined) ?? NaN

  test.each([['ground', 3.2], ['first', 3.1]] as const)('the stair of the storey %s is comfortable', (storey, height) => {
    const stair = element(`${storey}-stair`, 'stair')
    const { points } = stair.path
    const length = points.slice(1).reduce((sum, [x, y], i) => sum + Math.hypot(x - points[i]![0], y - points[i]![1]), 0)
    // 1.73 + 1.30 + 1.73 m for 18 risers and the 17 goings between them.
    expect(length).toBeCloseTo(4.76, 9)
    const [rise, going] = [height / figure(stair.risers), length / 17]
    expect(going).toBeCloseTo(0.28, 9)
    // Two risers and a going: 0.636 m, then 0.624 m.
    expect(2 * rise + going).toBeGreaterThan(0.6)
    expect(2 * rise + going).toBeLessThan(0.64)
    // The window behind the turn starts 0.90 m above its middle, which is halfway up.
    expect(figure(element(`${storey}-north-2`, 'opening').sill)).toBeGreaterThanOrEqual(height / 2 + 0.9)
  })

  test('the last storey has a railing along the stair opening, up to the arrival', () => {
    const [flight] = element('first-stair', 'stair').path.points.slice(-1)
    const arrival = flight![0] - 1.2 / 2
    const [from, to] = element('stairwell-railing', 'railing').path.points
    const [start, , , end] = element('second-floor', 'slab').holes[0]!.points
    // From the wall at x = 5.10 to 7.00 - 0.60 = 6.40 m, less than 0.10 m from the edge.
    expect([from![0], to![0]]).toEqual([start![0], arrival])
    expect(from![1]).toBe(to![1])
    expect(start![1] - from![1]).toBeCloseTo(0.05, 9)
    expect(end![0]).toBe(start![0])
  })

  test.each([['the loggia', 'first-loggia-north-2'], ['the terrace', 'second-south-2']])('%s has a door', (_, id) => {
    expect(element(id, 'opening')).toMatchObject({ kind: 'door', leaf: { side: 'left' } })
  })

  test('the parapet of the terrace stands on its floor, also above the loggia', () => {
    expect(heightOf(villa, element('second-terrace-floor', 'slab').top)).toBe(heightOf(villa, element('second-parapet', 'wall').base))
  })

  // 6.30 - 0.30 = 6.00 m: a thinner floor would leave a slit above the walls.
  test('the walls of the first floor reach the floors above them', () => {
    for (const id of ['second-terrace-floor', 'second-floor']) {
      const { assembly, top } = element(id, 'slab')
      const under = heightOf(villa, top)! - assemblyThickness(villa, assembly)!
      expect(under).toBeCloseTo(6, 9)
      expect(heightOf(villa, element('first-loggia-north', 'wall').top)).toBeCloseTo(under, 9)
    }
  })
})

test('the high walls of the set-back storey form its corners, and the low parapet stops against them', () => {
  const { walls } = storeyPlan(villa, 'second')
  const outer = (id: Id) => { const wall = walls.get(id); return wall?.ok ? wall.outline.outer : [] }
  for (const [corner, id] of [[[-0.45, 4.15], 'second-west'], [[14.45, 4.15], 'second-east']] as const) {
    expect(outer('second-south')).toContainEqual(corner)
    expect(outer(id)).toContainEqual(corner)
  }
})

describe('the incomplete villa', () => {
  const incomplete = incompleteVilla()

  test('asks for the level, the two written heights and the thickness, in that order', () => {
    const { questions, warnings } = analyse(incomplete)
    expect(questions.map(({ kind, text }) => [kind, text])).toEqual([
      ['missing', 'À quelle hauteur se trouve le niveau « Toiture », en mètres par rapport au niveau 0,00 ?'],
      ['contradiction', 'La hauteur entre « RDC » et « R+1 » est écrite avec des valeurs différentes : 3,20 m et 3,35 m (écart de 0,15 m). Les niveaux donnent 3,20 m. Quelle hauteur retenir ?'],
      ['missing', "Quelle est l'épaisseur de la couche « Ossature et gaines » dans la composition « Cloison technique », en mètres ?"],
    ])
    // The section gives 3.10 m above 6.30 m. It is offered, not taken.
    expect(questions[0]!.candidates.map(({ value }) => value)).toEqual([9.4])
    expect(warnings).toEqual([])
  })

  test('only the two rooms beside the unknown wall have no area', () => {
    const open = [...analyse(incomplete).rooms.values()].filter((room) => room.area === null)
    expect(open.map(({ id }) => id)).toEqual(['ground-cloakroom', 'ground-toilet'])
    for (const { missing } of open) expect(missing).toEqual([{ in: 'assemblies', id: 'service', field: ['layers', 0, 'thickness'] }])
    const cells = tables(incomplete).rooms.rows.find(({ id }) => id === 'ground-toilet')?.cells
    expect(cells).toEqual(['RDC', 'WC', 'Intérieur', null, ''])
  })

  test('is complete again once the three questions are answered', () => {
    const [roof, height, wall] = analyse(incomplete).questions
    const answered = after(incomplete, [
      { do: 'answer', question: roof!.id, value: 9.4 }, { do: 'answer', question: height!.id, value: 3.2 }, { do: 'answer', question: wall!.id, value: 0.15 },
    ])
    expect(analyse(answered).questions).toEqual([])
    expect(areaOf(answered, 'ground-toilet')).toBeCloseTo(1.425 * 2.35, 6)
  })
})

describe('a change concerns only what depends on it', () => {
  test('one window of the first floor', () => {
    // Section A looks north and shows the north end of the east façade. Section B looks west, away from it.
    expect(done(villa, [set('first-east-1', ['width'], given(1.6))]).changed.sort())
      .toEqual(['elevation:east', 'plan:first', 'section:A', 'solid:first-east', 'tables'])
  })

  test('the height of the last storey', () => {
    const { changed, project } = done(villa, [set('roof', ['elevation'], given(9.6), 'levels')])
    expect(changed.sort()).toEqual([
      'elevation:east', 'elevation:north', 'elevation:south', 'elevation:west',
      // The lift starts on the ground floor and goes up to the roof.
      'plan:ground', 'plan:second', 'section:A', 'section:B',
      'solid:lift', 'solid:roof', 'solid:second-bathroom-south', 'solid:second-core-east', 'solid:second-core-middle', 'solid:second-core-south',
      'solid:second-core-west', 'solid:second-east', 'solid:second-lift', 'solid:second-north', 'solid:second-north-east', 'solid:second-south',
      'solid:second-studio', 'solid:second-west',
    ])
    // 9.60 - 6.30 = 3.30 m, but the section says 3.10 m.
    expect(analyse(project).questions.map(({ difference }) => difference)).toEqual([0.2])
  })

  test('the insulation of every façade', () => {
    const { changed, project } = done(villa, [set('insulation', ['value'], given(0.16), 'globals')])
    const same = [...outputs(villa).keys()].filter((id) => !changed.includes(id) && !id.includes('item'))
    // Neither floors, stairs, lift and roofs, nor the walls that end far from a façade.
    expect(same.sort()).toEqual([
      'solid:canopy', 'solid:first-bathroom-east', 'solid:first-bedroom-2-north', 'solid:first-bedroom-3-west', 'solid:first-floor', 'solid:first-lift',
      'solid:first-loggia-floor', 'solid:first-stair', 'solid:footing-east', 'solid:footing-west', 'solid:ground-floor', 'solid:ground-lift', 'solid:ground-porch',
      'solid:ground-services', 'solid:ground-stair', 'solid:lift', 'solid:loggia-railing', 'solid:pillar-east', 'solid:pillar-west', 'solid:raft', 'solid:roof',
      'solid:second-core-south', 'solid:second-floor', 'solid:second-lift', 'solid:second-terrace-floor', 'solid:stairwell-railing',
      'solid:terrace-railing',
    ])
    // Façades grow by 0.03 m towards the outside: the rooms keep their area, the loggia and the terrace lose some.
    for (const { id, area } of analyse(villa).rooms.values()) {
      if (id === 'first-loggia') expect(areaOf(project, id)).toBeCloseTo(3.04 * 1.72 + 2.9 * 0.35, 6)
      else if (id === 'second-terrace') expect(areaOf(project, id)).toBeCloseTo(14 * 4.12 - 6, 6)
      else expect(areaOf(project, id)).toBeCloseTo(area!, 6)
    }
  })
})

test('a change is applied and analysed in a few milliseconds', () => {
  const times = { apply: [] as number[], analyse: [] as number[] }
  let project = villa
  const timed = <T>(list: number[], run: () => T): T => {
    const start = cpuTime()
    const result = run()
    list.push(cpuTime() - start)
    return result
  }
  for (let i = 0; i < 60; i++) {
    const result = timed(times.apply, () => apply(project, [set('ground-office', ['path'], { points: [[0, 4 + i / 1000], [3, 4 + i / 1000]] })], 'architect'))
    if (!result.ok) throw new Error(result.reason)
    project = result.project
    timed(times.analyse, () => analyse(project))
  }
  const median = (list: number[]) => list.slice(20).sort((a, b) => a - b)[20]!
  // About 3 ms each on the machine where it was written. The limit is wide, so that a busy machine passes.
  expect(median(times.apply)).toBeLessThan(50)
  expect(median(times.analyse)).toBeLessThan(50)
})
