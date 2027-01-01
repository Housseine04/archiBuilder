import { describe, expect, it } from 'vitest'
import { groundSection, readGround, type LandMark, type Relief } from '../src/ground'
import { above, box, flat, given, line, noSea, nothing, plot, point, terrainOf, unknown } from './ground-building'

/** The heights of the ground along a section line, as the architect would read them on the drawing. */
function read(marks: LandMark[], y: number, sea = noSea) {
  const { top } = groundSection(terrainOf(plot(marks), nothing, sea), line([-20, y], [20, y]))
  return (x: number) => {
    for (const { kind, points } of top) for (let i = 1; i < points.length; i++) {
      const [[ax, az], [bx, bz]] = [points[i - 1]!, points[i]!]
      if (ax <= x && bx >= x && bx > ax) return { kind, height: Math.round((az + ((bz - az) * (x - ax)) / (bx - ax)) * 1000) / 1000 }
    }
    return null
  }
}

describe('the land through a few heights', () => {
  it('is one slope through three points, and level beyond them', () => {
    // 1 m up over 10 m along x, 2 m up over 10 m along y.
    const heights = read([point('A', [0, 0], above(0)), point('B', [10, 0], above(1)), point('C', [0, 10], above(2))], 3)
    // 2 × 1/10 + 3 × 2/10 = 0,80.
    expect(heights(2)).toEqual({ kind: 'given', height: 0.8 })
    // The side from A to C is reached at y = 3: 3 × 2/10 = 0,60, and it goes on.
    expect(heights(-15)).toEqual({ kind: 'extended', height: 0.6 })
  })

  it('is level when one height is given', () => {
    const heights = read([point('A', [3, 4], above(-0.45))], 0)
    expect([-19, 0, 19].map(heights)).toEqual(Array(3).fill({ kind: 'extended', height: -0.45 }))
  })

  it('keeps an upright step between two flat areas', () => {
    const { top } = groundSection(terrainOf(plot([flat('haut', box(-20, -20, 4, 20), 0), flat('bas', box(4, -20, 20, 20), -1.2)])), line([-20, 0], [20, 0]))
    const step = top.flatMap(({ points }) => points).filter(([x]) => Math.abs(x - 4) < 0.01)
    expect(step.map(([, z]) => Math.round(z * 1000) / 1000)).toEqual([0, -1.2])
  })

  it('lets a small flat area count inside a larger one', () => {
    const heights = read([flat('jardin', box(-15, -15, 15, 15), 0), flat('bassin', box(-2, -2, 2, 2), -0.6)], 0)
    expect([-10, 0, 10].map((x) => heights(x)?.height)).toEqual([0, -0.6, 0])
  })

  it('goes evenly along a line with two heights', () => {
    const kerb: LandMark = { id: 'k', kind: 'line', path: { points: [[-10, 0], [0, 0], [10, 0]] }, height: above(0), end: above(1) }
    const edge: LandMark = { id: 'e', kind: 'line', path: { points: [[-10, 10], [10, 10]] }, height: above(3) }
    // Halfway along the kerb: 0,50. Halfway to the other line: (0,50 + 3,00) / 2 = 1,75.
    expect(read([kerb, edge], 0)(0)?.height).toBe(0.5)
    expect(read([kerb, edge], 5)(0)?.height).toBe(1.75)
  })
})

describe('the relief of a map', () => {
  // A slope of 10 %: 102,00 above the sea at x = 0.
  const relief: Relief = {
    step: 5,
    points: Array.from({ length: 11 * 11 }, (_, i) => [(i % 11) * 5 - 25, Math.floor(i / 11) * 5 - 25] as const).map(([x, y]) => [x, y, 102 + x / 10] as const),
  }

  it('is measured from level 0,00', () => {
    // 102,00 + 8/10 − 101,50 = 1,30.
    expect(read([], 0, { zero: given(101.5), relief })(8)).toEqual({ kind: 'given', height: 1.3 })
  })

  it('gives way to what the architect gives', () => {
    const heights = read([flat('terrasse', box(-5, -5, 5, 5), 0)], 0, { zero: given(101.5), relief })
    expect(heights(0)?.height).toBe(0)
    // 102,00 − 15/10 − 101,50 = −1,00 on the map.
    expect(heights(-15)?.height).toBe(-1)
  })

  it('waits for the height of level 0,00, and offers what follows from a known point', () => {
    const { terrain, questions } = readGround(nothing, plot([point('Seuil', [10, 0], above(-0.15))]), { zero: unknown, relief })
    // The point alone still gives a land.
    expect(terrain).not.toBeNull()
    expect(questions.map(({ text, in: where }) => [text, where])).toEqual([['À quelle altitude se trouve le niveau 0,00, en mètres au-dessus de la mer ?', 'zero']])
    // The map says 103,00 there, which is 0,15 below level 0,00.
    expect(questions[0]!.candidates.map(({ value, label }) => [value, label])).toEqual([[103.15, '103,15 m, d\'après la carte à l\'endroit du point « Seuil »']])
  })

  it('takes levels of a surveyor in the same way', () => {
    const survey = (id: string, x: number, height: number): LandMark => ({ id, kind: 'point', at: [x, 0], height: { above: 'sea', value: given(height) } })
    expect(read([survey('a', -10, 54.2), survey('b', 10, 55.2)], 0, { zero: given(55) })(0)?.height).toBe(-0.3)
    const { terrain, questions } = readGround(nothing, plot([survey('a', -10, 54.2)]), noSea)
    expect([terrain, questions.map(({ in: where }) => where)]).toEqual([null, ['zero']])
  })
})

describe('heights that are missing or that disagree', () => {
  it('asks for an unknown height and draws with the others', () => {
    const { terrain, questions, problems } = readGround(nothing, plot([point('A', [0, 0], above(0)), point('Portail', [5, 0], { above: 'zero', value: unknown })]), noSea)
    expect(terrain?.surface.points.some(([, , z]) => z !== 0)).toBe(false)
    expect(questions.map(({ text }) => text)).toEqual(['À quelle hauteur se trouve le point « Portail », en mètres par rapport au niveau 0,00 ?'])
    expect(problems).toEqual([])
  })

  it('says that no height is given', () => {
    const { terrain, problems } = readGround(nothing, plot([]), noSea)
    expect([terrain, problems]).toEqual([null, ["Le terrain n'est pas dessiné : aucune hauteur n'en est donnée."]])
  })

  it('never chooses between two heights for one place', () => {
    const contradiction = (marks: LandMark[]) => {
      const { terrain, problems } = readGround(nothing, plot(marks), noSea)
      expect(terrain).toBeNull()
      return problems
    }
    expect(contradiction([flat('Terrasse', box(0, 0, 5, 5), 0), point('Borne', [2, 2], above(-0.3))]))
      .toEqual(["Le terrain a deux hauteurs au même endroit : 0,00 m pour la zone plate « Terrasse » et −0,30 m pour le point « Borne ». Corrigez l'une des deux."])
    expect(contradiction([flat('Cour', box(0, 0, 5, 5), 0), flat('Allée', box(3, 1, 12, 4), 0.5)])).toHaveLength(1)
    const contour = (id: string, points: [number, number][], height: number): LandMark => ({ id, name: id, kind: 'line', path: { points }, height: above(height) })
    expect(contradiction([contour('a', [[-5, 0], [5, 0]], 1), contour('b', [[0, -5], [0, 5]], 2)])).toHaveLength(1)
  })
})
