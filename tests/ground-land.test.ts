import { describe, expect, it } from 'vitest'
import { groundSection, readGround, type LandMark, type Relief } from '../src/ground'
import { above, areaOf, box, flat, given, house, line, noSea, nothing, plot, point, terrainOf, unknown } from './ground-building'

const contour = (id: string, points: [number, number][], height: number, end?: number): LandMark =>
  ({ id, name: id, kind: 'line', path: { points }, height: above(height), ...(end !== undefined && { end: above(end) }) })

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

  it('keeps a step between a flat area and a line along its edge', () => {
    const heights = read([flat('terrasse', box(-20, -20, 4, 20), 0), contour('pied', [[4, -20], [4, 20]], -1)], 0)
    expect([3.9, 4.1].map((x) => heights(x)?.height)).toEqual([0, -1])
  })

  it('is whole in a section where the slope changes a hair from the edge of the plot', () => {
    const { earth } = groundSection(terrainOf(plot([contour('a', [[-25, -20], [-25, 20]], 5), contour('b', [[-19.99997, -20], [-19.99997, 20]], 0), contour('c', [[0, -20], [0, 20]], 2)])), line([-20, 0], [20, 0]))
    // From 0,00 to +2,00 over 20 m, then level at +2,00 over 20 m, down to 1 m under the lowest place: 20 × 2 + 20 × 3 = 100 m².
    expect(areaOf(earth)).toBeCloseTo(100, 1)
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

  it('offers the height of the map at a point between its places', () => {
    const { questions } = readGround(nothing, plot([point('Seuil', [2.4, 0], above(0))]), { zero: unknown, relief })
    // 102,00 + 2,40 / 10 = 102,24. The nearest place of the map, at x = 0, says 102,00.
    expect(questions[0]!.candidates.map(({ value }) => value)).toEqual([102.24])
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
    expect(contradiction([contour('a', [[-5, 0], [5, 0]], 1), contour('b', [[0, -5], [0, 5]], 2)])).toHaveLength(1)
    // One outline twice, a point on a line, two lines that share 5 m, and a line that crosses itself at two of its heights.
    expect(contradiction([flat('A', box(0, 0, 5, 5), 0), flat('B', box(0, 0, 5, 5), 1)])).toHaveLength(1)
    expect(contradiction([contour('a', [[-5, 0], [5, 0]], 1), point('P', [0, 0], above(2))]))
      .toEqual(["Le terrain a deux hauteurs au même endroit : 1,00 m pour la ligne « a » et 2,00 m pour le point « P ». Corrigez l'une des deux."])
    expect(contradiction([contour('a', [[-5, 0], [5, 0]], 1), contour('b', [[0, 0], [10, 0]], 2)])).toHaveLength(1)
    expect(contradiction([contour('a', [[-5, -5], [5, 5], [5, -5], [-5, 5]], 0, 3)])).toHaveLength(1)
  })

  it('takes one height that is given twice', () => {
    // Along the line from +1,00 to +2,00, the point in the middle is at +1,50.
    expect(read([contour('a', [[-5, 0], [5, 0]], 1, 2), point('P', [0, 0], above(1.5))], 0)(2.5)?.height).toBe(1.75)
    expect(read([contour('a', [[-5, 0], [5, 0]], 1), contour('b', [[0, 0], [10, 0]], 1)], 0)(8)?.height).toBe(1)
    expect(read([flat('A', box(0, 0, 5, 5), 1), flat('B', box(0, 0, 5, 5), 1)], 2)(2)?.height).toBe(1)
  })

  it('says which mark it leaves out, and draws the land without it', () => {
    const left = (mark: LandMark) => {
      const { terrain, problems } = readGround(nothing, plot([point('A', [9, 9], above(0)), mark]), noSea)
      expect(terrain?.surface.points.every(([, , z]) => z === 0)).toBe(true)
      return problems
    }
    expect(left(flat('Cour', { points: [[0, 0], [5, 0], [2, 0]] }, 1))).toEqual(["La zone plate « Cour » ne compte pas : son contour n'entoure aucune surface."])
    expect(left(flat('Cour', { points: [[0, 0], [2, 3], [2, 0], [0, 5]] }, 1))).toEqual(['La zone plate « Cour » ne compte pas : son contour se croise.'])
    expect(left(contour('Muret', [[0, 0]], 1))).toEqual(["La ligne « Muret » ne compte pas : elle n'a aucune longueur."])
  })

  it('does not draw a plot whose outline crosses itself', () => {
    const { terrain, problems } = readGround(nothing, { ...plot([point('A', [1, 1], above(0))]), outline: { points: [[0, 0], [2, 3], [2, 0], [0, 5]] } }, noSea)
    expect([terrain, problems]).toEqual([null, ["Le terrain n'est pas dessiné : son contour se croise."]])
  })
})

describe('the land of a large survey', () => {
  // 20 contour lines of 150 points, 0,25 m higher each time.
  const survey = plot(Array.from({ length: 20 }, (_, i) =>
    contour(`c${i}`, Array.from({ length: 150 }, (_, k): [number, number] => [-19 + (38 * k) / 149, -19 + 2 * i + 0.4 * Math.sin(k / 9 + i)]), i * 0.25)))

  it('is worked out in less than two seconds', () => {
    const start = performance.now()
    const { terrain } = readGround(nothing, survey, noSea)
    expect(performance.now() - start).toBeLessThan(2000)
    expect(terrain?.surface.points.length).toBeGreaterThanOrEqual(3000)
  }, 20_000)

  it('is kept while only the building or a dig changes', () => {
    const before = readGround(nothing, survey, noSea)
    const after = readGround(house, { ...survey, digs: [] }, { zero: { status: 'unknown' } })
    expect(after.terrain!.surface).toBe(before.terrain!.surface)
    expect(after.terrain!.cuts.length).toBeGreaterThan(0)
  }, 20_000)
})
