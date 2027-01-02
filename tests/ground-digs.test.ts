import { describe, expect, it } from 'vitest'
import { createDigger, groundSection, readGround, type Dig, type Side } from '../src/ground'
import { above, areaOf, at, box, build, flat, given, held, house, isClosed, levels, line, noSea, open, plot, point, sloped, terrainOf, unknown, volumeOf } from './ground-building'

const digger = await createDigger()
const empty = build(levels)
const level = flat('terrain', box(-20, -20, 20, 20), 0)

const well = (outline: ReturnType<typeof box>, bottom: number, ...sides: Side[]): Dig => ({ id: 'w', name: 'Patio', kind: 'well', outline, bottom: at('zero', bottom), sides })

/** How much earth a dig takes out of a level plot of 1600 m², and the volume of its walls. */
function dug(dig: Dig) {
  const [without, digged] = [[], [dig]].map((digs) => digger(terrainOf(plot([level], digs), empty)))
  const low = Math.min(...digged!.earth!.positions.filter((_, i) => i % 3 === 2))
  for (const { volume } of [{ volume: digged!.earth! }, ...digged!.walls]) expect(isClosed(volume)).toBe(true)
  // The plot without the dig goes down to −1,00 only.
  expect(volumeOf(without!.earth!)).toBeCloseTo(1600 * 1, 1)
  return { earth: 1600 * -low - volumeOf(digged!.earth!), walls: digged!.walls.reduce((sum, { volume }) => sum + volumeOf(volume), 0) }
}

describe('a light well', () => {
  it('has its retaining walls around the clear space', () => {
    const { earth, walls } = dug(well(box(0, 0, 2, 3), -2, held(0.2), held(0.2), held(0.2), held(0.2)))
    // (2 + 2 × 0,20) × (3 + 2 × 0,20) × 2 = 2,40 × 3,40 × 2 = 16,32 m³.
    expect(earth).toBeCloseTo(16.32, 2)
    // 16,32 − 2 × 3 × 2 = 4,32 m³.
    expect(walls).toBeCloseTo(4.32, 2)
  })

  it('opens upwards between slopes', () => {
    const { earth, walls } = dug(well(box(0, 0, 2, 3), -2, sloped(45), sloped(45), sloped(45), sloped(45)))
    // At 45° the top is 2 m further on each side: 6 × 7 = 42. Halfway 4 × 5 = 20. (6 + 4 × 20 + 42) × 2 / 6 = 42,67 m³.
    expect(earth).toBeCloseTo(42.667, 2)
    expect(walls).toBe(0)
  })

  it('keeps its slopes together around an inner corner', () => {
    const outline = { points: [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]] as [number, number][] }
    const { earth } = dug(well(outline, -1, ...Array<Side>(6).fill(sloped(45))))
    // At t above the bottom: (4 + 2t)² − 2². From 0 to 1: (6³ − 4³) / 6 − 4 = 21,33 m³.
    expect(earth).toBeCloseTo(21.333, 2)
  })

  it('carries a retaining wall on beside a slope', () => {
    const { earth, walls } = dug(well(box(0, 0, 2, 3), -2, sloped(45), held(0.2), open, held(0.2)))
    // 2,40 m wide: 3 × 2 upright and 2 × 2 / 2 in the slope = 8 m², 19,20 m³. The two walls: 2 × 0,20 × 8 = 3,20 m³.
    expect(earth).toBeCloseTo(19.2, 2)
    expect(walls).toBeCloseTo(3.2, 2)
  })

  it('is the same whichever way its outline was drawn', () => {
    const clockwise = { points: [[0, 0], [0, 3], [2, 3], [2, 0]] as [number, number][] }
    // The third side, from (2 ; 3) to (2 ; 0), is the one with a wall: 0,20 × 3 × 2 = 1,20 m³.
    expect(dug(well(clockwise, -2, open, open, held(0.2), open)).walls).toBeCloseTo(1.2, 2)
  })
})

describe('a ramp', () => {
  const ramp = (left: Side, right: Side): Dig => ({ id: 'r', kind: 'ramp', path: { points: [[-5, 0], [5, 0]] }, width: given(3), from: at('zero'), to: at('zero', -2), left, right })

  it('goes down evenly', () => {
    // A wedge: 10 × 3 × 2 / 2 = 30 m³. Each wall: 10 × 0,20 × 2 / 2 = 2 m³, in an opening wider by as much.
    expect(dug(ramp(open, open)).earth).toBeCloseTo(30, 2)
    const { earth, walls } = dug(ramp(held(0.2), held(0.2)))
    expect([earth, walls].map((volume) => Math.round(volume * 100) / 100)).toEqual([34, 4])
  })

  it('shows its slope in a section along it, and the ground as it was', () => {
    const { top, before } = groundSection(terrainOf(plot([level], [ramp(open, open)]), empty), line([-20, 0], [20, 0]))
    const rounded = (points: readonly (readonly [number, number])[]) => points.map(([x, z]) => [Math.round(x * 100) / 100, Math.round(z * 100) / 100 + 0])
    expect(top.map(({ kind, points }) => [kind, rounded(points)])).toEqual([
      ['given', [[-20, 0], [-5, 0]]], ['dug', [[-5, 0], [5, -2], [5, 0]]], ['given', [[5, 0], [20, 0]]],
    ])
    expect(before.map(rounded)).toEqual([[[-5, 0], [5, 0]]])
  })
})

describe('what cannot be dug', () => {
  const read = (dig: Dig) => readGround(house, plot([point('A', [0, -5], above(0))], [dig]), noSea)

  it('asks for what is missing, once', () => {
    const wall: Side = { hold: 'wall', thickness: unknown }
    const { terrain, questions } = read({ ...well(box(2, -2, 4, 0), 0, wall, wall, open, wall), bottom: { level: 'zero', offset: unknown } } as Dig)
    expect(questions.map(({ text }) => text)).toEqual([
      "Quelle est l'épaisseur des murs de soutènement de la cour anglaise « Patio », en mètres ?",
      'Quel est le décalage entre le niveau « zero » et le fond de la cour anglaise « Patio », en mètres ?',
    ])
    expect(terrain?.cuts.some(({ by }) => by === 'dig')).toBe(false)
  })

  it('says why', () => {
    expect(read(well(box(2, -2, 4, 0), -2, sloped(95), open, open, open)).problems)
      .toEqual(["La cour anglaise « Patio » n'est pas creusée : la pente d'un talus se mesure depuis l'horizontale, entre 0 et 90 degrés."])
    const why = (dig: Dig) => read(dig).problems.map((problem) => problem.replace("La cour anglaise « Patio » n'est pas creusée : ", ''))
    expect(why(well(box(2, -2, 4, 0), -2, open, open, open))).toEqual(['son contour a 4 côtés, et 3 disent ce qui retient la terre.'])
    expect(why(well(box(2, -2, 4, 0), -2, held(-0.2), open, open, open))).toEqual(["l'épaisseur d'un mur de soutènement est supérieure à zéro."])
    expect(why(well({ points: [[0, 0], [2, 3], [2, 0], [0, 5]] }, -2, open, open, open, open))).toEqual(['son contour se croise.'])
    expect(why(well({ points: [[0, 0], [2, 0], [4, 0]] }, -2, open, open, open))).toEqual(["son contour n'entoure aucune surface."])
  })
})

describe('a dig above the ground', () => {
  const said = (dig: Dig) => readGround(empty, plot([level], [dig]), noSea).problems
  const advice = " Rien n'y est remblayé : pour un sol plus haut que le terrain, donnez-lui une zone plate à cette hauteur."

  it('fills nothing: it leaves the ground as it is', () => {
    const { terrain } = readGround(empty, plot([level], [well(box(0, 0, 2, 3), 1, open, open, open, open)]), noSea)
    const { earth } = groundSection(terrain!, line([-20, 1], [20, 1]))
    // 40 m wide, 1 m deep.
    expect(areaOf(earth)).toBeCloseTo(40, 3)
  })

  it('says so, with what gives a higher ground', () => {
    expect(said(well(box(0, 0, 2, 3), 1, open, open, open, open))).toEqual([`La cour anglaise « Patio » ne creuse rien : son fond est au-dessus du terrain.${advice}`])
    // A ramp that starts 0,50 m over the land and goes down into it.
    const ramp: Dig = { id: 'r', name: 'Garage', kind: 'ramp', path: { points: [[-5, 0], [5, 0]] }, width: given(3), from: at('zero', 0.5), to: at('zero', -2), left: open, right: open }
    expect(said(ramp)).toEqual([`Le fond de la rampe « Garage » passe jusqu'à 0,50 m au-dessus du terrain.${advice}`])
  })

  it('says nothing of a dig in the ground, nor of a ramp that comes up to the land', () => {
    expect(said(well(box(0, 0, 2, 3), -2, open, open, open, open))).toEqual([])
    expect(said({ id: 'r', kind: 'ramp', path: { points: [[-5, 0], [5, 0]] }, width: given(3), from: at('zero', 0.05), to: at('zero', -2), left: open, right: open })).toEqual([])
  })
})
