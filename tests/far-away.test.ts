import { describe, expect, test } from 'vitest'
import type { Command, Element, Project } from '../src/core'
import { CROQUIS } from '../src/croquis'
import { elevationDrawing, planDrawing, roofPlan, sectionDrawing } from '../src/draw'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import { add, after } from './core-sample'
import { cpuTime } from './cpu-time'
import { croquisOf } from './croquis-house'
import { OUTLINE, pitched, roofed } from './roofed-house'

/** A pillar of 30 cm, as far to the east as to the north: a slip of the hand, or a figure of another sheet. */
const pillarAt = (at: number): Command => add('elements', {
  id: 'far', type: 'pillar', name: 'P9', storey: 'ground', outline: { points: [[at, at], [at + 0.3, at], [at + 0.3, at + 0.3], [at, at + 0.3]] },
  base: { level: 'ground' }, top: { level: 'first' },
})
const at = (scale: number): Command => ({ do: 'settings', field: ['scales'], to: { plan: scale, section: scale, elevation: scale } })
const villa = sampleVilla()

/** In milliseconds of calculation. */
function timeOf<T>(work: () => T): { made: T; time: number } {
  const start = cpuTime()
  const made = work()
  return { made, time: cpuTime() - start }
}

describe('a pillar 300 m away from the villa', () => {
  const project = after(villa, [pillarAt(300), at(50)])

  test('its plan at 1:50 says how large it would be, what would do, and what is so far', () => {
    const { made, time } = timeOf(() => planDrawing(project, 'ground'))
    // 300 m / 50 = 6 m of paper each way, and a little more for the villa itself. Its far corner is at (14, 9), so that √(286² + 291²) = 408 m are left.
    expect(made).toEqual({
      id: 'plan:ground', title: 'Plan RDC',
      missing: [expect.stringMatching(/^À l'échelle 1:50, ce plan mesurerait 6(,\d)? × 6(,\d)? m\. Choisissez l'échelle 1:500, ou vérifiez ce qui est à plus de 40\d m du reste du bâtiment : le poteau « P9 »\.$/)],
    })
    // Without this, 6 squares of 36 million millimetres are kept in memory.
    expect(time).toBeLessThan(2000)
  })

  test('at 1:500 it is drawn, and so are the sections and façades at 1:50, which are long but not high', async () => {
    expect(planDrawing(after(project, [at(500)]), 'ground')).not.toHaveProperty('missing')
    const shaper = await createShaper()
    shaper.update(project)
    for (const id of Object.keys(project.sections)) expect(sectionDrawing(project, id, shaper.all())).not.toHaveProperty('missing')
    for (const id of Object.keys(project.elevations)) expect(elevationDrawing(project, id, shaper.all())).not.toHaveProperty('missing')
  }, 60_000)
})

test('a hall of 300 m has no plan at 1:50, and nothing in it is out of place', () => {
  const side: Array<[number, number]> = [[0, 0], [300, 0], [300, 300], [0, 300]]
  const wall = villa.elements['ground-south']!
  const hall: Project = { ...villa, elements: Object.fromEntries(side.map((from, i) => [`w${i}`, { ...wall, id: `w${i}`, path: { points: [from, side[(i + 1) % 4]!] } } as Element])) }
  // 300 m / 50 = 6 m. At 1:500 it is 60 cm, which is the first scale that leaves it on an A0 sheet of 1,19 × 0,84 m: at 1:250 it would be 1,20 m.
  expect(planDrawing(after(hall, [at(50)]), 'ground')).toMatchObject({ missing: ["À l'échelle 1:50, ce plan mesurerait 6 × 6 m. Choisissez l'échelle 1:500."] })
  expect(planDrawing(after(hall, [at(500)]), 'ground')).not.toHaveProperty('missing')
})

test('a roof plan is held by the same size', () => {
  // The house is 10 m long. Another roof 900 m away in both directions: 900 m / 50 = 18 m of paper.
  const far = pitched({ id: 'far', name: 'Abri', outline: { points: OUTLINE.map(([x, y]) => [x + 900, y + 900]) } })
  expect(roofPlan(roofed([pitched(), at(50)]))).not.toHaveProperty('missing')
  expect(roofPlan(roofed([pitched(), far, at(50)]))).toMatchObject({ missing: [expect.stringContaining('« Abri »')] })
})

describe('croquis, which have no scale to choose', () => {
  test('a pillar 990 m away: the six come in a few seconds, and say why the villa is so small on them', () => {
    const project = after(villa, [pillarAt(990)])
    for (const id of CROQUIS) {
      const { made, time } = timeOf(() => croquisOf(project, id))
      // About one second each. Before, « Volume » stopped without memory after minutes.
      expect(time, id).toBeLessThan(10_000)
      expect(made.missing).toContainEqual(expect.stringMatching(/^Croquis très petit : vérifiez ce qui est à plus de 1\u202f38\d m du reste du bâtiment : le poteau « P9 »\.$/))
    }
  }, 120_000)

  test('a pavilion 60 m away is a part of the project, and nothing is said of it', () => {
    expect(croquisOf(after(villa, [pillarAt(60)]), 'site').missing.join()).not.toContain('Croquis très petit')
  }, 30_000)

  test('a villa stretched to 280 m takes seconds, not half a minute', () => {
    const times20 = ([x, y]: readonly [number, number]): [number, number] => [x * 20, y * 20]
    const path = (one: { points: readonly (readonly [number, number])[] }) => ({ ...one, points: one.points.map(times20) })
    const elements = Object.fromEntries(Object.values(villa.elements).map((element) => [element.id, {
      ...element, ...('path' in element && { path: path(element.path) }), ...('outline' in element && { outline: path(element.outline) }),
      ...('holes' in element && element.holes && { holes: element.holes.map(path) }), ...('at' in element && { at: times20(element.at) }),
    } as Element]))
    for (const id of ['volume', 'plans'] as const) expect(timeOf(() => croquisOf({ ...villa, elements }, id)).time, id).toBeLessThan(15_000)
  }, 120_000)
})
