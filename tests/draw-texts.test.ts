import { describe, expect, test } from 'vitest'
import { READY } from '../src/app/plans/styles'
import type { Project } from '../src/core/types'
import { elevationDrawing, planDrawing, sectionDrawing, type Drawing } from '../src/draw'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { after, set } from './core-sample'
import { collisions, crossedFigures } from './draw-collisions'
import { drawn, extent, textsOf, withSettings, type Dot } from './draw-reading'
import { assembly, known, loop, room, storey } from './plan-building'

/** The whole villa is drawn many times: longer than usual on a busy machine. */
const SLOW = { timeout: 60_000 }

/** Names, areas and dimensions: where they stand, and whether they can be read. */

const villa = sampleVilla()

async function drawingsAt(project: Project, scale: number): Promise<Drawing[]> {
  const scaled = { ...project, settings: { ...project.settings, scales: { plan: scale, section: scale, elevation: scale } } }
  const shaper = await createShaper()
  shaper.update(scaled)
  return [
    ...Object.keys(project.storeys).map((id) => planDrawing(scaled, id)),
    ...Object.keys(project.sections).map((id) => sectionDrawing(scaled, id, shaper.all())),
    ...Object.keys(project.elevations).map((id) => elevationDrawing(scaled, id, shaper.all())),
  ].map(drawn)
}

describe('nothing covers a text', SLOW, () => {
  test.each([20, 50, 100, 200, 500])('no text of the villa touches another one, a cut wall or the ticks of a chain at 1:%i', async (scale) => {
    for (const drawing of await drawingsAt(villa, scale)) expect(collisions(drawing), drawing.title).toEqual([])
  })

  // The chain in front of the top storey runs over the terrace, between parapets that are not square to it.
  test.each([50, 100, 200])('no figure of a dimension lies on a line of the building at 1:%i', (scale) => {
    const project = withSettings(villa, { scales: { plan: scale, section: scale, elevation: scale } })
    for (const { name, manner } of READY) {
      const styled = { ...project, settings: { ...project.settings, style: manner } }
      expect(Object.keys(villa.storeys).map((storey) => crossedFigures(drawn(planDrawing(styled, storey)))), name).toEqual([[], [], []])
    }
  })

  test('nor do the names of doors and windows', () => {
    for (const id of Object.keys(villa.storeys)) expect(collisions(drawn(planDrawing(villa, id, { openingLabels: true })))).toEqual([])
  })
})

describe('names of rooms', SLOW, () => {
  const roomsOf = (id: string) => Object.values(villa.elements).filter((element) => element.type === 'room' && element.storey === id)

  // At 1:200 the wardrobe is 1.375 m / 200 = 7 mm wide: too narrow for its name, which stands beside the building.
  test.each([100, 200, 500])('at 1:%i every room keeps its name and its area', async (scale) => {
    const plans = (await drawingsAt(villa, scale)).slice(0, 3)
    for (const [i, id] of Object.keys(villa.storeys).entries()) {
      const written = textsOf(plans[i]!.marks, 'text').join(' ')
      for (const { name } of roomsOf(id)) expect(written).toContain(name)
      expect(written.match(/m²/g)).toHaveLength(roomsOf(id).length)
    }
  })

  test('a section writes a name on two lines at most', async () => {
    const sections = (await drawingsAt(villa, 100)).slice(3, 5)
    const written = sections.flatMap(({ marks }) => textsOf(marks, 'text')).join(' / ')
    expect(written).toContain('Atelier')
    expect(written).toMatch(/Salle de bains|Salle de \/ bains|Salle \/ de bains/)
  })
})

describe('dimensions', () => {
  /** Figures of the chains around the building, from the smallest place on paper to the largest. */
  const outside = (drawing: Drawing) => {
    const walls = extent(drawing.marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === 'cut' ? mark.points : [])))
    return drawing.marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'dimension'
      && (mark.at[0] < walls.left || mark.at[0] > walls.right || mark.at[1] < walls.bottom || mark.at[1] > walls.top) ? [mark.text] : []))
  }

  test('a curved façade is measured from end to end', () => {
    // 10 × 6 m, with a bottom side that swells outwards by 0.25 × 10 / 2 = 1.25 m.
    const walls = loop([[0, 0], [10, 0], [10, 6], [0, 6]], 'plain').map((one, i) => ({
      ...one, top: { level: 'level', offset: known(2.8) }, path: i === 0 ? { ...one.path, bulges: { 0: -0.25 } } : one.path,
    }))
    const curved = drawn(planDrawing(withSettings(storey([assembly('plain', 0.2)], [...walls, room('hall', [5, 3])])), 'ground'))
    // 10.00 + 0.20 = 10.20 m below and above. On both sides the wall, the curve, and both together. Along the curve, its length and its radius.
    const figures = outside(curved)
    expect(figures.filter((text) => text === '10,20')).toHaveLength(2)
    expect(figures).toHaveLength(10)
  })

  test('chains stand outside, also while a room is not closed', () => {
    const [open, complete] = [incompleteVilla(), villa].map((project) => drawn(planDrawing(project, 'ground')))
    // The inside walls that wait for their thickness change nothing around the building.
    expect(outside(open!).sort()).toEqual(outside(complete!).sort())
    expect(textsOf(open!.marks, 'dimension').length).toBeLessThanOrEqual(textsOf(complete!.marks, 'dimension').length)
  })
})

describe('the ground in a section', () => {
  /** Where the ground stops against the building, and how long it is on each side, in millimetres of paper. */
  const groundOf = ({ marks, origin, scale }: Drawing) => marks.flatMap((mark) => {
    if (mark.kind !== 'line' || mark.ink !== 'cut' || mark.points.length !== 2 || mark.points.some(([, y]) => Math.abs(y - origin[1]) > 1e-6)) return []
    const [a, b] = mark.points as readonly Dot[] as [Dot, Dot]
    return [{ from: ((a[0] - origin[0]) * scale) / 1000, to: ((b[0] - origin[0]) * scale) / 1000, length: b[0] - a[0] }]
  })

  const lowered = after(villa, Object.values(villa.levels).map(({ id, elevation }) =>
    set(id, ['elevation'], known('value' in elevation ? elevation.value - 3.2 : 0), 'levels')))

  // Coupe AA cuts both façades, 0.45 m outside their inside faces at 0 and 14 m. The raft is wider, but lies under the ground.
  test.each([['of the villa', villa], ['with a basement 3.20 m deep', lowered]])('%s: it touches both façades', async (_, project) => {
    const [left, right, ...others] = groundOf((await drawingsAt(project, 50))[3]!)
    expect(others).toEqual([])
    expect(left!.to).toBeCloseTo(-0.45, 6)
    expect(right!.from).toBeCloseTo(14.45, 6)
    expect(Math.abs(left!.length - right!.length)).toBeLessThan(5)
    expect(Math.min(left!.length, right!.length)).toBeGreaterThan(8)
  }, 20_000)
})
