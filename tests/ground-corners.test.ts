import { describe, expect, it } from 'vitest'
import { createDigger, groundAt, groundSection, type Dig, type Side } from '../src/ground'
import type { Path, Point } from '../src/project'
import { above, areaOf, at, box, build, flat, held, isClosed, levels, line, open, plot, point, sloped, terrainOf, volumeOf } from './ground-building'

const digger = await createDigger()
const empty = build(levels)
const level = flat('terrain', box(-45, -45, 45, 45), 0)
const degrees = (angle: number) => Math.tan((angle * Math.PI) / 180)

/** A yard 2 m deep in level ground at 0,00, unless other heights are given. */
function yard(outline: Path, sides: Side[], marks = [level]) {
  const dig: Dig = { id: 'y', name: 'Cour', kind: 'well', outline, bottom: at('zero', -2), sides }
  const terrain = terrainOf({ ...plot(marks, [dig]), outline: box(-45, -45, 45, 45) }, empty)
  return { terrain, heightAt: (x: number, y: number) => groundAt(terrain, [x, y]) }
}

function wallsOf(terrain: ReturnType<typeof yard>['terrain']) {
  const volumes = digger(terrain).walls.map(({ volume }) => volume)
  expect(volumes.every(isClosed)).toBe(true)
  return volumes.reduce((sum, volume) => sum + volumeOf(volume), 0)
}

describe('a slope that follows an upright side', () => {
  // Side 1 runs along y = 0 from x = 0 to 10. Side 2, 6 m further, goes up by the angle of the bend.
  const bent = (angle: number, first: Side) =>
    yard({ points: [[0, 0], [10, 0], [16, 6 * degrees(angle)], [16, 5], [0, 5]] }, [first, sloped(45), open, open, open])

  it.each([0, 1, -1, 10, -10, 25])('leaves the ground in front of the upright side, at a bend of %i°', (angle) => {
    const { heightAt } = bent(angle, open)
    for (const [x, y] of [[9, -0.3], [5, -0.1], [2, -0.3], [-10, -0.1], [-40, -0.1]]) expect(heightAt(x!, y!)).toBeCloseTo(0, 6)
    // 0,50 m in front of the middle of side 2, at 45°: −2,00 + 0,50 = −1,50.
    const turned = (angle * Math.PI) / 180
    expect(heightAt(13 + 0.5 * Math.sin(turned), 3 * degrees(angle) - 0.5 * Math.cos(turned))).toBeCloseTo(-1.5, 6)
  })

  it('leaves the ground behind a retaining wall', () => {
    const { terrain, heightAt } = bent(10, held(0.2))
    expect(heightAt(9, -0.5)).toBeCloseTo(0, 6)
    // 10 m long, 0,20 m thick, 2 m high.
    expect(wallsOf(terrain)).toBeCloseTo(4, 2)
  })

  it.each([1, -1])('does not go on past the end of a side with another slope, at a bend of %i°', (angle) => {
    const { heightAt } = yard({ points: [[0, 0], [10, 0], [16, 6 * degrees(angle)], [16, 5], [0, 5]] }, [sloped(60), sloped(30), open, open, open])
    expect(heightAt(-30, -1)).toBeCloseTo(0, 6)
    // −2,00 + 0,50 × tan 60° = −1,134 in front of side 1.
    expect(heightAt(5, -0.5)).toBeCloseTo(-2 + 0.5 * degrees(60), 6)
  })
})

describe('a retaining wall that ends at a slight bend', () => {
  it.each([1, -1, 2, -2, 5, -5])('is as long as its side, at a bend of %i°', (angle) => {
    const { terrain, heightAt } = yard({ points: [[0, 0], [4, 0], [8, 4 * degrees(angle)], [8, 3], [0, 3]] }, [held(0.2), open, open, open, open])
    // 4 × 0,20 × 2 = 1,60 m³, and the earth begins beside it.
    expect(wallsOf(terrain)).toBeCloseTo(1.6, 2)
    expect(heightAt(4.1, -0.1)).toBeCloseTo(0, 6)
  })

  it('goes on around a half circle', () => {
    const { terrain } = yard({ points: [[0, -2], [3, -2], [3, 0], [0, 0]], bulges: { 1: -1 } }, [held(0.2), held(0.2), open, held(0.2)])
    // Along the two straight sides 3 × 0,20 and 2 × 0,20, their corner 0,20 × 0,20, and half a ring π × (1,20² − 1,00²) / 2 = 0,691:
    // 1,731 m², 2 m high.
    expect(wallsOf(terrain)).toBeCloseTo(3.46, 1)
  })
})

describe('a round end with a slope between two straight walls', () => {
  // The half circle has its centre at (6 ; 2) and a radius of 2 m.
  const { terrain, heightAt } = yard({ points: [[0, 0], [6, 0], [6, 4], [0, 4]], bulges: { 1: -1 } }, [held(0.2), sloped(45), held(0.2), open])

  it('slopes from the end of the wall on', () => {
    for (const [x, y] of [[6.5, 0], [6.5, -0.4], [6.25, -0.4], [7, -0.2], [9, 2.5]]) {
      // At 45°: as much higher than −2,00 as it is further than 2 m from the centre.
      const further = Math.hypot(x! - 6, y! - 2) - 2
      expect(Math.abs(heightAt(x!, y!)! - (-2 + further))).toBeLessThan(0.01)
    }
  })

  it('has no wall in the slope', () => {
    const { walls } = groundSection(terrain, line([-20, -0.1], [20, -0.1]))
    expect(walls.flatMap(({ outer }) => outer.map(([x]) => x)).reduce((most, x) => Math.max(most, x), -20)).toBeCloseTo(6, 3)
    // Two walls of 6 m.
    expect(wallsOf(terrain)).toBeCloseTo(2 * 6 * 0.2 * 2, 2)
  })
})

describe('slopes around a narrow notch', () => {
  it('rise from each of its sides', () => {
    const corners: Point[] = [[2, 2], [1, 1], [5, 1], [1, 5], [1, 2]]
    const { heightAt } = yard({ points: corners }, Array<Side>(5).fill(sloped(45)))
    // The side from (2 ; 2) to (1 ; 1) is on the line y = x, which is (0,62 + 1,13) / √2 = 1,237 m away: −2,00 + 1,237 = −0,763.
    expect(heightAt(-0.62, 1.13)).toBeCloseTo(-0.763, 3)
  })
})

describe('a yard with a slope in land that rises', () => {
  // 0,00 at x = −20 and +4,00 at x = 20: 10 %.
  const rising = [point('a', [-20, -20], above(0)), point('b', [-20, 20], above(0)), point('c', [20, -20], above(4)), point('d', [20, 20], above(4))]
  const { terrain } = yard(box(-16, 0, -14, 3), [held(0.2), sloped(45), held(0.2), open], rising)

  it.each([-8.5, -8, -7.5, -7.1])('has no wall left above the ground at x = %d', (x) => {
    // The slope starts at −2,00 at x = −14 and would be at +4,00 at x = −8, where the land is at +1,20.
    const { walls, earth } = groundSection(terrain, line([x, -20], [x, 20]))
    expect(walls).toEqual([])
    // The plot is 90 m long there, down to 1 m under the yard.
    expect(areaOf(earth)).toBeCloseTo(90 * ((x + 20) / 10 + 2 + 1), 3)
  })

  it('has its two walls where the slope is under the land', () => {
    // At x = −13: the slope is at −1,00 and the land at +0,70. Two walls of 0,20 × 1,70.
    expect(areaOf(groundSection(terrain, line([-13, -20], [-13, 20])).walls)).toBeCloseTo(2 * 0.2 * 1.7, 3)
  })
})
