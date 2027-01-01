import { Scene as World } from 'three'
import { describe, expect, test } from 'vitest'
import { sceneOf } from '../src/app/scene'
import type { Command, Field, Id, Project, Value } from '../src/core/types'
import { elevationDrawing, planDrawing, roofPlan, sectionDrawing, type Drawing } from '../src/draw'
import { furnish } from '../src/edit'
import { createLandscaper, heightOfLand } from '../src/ground'
import { analyse, answersTo, tables } from '../src/project'
import { createShaper, type Shape } from '../src/shapes'
import { createBuilding } from '../src/view/building'
import type { Spot3 } from '../src/view/frame'
import { createGround } from '../src/view/ground'
import type { Looks } from '../src/view/looks'
import type { Shared } from '../src/view/materials'
import { createVisit, whereIs } from '../src/view/visit'
import { createFloor } from '../src/view/walk'
import { done, given, set, unknown } from './core-sample'
import { drawn, textsOf } from './draw-reading'
import { at, box, choose, house as levels, room, shell, slab } from './levels-house'
import { isClosed, volume } from './shapes-building'
import { wholeHouse } from './whole-house'

const house = wholeHouse()
const areasOf = (project: Project) => Object.fromEntries([...analyse(project).rooms].map(([id, { area }]) => [id, area === null ? null : Math.round(area * 100) / 100]))

async function shapesOf(project: Project): Promise<ReadonlyMap<Id, Shape>> {
  const shaper = await createShaper()
  shaper.update(project)
  return shaper.all()
}
const shapes = await shapesOf(house)

/** Every drawing of a building. */
const drawingsOf = (project: Project, volumes: ReadonlyMap<Id, Shape>): Map<string, ReturnType<typeof planDrawing>> => new Map([
  ...Object.keys(project.storeys).map((id) => [`plan:${id}`, planDrawing(project, id)] as const),
  ...Object.keys(project.sections).map((id) => [`section:${id}`, sectionDrawing(project, id, volumes)] as const),
  ...Object.keys(project.elevations).map((id) => [`elevation:${id}`, elevationDrawing(project, id, volumes)] as const),
  ['roof-plan', roofPlan(project)] as const,
])
const drawings = drawingsOf(house, shapes)
const drawing = (id: string): Drawing => drawn(drawings.get(id)!)

describe('a house with one of everything', () => {
  test('has nothing left to ask, and nothing that does not go together', () => {
    const { questions, warnings } = analyse(house)
    expect([...questions, ...warnings].map(({ text }) => text)).toEqual([])
    for (const id of drawings.keys()) expect([id, drawing(id).notes]).toEqual([id, []])
  })

  test('measures each room to the faces of its walls, without the places of the stairs', () => {
    // The bow of 8 m rises by 0.8 m: its radius is 10.4 m and it turns by 2 · asin(4 / 10.4), for 10.4² / 2 · (angle - sin(angle)) = 4.30 m².
    const angle = 2 * Math.asin(4 / 10.4)
    const bow = (10.4 ** 2 / 2) * (angle - Math.sin(angle))
    // The underside of the slope is 1.80 m high where 1.00 - 0.20 / cos 40° + d · tan 40° = 1.80, at d from the outside face.
    const slope = (40 * Math.PI) / 180
    const low = (1.8 - 1 + 0.2 / Math.cos(slope)) / Math.tan(slope) - 0.34
    // The dormer stands 1 m up the slope, behind a wall of 0.15 m, and is 2.40 - 2 · 0.15 m wide inside. It is higher than 1.80 m.
    const dormer = (8.34 - Math.cos(slope) - 0.15 - (8 - low)) * 2.1
    const round = (area: number) => Math.round(area * 100) / 100
    expect(areasOf(house)).toEqual({
      cave: round(10 * 8 - 4.92 - 0.3 * 0.3), living: round(6 * 8 - 4.92 - 1.96), kitchen: round(4 * 8 - 4.2 - 1.05 * 0.85), 'ground-duct': null,
      studio: round(5 * 8 + bow),
      mezzanine: round(7.45 * 8 - 5 * 4 - 4.2 - 4.2), bedroom: round(2.45 * 8 - 1.05 * 0.85), double: null, 'first-duct': null,
      // The chimney takes 0.50 m by 0.50 m.
      loft: round(10 * 8 - 2 * 10 * low - 4.2 + dormer - 0.25),
    })
  })

  test('gives a void its line in the tables, without an area', () => {
    const rows = tables(house).rooms.rows.map(({ cells }) => cells.slice(0, 4))
    expect(rows).toContainEqual(['Étage', 'Vide sur séjour', 'Vide', ''])
    expect(rows).toContainEqual(['Étage', 'Mezzanine', 'Intérieur', 31.2])
  })

  test('is furnished where there is a floor: on the mezzanine, and not in the void beside it', () => {
    expect(furnish(house, 'mezzanine')!.commands.length).toBeGreaterThan(0)
    expect(furnish(house, 'double')).toBeNull()
  })

  test('is made of closed volumes', () => {
    for (const { id, pieces, incomplete } of shapes.values()) {
      expect([id, incomplete]).toEqual([id, []])
      expect([id, pieces.every(isClosed)]).toEqual([id, true])
    }
    // The deck of 0.30 m: 10 m by 8 m, without the double height, its stairwell and 0.95 m by 0.75 m at the duct.
    expect(volume(...shapes.get('deck')!.pieces)).toBeCloseTo((80 - 5 * 4 - 4.2 - 0.95 * 0.75) * 0.3, 4)
  })

  test('is as high in 3D, in section, on the façades and on the plan of the roofs', () => {
    // The top of the slope passes at 5.80 + 1.00 m over the outside face, 4.34 m from the ridge: 6.80 + 4.34 · tan 40° = 10.44 m.
    const ridge = Math.max(...shapes.get('roof')!.pieces.flatMap(({ positions }) => [...positions].filter((_, i) => i % 3 === 2)))
    expect(ridge).toBeCloseTo(6.8 + 4.34 * Math.tan((40 * Math.PI) / 180), 3)
    expect(textsOf(drawing('roof-plan').marks)).toContain('+10,44')
    for (const id of ['section:AA', 'section:BB', 'elevation:south', 'elevation:north']) expect(textsOf(drawing(id).marks)).toContain('+11,30')
  })

  test('stands in a land that slopes from -0,60 m in the street to +0,50 m in the garden', () => {
    // At the south face, y = -0.34: -0.60 + 1.10 · 15.66 / 40 = -0.17. At the north face, y = 8.34: -0.60 + 1.10 · 24.34 / 40 = +0.07.
    expect(textsOf(drawing('elevation:south').marks)).toEqual(expect.arrayContaining(['−0,17', '−2,70']))
    expect(textsOf(drawing('elevation:north').marks)).toContain('+0,07')
  })

  test('shows each window on the plan of the floor that it gives light to', () => {
    // F2 is in a wall of the ground floor that goes up past the deck. Around it, 8.68 - 0.34 - 3.00 - 1.50 = 3.84 m.
    expect(textsOf(drawing('plan:ground').marks)).not.toContain('3,84')
    expect(textsOf(drawing('plan:first').marks)).toEqual(expect.arrayContaining(['3,84', '1,50', '3,34']))
    // The glazing of the double height is cut by both.
    for (const plan of ['plan:ground', 'plan:first']) expect(textsOf(drawing(plan).marks)).toContain('3,00')
  })

  test('writes the slope beside the dormer, and not on its flat roof', () => {
    const { marks, scale, origin } = drawing('roof-plan')
    const places = marks.flatMap((mark) => (mark.kind === 'text' && mark.text === '40°' ? [mark.at.map((value, i) => ((value - origin[i]!) * scale) / 1000)] : []))
    expect(places).toHaveLength(2)
    // The dormer begins 3 m from the east end and is 2.40 m wide.
    for (const [x, y] of places) expect(y! > 5 && x! > 10.34 - 3 - 2.4 && x! < 10.34 - 3).toBe(false)
  })
})

describe('a visitor', () => {
  test('goes from the street to the attic and down to the yard of the cellar', async () => {
    const shared = { uPixel: { value: null } } as unknown as Shared
    const building = createBuilding(shared, { take: () => 0, release: () => undefined } as unknown as Looks)
    const scene = sceneOf(house, analyse(house).rooms)
    building.setScene(scene)
    building.setShapes(new Map(shapes))
    const land = createGround(shared, building.world, new World(), { value: null } as never)
    const made = (await createLandscaper())(house)!
    land.setLand(made)
    const visit = createVisit(createFloor(() => building.solids.values(), () => land.solids), () => undefined)
    visit.start([9.45, -6, heightOfLand(made, [9.45, -6])], 90)
    let now = 0
    const walk = (goal: Spot3) => {
      visit.goTo(goal)
      for (const end = now + 60_000; visit.walking && now < end; now += 40) visit.step(now)
      return [whereIs(scene, visit.at).room, Math.round(visit.at[2] * 10) / 10]
    }
    const walks: Array<[Spot3, Id | null]> = [
      [[8.5, 3, 0], 'kitchen'], [[3, 5.5, 0], 'living'], [[-3, 4, 1.4], 'studio'], [[3, 5.5, 0], 'living'], [[7, 6.5, 2.9], 'mezzanine'],
      [[8.5, 2, 2.9], 'bedroom'], [[3, 7, 2.9], 'mezzanine'], [[7, 3, 5.8], 'loft'], [[3, 7, 2.9], 'mezzanine'], [[3, 5.5, 0], 'living'],
      [[7.5, 2, -2.7], 'cave'], [[7, -2, -2.7], null],
    ]
    for (const [goal, room] of walks) expect(walk(goal)).toEqual([room, goal[2]])
  }, 60_000)
})

describe('a change', () => {
  // The app makes again only what a change lists: the rest would keep showing the old building.
  test.each<[string, Command]>([
    ['the studio goes up with its level', set('half', ['elevation'], given(1.5), 'levels')],
    ['the top of a cellar wall is not known any more', set('cellar-south', ['top', 'offset'], unknown)],
    ['the chimney, seen over the gable', set('chimney', ['top', 'offset'], given(4.2))],
    ['a gable wall comes out of the roof', { do: 'move', ids: ['attic-east'], by: [0.12, 0.07] }],
    ['the living room becomes a terrace', set('living', ['use'], 'terrace')],
    ['the living room becomes a void, without its floor finish', set('living', ['use'], 'void')],
    ['the deck moves away from the window above it', { do: 'move', ids: ['deck'], by: [-3, 0] }],
    ['the dormer goes to the other slope', set('roof', ['openings', 1, 'side'], 0)],
    ['the bow is deeper', set('studio-west', ['path', 'bulges', 0], -0.3)],
    ['the yard is less deep', choose('ground', { ...house.settings.ground, digs: [] })],
    ['the garden is higher', { do: 'settings', field: ['ground', 'marks', 1, 'height', 'value'], to: given(0.9) }],
    ['the stairs count in the rooms', choose('stairsInRooms', true)],
    ['the rooms count from 2,20 m', choose('headroom', given(2.2))],
  ])('%s: no drawing and no volume is left out of date', { timeout: 30_000 }, async (_, command) => {
    const { project, changed } = done(house, [command])
    const shaper = await createShaper()
    shaper.update(house)
    shaper.update(project, changed)
    const volumes = await shapesOf(project)
    expect(Object.fromEntries(shaper.all())).toEqual(Object.fromEntries(volumes))
    const old = [...drawingsOf(project, volumes)].filter(([id, now]) => !changed.includes(id as never) && pictureOf(now) !== pictureOf(drawings.get(id)!))
    expect(old.map(([id]) => id)).toEqual([])
  })

  test('forgets a value: each of them is asked again, and nothing breaks', () => {
    const places = valuesIn(house)
    expect(places.length).toBeGreaterThan(100)
    const silent = places.filter((command) => {
      const { project } = done(house, [command])
      return analyse(project).questions.length === 0
    })
    // A window given by the levels of its sill and its head does not need them as lengths.
    expect(silent.map((command) => `${'id' in command ? command.id : ''} ${'field' in command ? command.field.join('.') : ''}`)).toEqual(['B1', 'F1', 'F2'].flatMap((id) => [`${id} sill`, `${id} height`]))
  }, 60_000)
})

describe('a rule that the building needs', () => {
  const ruleless = (...fields: string[]) => done(house, fields.map((field) => choose(field, undefined))).project

  test('is asked when it was not chosen, and its answer gives the areas', () => {
    const project = ruleless('headroom', 'stairsInRooms')
    expect(areasOf(project).loft).toBeNull()
    expect(analyse(project).questions.map(({ id, kind, setting }) => [id, kind, setting])).toEqual([
      ['setting:headroom', 'missing', ['headroom']], ['setting:stairsInRooms', 'choice', ['stairsInRooms']],
    ])
    const [counted, left] = answersTo(project, 'setting:stairsInRooms')
    expect([counted!.label, left!.label]).toEqual(['Oui, elle compte', 'Non, elle est retirée'])
    const answered = done(project, [left!.command, answersTo(project, 'setting:headroom', 1.8)[0]!.command]).project
    expect(analyse(answered).questions).toEqual([])
    expect(areasOf(answered)).toEqual(areasOf(house))
  })

  test('is asked for two floors at different heights in one space', () => {
    const open = (...more: Command[]) => levels(...shell('wall'),
      slab('left', box(-0.34, -0.34, 6, 6.34), at('zero')), slab('right', box(6, -0.34, 12.34, 6.34), at('zero', 1.4)),
      room('sejour', 'Séjour', [3, 3]), room('bureau', 'Bureau', [9, 3]), ...more)
    const [question, ...others] = analyse(open()).questions
    expect([question!.id, question!.concerns.map(({ id }) => id).sort(), others]).toEqual(['setting:roomStep', ['bureau', 'sejour'], []])
    expect(analyse(open(choose('roomStep', given(0.5)))).questions).toEqual([])
  })

  test('is asked for a cellar in a land without height', () => {
    expect(analyse(ruleless('ground')).questions.map(({ id, concerns }) => [id, concerns.map((concern) => concern.id)])).toEqual([['setting:groundLevel', ['raft']]])
    const project = done(ruleless('ground'), [choose('groundLevel', given(-0.2))]).project
    expect(analyse(project).questions).toEqual([])
  })

  test('is never asked of a building that does not need it', () => {
    const flat = done(ruleless('headroom', 'roomStep'), [set('roof', ['slopes'], {}), set('roof', ['openings'], undefined)]).project
    expect(analyse(flat).questions.filter(({ setting }) => setting)).toEqual([])
  })
})

/** A command for each value of the project that makes it unknown. */
function valuesIn(project: Project): Extract<Command, { do: 'set' | 'settings' }>[] {
  const fieldsIn = (data: unknown, field: Field = []): Field[] => {
    if (typeof data !== 'object' || data === null) return []
    if ('status' in data) return [field]
    return Object.entries(data).flatMap(([key, entry]) => fieldsIn(entry, [...field, Array.isArray(data) ? Number(key) : key]))
  }
  return [
    ...(['levels', 'assemblies', 'elements'] as const).flatMap((collection) => Object.values(project[collection]).flatMap((entry) =>
      fieldsIn(entry).map((field) => ({ do: 'set' as const, in: collection, id: entry.id, field, to: unknown })))),
    ...fieldsIn({ ground: project.settings.ground, headroom: project.settings.headroom, roomStep: project.settings.roomStep })
      .map((field) => ({ do: 'settings' as const, field, to: { status: 'unknown' } satisfies Value })),
  ]
}

/** What one sees of a drawing, whatever the order and the direction of its lines. */
function pictureOf(result: ReturnType<typeof planDrawing>): string {
  if ('missing' in result) return result.missing.join(' ')
  const [ox, oy] = result.origin
  const spot = ([x, y]: readonly [number, number]) => `${(x - ox).toFixed(2)} ${(y - oy).toFixed(2)}`
  const marks = result.marks.flatMap((mark) => {
    if (mark.kind === 'text') return [`${mark.ink} ${mark.text} ${spot(mark.at)}`]
    if (mark.kind !== 'line') return []
    return [...mark.points.slice(1), ...(mark.closed ? [mark.points[0]!] : [])].map((to, i) => `${mark.ink} ${[spot(mark.points[i]!), spot(to)].sort().join(' - ')}`)
  })
  return [...result.notes, ...new Set(marks)].sort().join('\n')
}
