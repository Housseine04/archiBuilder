import { describe, expect, test } from 'vitest'
import type { Command, Element, Id, Param, Project, Value } from '../src/core/types'
import { lengthName } from '../src/core/length-names'
import { area } from '../src/plan'
import { analyse, heightOf, storeyPlan } from '../src/project'
import { accepted, compare, corrected, findingsOf, propose, readLines, rejected, suggestionsFor, type KeptReading } from '../src/reading'
import { withFound } from '../src/reading/values'
import { after, chain, emptyVilla, groundLines, kept, pen, sectionLines, SIZE, southLines } from './reading-villa'

/** Everything a little beside its place, as Claude sees it. */
const p = pen([493, 1564], 50)
const read = (project: Project, ...readings: KeptReading[]) => {
  const proposal = propose(project, readings)
  return { ...proposal, project: after(project, proposal.commands, 'claude') }
}
const of = <T extends Element['type']>(project: Project, type: T, storey = 'storey0') =>
  Object.values(project.elements).filter((one): one is Extract<Element, { type: T }> => one.type === type && one.storey === storey)
const number = (param: Param | undefined) => (param && 'value' in param ? param.value : undefined)
const questions = (project: Project) => analyse(project).questions.map(({ text }) => text)
const given = (value: number): Value => ({ status: 'confirmed', value, origin: { kind: 'architect' } })

/** A house of 8 m by 8 m whose east side is round: it swells by 2 m in its middle. */
const ROUND = `vu 1 K7TD
feuille plan "Plan RDC" m
${chain((x) => p(x, 9), 0, ['8,00'])}
${chain((y) => p(-1, y), 0, ['8,00'])}
mur sud ext ${p(0, 0)} ${p(8, 0)} ep "0,40"
mur est ext ${p(8, 0)} arc ${p(10, 4)} ${p(8, 8)} ep "0,40"
mur nord ext ${p(8, 8)} ${p(0, 8)} ep "0,40"
mur ouest ext ${p(0, 8)} ${p(0, 0)} ep "0,40"`

describe('the lines say what a building can be', () => {
  const things = (lines: string) => readLines(kept('plan0', lines)).reading.things
  const problems = (lines: string) => readLines(kept('plan0', lines)).problems.map(({ text }) => text)

  test('a curve goes through a point between two others', () => {
    expect(things('mur m1 ext 1:100,100 arc 1:200,50 1:300,100 1:300,200')).toMatchObject([{ kind: 'wall', points: [{}, {}, {}], arcs: { 0: {} } }])
    expect(things('plancher 1:100,100 1:300,100 1:300,200 arc 1:200,250')).toMatchObject([{ kind: 'slab', points: [{}, {}, {}], arcs: { 2: {} } }])
    expect(problems('mur m1 ext arc 1:100,100 1:300,100\nlimite 1:100,100 1:300,100 arc 1:200,50')).toEqual(['un arc va entre deux points', 'un arc va entre deux points'])
  })

  test('a figure may have two readings', () => {
    expect(things('cote 1:10,10 1:200,10 "3,20" ou "3,26" ~50')).toMatchObject([{ text: '3,20', others: { text: '3,26' }, certainty: 0.5 }])
    expect(things('cote 1:10,10 1:200,10 "3,20"')[0]).not.toHaveProperty('others')
  })

  test('a roof has a slope, a gable or an unknown slope for each side', () => {
    expect(things('toit 1:10,10 1:90,10 1:90,60 1:10,60 pentes "35°" - ? "70 %"')).toMatchObject([{ kind: 'roof', slopes: ['35°', null, '', '70 %'] }])
    expect(problems('toit 1:10,10 1:90,10 1:90,60 1:10,60 pentes "35°" -')).toEqual(['il faut pour chaque côté une pente, ? ou -'])
    expect(problems('plancher 1:10,10 1:90,10')).toEqual(['il faut au moins 3 points'])
  })

  test('a void needs no name', () => {
    expect(things('vide 1:10,10\nvide 1:50,10 "Vide sur séjour"')).toMatchObject([{ kind: 'room', use: 'void', name: 'Vide' }, { use: 'void', name: 'Vide sur séjour' }])
  })
})

describe('a plan with other shapes than straight walls', () => {
  test('a round façade keeps its curve, and closes the room', () => {
    const { project } = read(emptyVilla(), kept('plan0', ROUND + `\npiece ${p(4, 4)} "Séjour"`))
    const round = of(project, 'wall').find(({ path }) => path.bulges)!
    // 2 m for half of the 8 m between its ends: 2 / 4 = 0.5, to the right when the inside is on the left.
    expect(round.path.bulges![0]).toBeCloseTo(-0.5, 1)
    expect(round.path.points.map((at) => at.map((one) => Number(one.toFixed(1))))).toEqual([[8, 0], [8, 8]])
    const room = storeyPlan(project, 'storey0').rooms[0]!
    // The radius outside is (4² + 2²) / (2 × 2) = 5 m, 4.60 m inside. 7.20 × 7.20 inside, up to the chord, and the round part beyond it.
    const half = Math.asin(3.6 / 4.6)
    const beyond = 4.6 ** 2 * half - 3.6 * 4.6 * Math.cos(half)
    const wide = 5 + 4.6 * Math.cos(half) - 0.4
    expect(area(room.boundary!)).toBeCloseTo(wide * 7.2 + beyond, 0)
  })

  test('the same façade read the other way round is the same wall', () => {
    const other = ROUND.replace(/^mur est.*$/m, `mur est ext ${p(8, 8)} arc ${p(10, 4)} ${p(8, 0)} ep "0,40"`)
    const round = of(read(emptyVilla(), kept('plan0', other)).project, 'wall').find(({ path }) => path.bulges)!
    expect(round.path.bulges![0]).toBeCloseTo(-0.5, 1)
    expect(round.path.points[0]![1]).toBeCloseTo(0, 1)
  })

  test('a limit parts two rooms without a wall, and a void has no floor', () => {
    const { project } = read(emptyVilla(), kept('plan0', ROUND + `\nlimite ${p(4, 0.4)} ${p(4, 7.6)}\npiece ${p(2, 4)} "Séjour"\nvide ${p(7, 4)} "Vide sur entrée"`))
    const [living, open] = ['Séjour', 'Vide sur entrée'].map((name) => of(project, 'room').find((room) => room.name === name)!)
    expect([living!.use, open!.use]).toEqual(['interior', 'void'])
    expect(of(project, 'limit')).toHaveLength(1)
    // From the wall at 0.40 to the limit at 4.00, over 7.20 m.
    expect(area(storeyPlan(project, 'storey0').rooms.find(({ id }) => id === living!.id)!.boundary!)).toBeCloseTo(3.6 * 7.2, 0)
  })

  test('a floor goes along the walls, with its hole', () => {
    const { project, notes } = read(emptyVilla(), kept('plan0', `${ROUND}
plancher ${p(0, 0)} ${p(8, 0)} arc ${p(10, 4)} ${p(8, 8)} ${p(0, 8)}
tremie ${p(2, 2)} ${p(4, 2)} ${p(4, 5)} ${p(2, 5)}
tremie ${p(12, 2)} ${p(13, 2)} ${p(13, 5)}`))
    const [slab] = of(project, 'slab')
    expect(slab!.outline.points).toEqual([[0, 0], [8, 0], [8, 8], [0, 8]])
    expect(slab!.outline.bulges![1]).toBeCloseTo(-0.5, 1)
    expect(slab!.holes).toHaveLength(1)
    expect(slab!.holes[0]!.points[0]![0]).toBeCloseTo(2, 1)
    expect(slab!.top).toEqual({ level: project.storeys.storey0!.level })
    // Nobody wrote how thick it is.
    expect(number(project.assemblies[slab!.assembly]!.layers[0]!.thickness)).toBeUndefined()
    expect(notes.map(({ text }) => text)).toContain("Cette trémie n'est dans aucun plancher lu : elle n'est pas reprise.")
  })

  test('a roof has the slopes that are written, and asks for the others', () => {
    const roof = `\ntoit ${p(-0.5, -0.5)} ${p(8.5, -0.5)} ${p(8.5, 8.5)} ${p(-0.5, 8.5)} pentes "35°" - "70 %" ?`
    const { project } = read(emptyVilla(), kept('plan2', ROUND.replace('Plan RDC', 'Plan R+2') + roof, undefined), kept('plan0', ROUND))
    expect(of(project, 'roof', 'storey2')).toHaveLength(0)
    const sheeted = after(emptyVilla(), [{ do: 'add', to: 'sheets', entry: { id: 'plan2', name: 'Plan R+2', shows: { kind: 'plan', storey: 'storey2' }, size: SIZE } }])
    const made = read(sheeted, kept('plan2', ROUND + roof)).project
    const [found] = of(made, 'roof', 'storey2')
    // 70 cm up for 100 along: the arc tangent of 0.7 is 34.99°.
    expect([0, 1, 2, 3].map((side) => number(found!.slopes[side]))).toEqual([35, undefined, 34.99, undefined])
    expect(Object.keys(found!.slopes)).toEqual(['0', '2', '3'])
    expect(questions(made).filter((text) => /pente/i.test(text))).toHaveLength(1)
  })
})

describe('two values for one thing', () => {
  const found = (value: number, kind: 'written' | 'measured', sheet: string) =>
    ({ status: 'proposed', value, certainty: 0.8, origin: kind === 'written' ? { kind, sheet } : { kind, sheet, precision: 0.02 } }) as const
  const source = { place: { precision: 0.02 } } as Parameters<typeof withFound>[2]

  test('what one sheet writes takes the place of what another one only measured', () => {
    // 2 cm apart on a photo: the same length. 40 cm apart: the figure was perhaps read wrongly, so the measured one stays beside it.
    expect(withFound(found(1.42, 'measured', 'plan'), found(1.4, 'written', 'facade'), source)).toEqual(found(1.4, 'written', 'facade'))
    expect(withFound(found(1.8, 'measured', 'plan'), found(1.4, 'written', 'facade'), source)).toMatchObject({
      value: 1.4, origin: { kind: 'written' }, candidates: [{ value: 1.8, origin: { kind: 'measured' } }],
    })
    expect(withFound(found(1.4, 'written', 'plan'), found(1.42, 'measured', 'facade'), source)).toBeNull()
  })

  const windowed = (figures: string) => read(emptyVilla(), kept('plan0', `${ROUND}\nfenetre sud ${p(2, 0)} ${p(3.8, 0)} l ${figures} h "1,40" a "0,90"`)).project

  test('the one that fits the drawing is kept alone', () => {
    // 1.80 m on the drawing: 1,30 was misread.
    expect(of(windowed('"1,30" ou "1,80"'), 'opening')[0]!.width).toMatchObject({ status: 'proposed', value: 1.8, origin: { text: '1,80' } })
    expect(of(windowed('"1,30" ou "1,80"'), 'opening')[0]!.width).not.toHaveProperty('candidates')
  })

  test('both are kept when both can be there, and the architect chooses', () => {
    const project = windowed('"1,80" ou "1,86"')
    const [opening] = of(project, 'opening')
    expect(opening!.width).toMatchObject({ value: 1.8, candidates: [{ value: 1.86, origin: { kind: 'written', text: '1,86' } }] })
    expect(questions(project).some((text) => text.startsWith('On trouve deux valeurs'))).toBe(true)
    const finding = findingsOf(project, 'plan0').find(({ entry }) => entry === opening!.id)!
    const width = finding.values.find(({ field }) => field[0] === 'width')!
    expect(width.others).toMatchObject([{ value: 1.86, from: 'écrit sur la feuille « Plan RDC »' }])
    const [other] = width.others
    const chosen = after(project, corrected(finding, width.field, other!.value, other!.origin))
    expect(of(chosen, 'opening')[0]!.width).toEqual({ status: 'confirmed', value: 1.86, origin: { kind: 'written', sheet: 'plan0', at: expect.anything(), text: '1,86' } })
  })

  test('a figure far from the drawing keeps what the drawing says beside it', () => {
    const { width } = of(windowed('"2,80"'), 'opening')[0]!
    expect(width).toMatchObject({ value: 2.8, candidates: [{ origin: { kind: 'measured' } }] })
    expect((width as { candidates: Array<{ value: number }> }).candidates[0]!.value).toBeCloseTo(1.8, 1)
  })

  test('a façade that gives another height than the plan does not replace it', () => {
    // On the plan the door of the south façade is 2,30 high. Here the façade writes 2,10.
    const facade = southLines().replace(/^(porte .*)$/m, '$1 h "2,10"')
    const { project } = read(emptyVilla(), kept('plan0', groundLines()), kept('coupe', sectionLines()), kept('sud', facade))
    const door = of(project, 'opening').find(({ kind, height }) => kind === 'door' && number(height) === 2.3)!
    expect(door.height).toMatchObject({ value: 2.3, candidates: [{ value: 2.1, origin: { sheet: 'sud', text: '2,10' } }] })
    // Once the plan is refused, the façade still says what it says.
    const refused = after(project, rejected(project, findingsOf(project, 'plan0').filter(({ entry }) => entry === door.id).map((one) => ({ ...one, isNew: false }))))
    expect((refused.elements[door.id] as typeof door).height).toMatchObject({ status: 'unknown', candidates: [{ value: 2.1 }] })
  })
})

describe('a figure knows what it measures', () => {
  const ground = read(emptyVilla(), kept('plan0', groundLines())).project
  const named = (project: Project, text: string) => Object.values(project.dimensions).flatMap(({ value, measures }) =>
    ('between' in measures && measures.between && value === Number(text.replace(',', '.')) ? [measures.between] : []))

  test('from jamb to jamb, and from wall to wall', () => {
    const [width] = named(ground, '1,10')
    expect(width).toMatchObject({ from: { kind: 'opening', edge: 'start' }, to: { kind: 'opening', edge: 'end' }, seen: { status: 'proposed' } })
    // 4.90 m in the kitchen, between the west façade and the wall at 5.35.
    const [kitchen] = named(ground, '4,90')
    expect([kitchen!.from.kind, kitchen!.to.kind]).toEqual(['wall', 'wall'])
    expect(lengthName(ground, [kitchen!.from, kitchen!.to])).toMatchObject({ noun: 'distance' })
  })

  test('so that a width which the model does not have is asked', () => {
    const wrong = read(emptyVilla(), kept('plan0', groundLines())).project
    const door = of(wrong, 'opening').find(({ kind, wall }) => kind === 'door' && of(wrong, 'wall').find(({ id }) => id === wall)!.external)!
    const wider = after(wrong, [{ do: 'set', in: 'elements', id: door.id, field: ['width'], to: given(1.3) }])
    expect(questions(wider).filter((text) => !questions(wrong).includes(text)).join()).toMatch(/1,10/)
  })

  test('and is accepted with its figure', () => {
    const finding = findingsOf(ground, 'plan0').find(({ entry }) => {
      const measures = ground.dimensions[entry]?.measures
      return measures !== undefined && 'between' in measures && measures.between !== undefined
    })!
    const done = after(ground, accepted([finding]))
    expect(done.dimensions[finding.entry]).toMatchObject({ seen: { status: 'confirmed' }, measures: { between: { seen: { status: 'confirmed' } } } })
  })
})

describe('heights of other buildings', () => {
  /** A living room 1.50 m above the entrance, and the bedrooms 1.50 m above it. */
  const split = (): Project => {
    const base = emptyVilla()
    const heights = [0, 1.5, 3]
    return after(base, [
      ...heights.map((elevation, i): Command => ({ do: 'set', in: 'levels', id: base.storeys[`storey${i}`]!.level, field: ['elevation'], to: given(elevation) })),
      { do: 'set', in: 'storeys', id: 'storey1', field: ['name'], to: 'Salon' },
    ])
  }

  test('the walls of a half level go up to the storey over them, and its stair to the next half', () => {
    const lines = ROUND + `\nmur c1 cloison ${p(4, 0.4)} ${p(4, 7.6)}\nescalier ${p(2, 2)} ${p(2, 5)} l "1,00" n "9"`
    const { project } = read(split(), kept('plan0', lines))
    const inner = of(project, 'wall').find(({ external }) => !external)!
    expect(inner.top.level).toBe(project.storeys.storey2!.level)
    expect(of(project, 'stair')[0]!.to.level).toBe(project.storeys.storey1!.level)
  })

  test('a flight that arrives is not read twice', () => {
    const flight = `\nescalier ${p(2, 2)} ${p(2, 5)} l "1,00" n "9"`
    const { project } = read(split(), kept('plan0', ROUND + flight), kept('plan1', ROUND + flight))
    expect(of(project, 'stair')).toHaveLength(1)
    expect(of(project, 'stair', 'storey1')).toHaveLength(0)
  })

  test('the ridge of a section measures the roof', () => {
    const sheeted = after(emptyVilla({ heights: [3.2, 3.1, 3.1] }), [{ do: 'add', to: 'sheets', entry: { id: 'plan2', name: 'Plan R+2', shows: { kind: 'plan', storey: 'storey2' }, size: SIZE } }])
    const roof = `\ntoit ${p(0, 0)} ${p(8, 0)} ${p(8, 8)} ${p(0, 8)} pentes "45°" - "45°" -`
    const section = sectionLines().replace(/^niveau .*Point haut"$/m, `niveau ${pen([446, 1526], 50)(16, 13.4)} "+13,40" "Faîtage"`).replace(/^cote .*"(0,35|9,75)"$/gm, '')
    const { project } = read(sheeted, kept('plan2', ROUND + roof), kept('coupe', section))
    const ridge = Object.values(project.dimensions).find(({ measures }) => 'between' in measures && measures.between?.to.kind === 'ridge')!
    expect(ridge).toMatchObject({ value: 13.4, measures: { label: 'Hauteur du faîtage' } })
    // The eaves are at 9.40, and 4 m of half a span at 45° are 4 m more: 13.40. Nothing to ask.
    expect(heightOf(project, of(project, 'roof', 'storey2')[0]!.top)).toBeCloseTo(9.4)
    expect(questions(project).filter((text) => /faîtage/i.test(text))).toEqual([])
  })

  test('a title names a storey by its own name', () => {
    const project = after(split(), [{ do: 'add', to: 'sheets', entry: { id: 'new', name: 'scan', shows: { kind: 'unknown' }, size: SIZE } }])
    expect(suggestionsFor(project, project.sheets.new!, kept('new', 'feuille plan "Plan du salon"'))[0]).toMatchObject({ shows: { id: 'storey1' }, reasons: ['le titre dit « Plan du salon »'] })
  })
})

describe('a newer plan', () => {
  const tall = () => {
    const first = read(emptyVilla({ heights: [3, 3, 3] }), kept('plan0', ROUND)).project
    return after(first, [{ do: 'settings', field: ['planCut'], to: 1.2 }, ...of(first, 'wall').map(({ id }): Command => ({ do: 'set', in: 'elements', id, field: ['top'], to: { level: first.storeys.storey2!.level } }))])
  }

  test('does not draw again the walls that come up from the storey below', () => {
    const { project, notes } = read(tall(), kept('plan1', ROUND + `\nmur c1 cloison ${p(4, 0.4)} ${p(4, 7.6)} ep "10 cm"`))
    expect(of(project, 'wall', 'storey1')).toHaveLength(1)
    expect(notes.filter(({ text }) => text.startsWith("Ce mur vient d'un autre étage"))).toHaveLength(4)
  })

  test('sees no change in a round wall, and sees a room that has become a void', () => {
    const before = read(emptyVilla(), kept('plan0', ROUND + `\npiece ${p(4, 4)} "Séjour"`)).project
    const sheeted = after(before, [{ do: 'add', to: 'sheets', entry: { id: 'new', name: 'Indice B', shows: { kind: 'plan', storey: 'storey0' }, size: SIZE } }])
    expect(compare(sheeted, kept('new', ROUND + `\npiece ${p(4, 4)} "Séjour"`))!.differences).toEqual([])
    expect(compare(sheeted, kept('new', ROUND + `\nvide ${p(4, 4)}`))!.differences.map(({ text }) => text)).toEqual(["La pièce « Séjour » est un vide : il n'y a plus de sol"])
  })
})
