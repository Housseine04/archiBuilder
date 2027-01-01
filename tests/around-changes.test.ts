import { describe, expect, test } from 'vitest'
import { beneath } from '../src/around/building'
import { changed, hasLostFaces, isOwn, shapeFrom } from '../src/around/changes'
import { carriedNote, carriedTo, correct, forgetHeight, hide, ownId, placeAt, remove, restore, showAgain } from '../src/around/commands'
import { toGlobe } from '../src/around/frame'
import { addCorner, dragCorner, dragSide, drawBuilding, lengthOf, moveNeighbour, moveTree, onSide, outlineOf, plantTree, removeCorner, sideLength, type Done, type Site } from '../src/around/gestures'
import { openHeights, standingOf, treeStanding } from '../src/around/heights'
import { makeModel } from '../src/around/model'
import type { AroundModel } from '../src/around/types'
import { apply, createSession } from '../src/core'
import type { Command, Point, SiteOutline, Surroundings } from '../src/core'
import { inspectSettings } from '../src/core/shape'
import { sampleVilla } from '../src/samples/villa'
import { isProject } from '../server/project/whole'
import { around, box, given, heightAt, neighbour, town, unknown } from './around-town'

/** An invented street. The ground is at 0 under the middle of each building, which lies on the line y = 0. */
const ROOF = { points: new Float64Array([40, -4, 30, 50, -4, 30, 50, 4, 30, 40, 4, 30, 40, 0, 39, 50, 0, 39]), faces: [[0, 1, 5, 4], [1, 2, 5], [2, 3, 4, 5], [3, 0, 4]] }
const extract = town({
  neighbours: [
    neighbour('o-shop', box(20, -4, 10, 8), { height: 9 }),
    // With the real faces of its roof: a ridge 9 m above the ground, along the street.
    neighbour('u-hall', box(40, -4, 10, 8), { height: 9, volume: ROOF }),
    { ...neighbour('o-court', box(-40, -10, 20, 20), { storeys: 2 }), footprint: [{ outer: box(-40, -10, 20, 20), holes: [box(-35, -5, 10, 10).reverse()] }] },
  ],
  trees: [{ id: 't-oak', at: [0, 30], height: 9 }, { id: 't-lime', at: [5, 30], height: null }],
})
const OUTER = { part: 0, ring: 0 }

/** A desk with the villa in the town: every gesture goes through `apply()`, as one step. */
function desk(own: Partial<Surroundings> = {}) {
  const session = createSession(sampleVilla())
  const run = (commands: Command[]) => {
    const result = session.run(commands, { author: 'architect', label: 'Alentours' })
    return result.ok ? null : result.reason
  }
  run([{ do: 'settings', field: ['around'], to: around(own) }])
  const now = () => session.project.settings.around!
  const site = (): Site => ({ extract, around: now() })
  return {
    session, run, now, site,
    /** Does what a gesture gave, and gives what it shows. */
    done<T>(gesture: Done<T>): T {
      if ('refused' in gesture) throw new Error(gesture.refused)
      const reason = run(gesture.commands)
      if (reason) throw new Error(reason)
      return gesture.now
    },
    model: (): AroundModel => makeModel(extract, { around: now(), north: 90, footprint: [], hasBasement: false })!,
  }
}

const refusal = (gesture: Done<unknown>) => ('refused' in gesture ? gesture.refused : 'accepted')
const outer = (outline: SiteOutline | undefined) => outline?.[0]?.outer

describe('the outline of a neighbour', () => {
  test('a corner follows the hand, to the centimetre, and the map is not changed', () => {
    const { site, done, now } = desk()
    expect(outer(done(dragCorner(site(), 'o-shop', { ...OUTER, corner: 2 }, [32.004, 6.118])))).toEqual([[20, -4], [30, -4], [32, 6.12], [20, 4]])
    expect(now().corrections).toEqual({ 'o-shop': { outline: [{ outer: [[20, -4], [30, -4], [32, 6.12], [20, 4]], holes: [] }] } })
    expect(extract.neighbours[0]!.footprint[0]!.outer[2]).toEqual([30, 4])
    expect(outer(outlineOf(site(), 'o-shop'))![2]).toEqual([32, 6.12])
    expect(shapeFrom(now(), 'o-shop')).toBe('architect')
    expect(shapeFrom(now(), 'u-hall')).toBe('map')
  })

  test('a side moves parallel to itself, and its neighbours only change length', () => {
    const { site, done } = desk()
    // The east wall goes 4 m further: the shop is 14 × 8 m.
    expect(outer(done(dragSide(site(), 'o-shop', { ...OUTER, corner: 1 }, [34, 1.3])))).toEqual([[20, -4], [34, -4], [34, 4], [20, 4]])
    // Between two walls that lean, it slides along them: a trapezium of 10 m at the bottom becomes 14 m wide, 4 m lower.
    const leaning = desk({ own: { 'a-1': { outline: [{ outer: [[0, 0], [10, 0], [8, 4], [2, 4]], holes: [] }] } } })
    expect(outer(leaning.done(dragSide(leaning.site(), 'a-1', { ...OUTER, corner: 0 }, [5, -4])))).toEqual([[-2, -4], [12, -4], [8, 4], [2, 4]])
  })

  test('a typed length moves the next wall, so that right angles stay', () => {
    const { site, done } = desk()
    const south = { ...OUTER, corner: 0 }
    expect(lengthOf(outlineOf(site(), 'o-shop')!, south)).toBe(10)
    expect(outer(done(sideLength(site(), 'o-shop', south, 12.5)))).toEqual([[20, -4], [32.5, -4], [32.5, 4], [20, 4]])
    expect(outer(done(sideLength(site(), 'o-shop', south, 10, 'end')))).toEqual([[22.5, -4], [32.5, -4], [32.5, 4], [22.5, 4]])
    expect(refusal(sideLength(site(), 'o-shop', south, 0))).toBe('Longueur : il faut une valeur supérieure à zéro.')
  })

  test('a corner is added on a side and removed, down to three', () => {
    const { site, done } = desk()
    const south = { ...OUTER, corner: 0 }
    expect(onSide(outlineOf(site(), 'o-shop')!, south, [26, 3])).toEqual([26, -4])
    expect(outer(done(addCorner(site(), 'o-shop', south, [25, -6])))).toEqual([[20, -4], [25, -6], [30, -4], [30, 4], [20, 4]])
    expect(outer(done(removeCorner(site(), 'o-shop', { ...OUTER, corner: 1 })))).toHaveLength(4)
    // A corner left on the next one is one corner.
    expect(outer(done(dragCorner(site(), 'o-shop', { ...OUTER, corner: 0 }, [30, -4])))).toEqual([[30, -4], [30, 4], [20, 4]])
    expect(refusal(removeCorner(site(), 'o-shop', { ...OUTER, corner: 1 }))).toBe('Contour : il faut au moins 3 angles.')
    expect(refusal(removeCorner(site(), 'o-shop', { ...OUTER, corner: 7 }))).toBe("Ce coin ou ce côté n'existe plus.")
  })

  test('what cannot be an outline is refused with the reason, and nothing changes', () => {
    const { site, now } = desk()
    expect(refusal(dragCorner(site(), 'o-shop', { ...OUTER, corner: 0 }, [35, 0]))).toBe('Contour : il se croise lui-même.')
    expect(refusal(dragCorner(site(), 'o-shop', { ...OUTER, corner: 0 }, [25, 4]))).toBe('Contour : il revient sur lui-même.')
    expect(refusal(dragCorner(site(), 'o-shop', { ...OUTER, corner: 1 }, [301, -4]))).toBe('Hors de la zone relevée : les cartes ne vont pas plus loin.')
    expect(refusal(dragCorner(site(), 'nobody', { ...OUTER, corner: 1 }, [0, 0]))).toBe("Ce voisin n'a pas de contour à redessiner.")
    expect(now().corrections).toEqual({})
  })

  test('corners are counted in the outline that the gestures give, whichever way the map turns', () => {
    const turned = { extract: { ...extract, neighbours: [neighbour('o-shop', box(20, -4, 10, 8).reverse())] }, around: around() }
    expect(outer(outlineOf(turned, 'o-shop'))).toEqual(box(20, -4, 10, 8))
    const made = dragCorner(turned, 'o-shop', { ...OUTER, corner: 2 }, [32, 6])
    expect('now' in made && outer(made.now)).toEqual([[20, -4], [30, -4], [32, 6], [20, 4]])
  })

  test('a courtyard is redrawn as the walls around it, and cannot leave the building', () => {
    const { site, done } = desk()
    const yard = { part: 0, ring: 1 }
    const before = outlineOf(site(), 'o-court')![0]!.holes[0]!
    const at = before.findIndex(([x, y]) => x === -25 && y === 5)
    const after = done(dragCorner(site(), 'o-court', { ...yard, corner: at }, [-23, 7]))
    expect(after[0]!.holes[0]![at]).toEqual([-23, 7])
    expect(after[0]!.outer).toEqual(box(-40, -10, 20, 20))
    expect(refusal(dragCorner(site(), 'o-court', { ...yard, corner: at }, [-10, 20]))).toBe('Contour : il se croise lui-même.')
  })
})

describe('a neighbour moved whole', () => {
  test('one of the maps only remembers how far it went, and going back leaves no correction', () => {
    const { site, done, now } = desk()
    expect(outer(done(moveNeighbour(site(), 'o-shop', [2.004, -1])))).toEqual([[22, -5], [32, -5], [32, 3], [22, 3]])
    expect(now().corrections).toEqual({ 'o-shop': { moved: [2, -1] } })
    done(moveNeighbour(site(), 'o-shop', [1, 0]))
    expect(now().corrections).toEqual({ 'o-shop': { moved: [3, -1] } })
    done(moveNeighbour(site(), 'o-shop', [-3, 1]))
    expect(now().corrections).toEqual({})
    expect(refusal(moveNeighbour(site(), 'o-shop', [400, 0]))).toBe('Hors de la zone relevée : les cartes ne vont pas plus loin.')
  })

  test('a redrawn one moves with its outline', () => {
    const { site, done, now } = desk()
    done(dragSide(site(), 'o-shop', { ...OUTER, corner: 1 }, [34, 0]))
    done(moveNeighbour(site(), 'o-shop', [0, 10]))
    expect(now().corrections['o-shop']).toEqual({ outline: [{ outer: [[20, 6], [34, 6], [34, 14], [20, 14]], holes: [] }] })
    // Redrawn after a move, it starts from where it was put.
    done(moveNeighbour(site(), 'u-hall', [0, 20]))
    done(dragCorner(site(), 'u-hall', { ...OUTER, corner: 0 }, [38, 16]))
    expect(now().corrections['u-hall']).toEqual({ outline: [{ outer: [[38, 16], [50, 16], [50, 24], [40, 24]], holes: [] }] })
  })
})

describe('what the architect adds', () => {
  test('a building is drawn, then changed like the others, and removed', () => {
    const { site, done, now, run } = desk()
    const id = ownId(now())
    expect(id).toMatch(/^a-\w{8}$/)
    // Drawn clockwise, and closed on its first corner: it is kept anticlockwise, each corner once.
    const drawn = done(drawBuilding(site(), id, [[60, -3], [60, 5.004], [72, 5], [72, -3], [60, -3]], 7.5))
    expect(drawn).toEqual([{ outer: [[72, -3], [72, 5], [60, 5], [60, -3]], holes: [] }])
    expect(now().own).toEqual({ [id]: { outline: drawn, height: 7.5 } })
    expect(isOwn(now(), id)).toBe(true)
    expect(shapeFrom(now(), id)).toBe('architect')
    done(dragCorner(site(), id, { ...OUTER, corner: 0 }, [74, -3]))
    done(moveNeighbour(site(), id, [0, 1]))
    expect(outer(now().own![id] && 'outline' in now().own![id]! ? (now().own![id] as { outline: SiteOutline }).outline : undefined)).toEqual([[74, -2], [72, 6], [60, 6], [60, -2]])
    expect(now().corrections).toEqual({})
    expect(run(remove(now(), id))).toBeNull()
    expect(now()).not.toHaveProperty('own')
    expect(remove(now(), 'o-shop')).toEqual([])
  })

  test('what is not an outline is not added', () => {
    const { site, now } = desk()
    expect(refusal(drawBuilding(site(), 'a-1', [[60, 0], [70, 0]], null))).toBe('Contour : il faut au moins 3 angles.')
    expect(refusal(drawBuilding(site(), 'a-1', [[60, 0], [70, 0], [80, 0]], null))).toBe("Contour : il n'entoure aucune surface.")
    expect(refusal(drawBuilding(site(), 'a-1', [[60, 0], [70, 0], [60, 8], [70, 8]], null))).toBe('Contour : il se croise lui-même.')
    expect(refusal(drawBuilding(site(), 'a-1', [[280, 0], [310, 0], [310, 8]], null))).toBe('Hors de la zone relevée : les cartes ne vont pas plus loin.')
    expect(now()).not.toHaveProperty('own')
  })

  test('trees are added, moved and removed, those of the maps are moved and hidden', () => {
    const { site, done, now, run } = desk()
    expect(done(plantTree(site(), 'a-elm', [10.006, 20], 12))).toEqual([10.01, 20])
    expect(done(plantTree(site(), 'a-fir', [12, 20], null))).toEqual([12, 20])
    expect(done(moveTree(site(), 'a-elm', [1, 1]))).toEqual([11.01, 21])
    expect(done(moveTree(site(), 't-oak', [-2, 0.5]))).toEqual([-2, 30.5])
    expect(now()).toMatchObject({ own: { 'a-elm': { at: [11.01, 21], height: 12 }, 'a-fir': { at: [12, 20] } }, corrections: { 't-oak': { moved: [-2, 0.5] } } })
    expect(refusal(plantTree(site(), 'a-far', [0, 300.5], null))).toBe('Hors de la zone relevée : les cartes ne vont pas plus loin.')
    expect(refusal(moveTree(site(), 't-oak', [0, 400]))).toBe('Hors de la zone relevée : les cartes ne vont pas plus loin.')
    expect(changed(extract, now()).trees).toEqual([{ id: 't-oak', at: [-2, 30.5], height: 9 }, { id: 't-lime', at: [5, 30], height: null }, { id: 'a-elm', at: [11.01, 21], height: null }, { id: 'a-fir', at: [12, 20], height: null }])
    run(remove(now(), 'a-fir'))
    expect(Object.keys(now().own!)).toEqual(['a-elm'])
  })
})

describe('heights', () => {
  test('a height that nobody gave stays unknown, then follows the rule of the project: never a value of the app', () => {
    const { site, done, now, run } = desk()
    done(drawBuilding(site(), 'a-1', box(60, -4, 10, 8), null))
    done(plantTree(site(), 'a-2', [10, 20], null))
    const [building, tree] = [changed(extract, now()).neighbours.at(-1)!, changed(extract, now()).trees.at(-1)!]
    expect(standingOf(building, now())).toMatchObject({ from: 'unknown', top: 0 })
    expect(treeStanding(tree, now()).from).toBe('unknown')
    // The architect is asked for them with those of the maps: the court has storeys, the drawn building has none, and two trees wait.
    expect(openHeights(extract, now()).map(({ field, count }) => [field, count])).toEqual([['storey', 1], ['building', 1], ['tree', 2]])
    const rules = { ...now(), heights: { storey: unknown, building: given(8), tree: given(6) } }
    expect(standingOf(building, rules)).toMatchObject({ from: 'rule', top: 8 })
    expect(treeStanding(tree, rules)).toMatchObject({ from: 'rule', top: 6 })
    run(correct(now(), 'a-1', 11))
    run(correct(now(), 'a-2', 4))
    expect(now().own).toMatchObject({ 'a-1': { height: 11 }, 'a-2': { height: 4 } })
    expect(standingOf(building, now())).toMatchObject({ from: 'architect', top: 11 })
    expect(treeStanding(tree, now())).toMatchObject({ from: 'architect', top: 4 })
    run(forgetHeight(now(), 'a-1'))
    expect(now().own!['a-1']).not.toHaveProperty('height')
  })

  test('the height, the outline and the hiding of a neighbour of the maps are changed apart, and « Comme sur la carte » takes all of it back', () => {
    const { site, done, now, run } = desk()
    const redrawn = done(dragSide(site(), 'o-shop', { ...OUTER, corner: 1 }, [34, 0]))
    run(correct(now(), 'o-shop', 12))
    expect(now().corrections['o-shop']).toEqual({ height: 12, outline: redrawn })
    run(hide(now(), ['o-shop', 'u-hall']))
    expect(now().corrections).toEqual({ 'o-shop': { hidden: true, height: 12, outline: redrawn }, 'u-hall': { hidden: true } })
    run(showAgain(now(), ['o-shop', 'u-hall']))
    expect(now().corrections).toEqual({ 'o-shop': { height: 12, outline: redrawn } })
    run(forgetHeight(now(), 'o-shop'))
    expect(now().corrections).toEqual({ 'o-shop': { outline: redrawn } })
    run(restore(['o-shop']))
    expect(now().corrections).toEqual({})
  })
})

describe('one step to undo', () => {
  test('each gesture is undone at once', () => {
    const { site, session, now } = desk()
    const start = now()
    const gestures: Array<() => Done<unknown>> = [
      () => dragCorner(site(), 'o-shop', { ...OUTER, corner: 2 }, [32, 6]), () => dragSide(site(), 'o-shop', { ...OUTER, corner: 1 }, [34, 0]),
      () => addCorner(site(), 'o-shop', { ...OUTER, corner: 0 }, [25, -6]), () => removeCorner(site(), 'o-shop', { ...OUTER, corner: 0 }),
      () => sideLength(site(), 'o-shop', { ...OUTER, corner: 0 }, 12), () => moveNeighbour(site(), 'u-hall', [3, 3]), () => moveTree(site(), 't-oak', [1, 1]),
      () => drawBuilding(site(), 'a-1', box(60, -4, 10, 8), 6), () => plantTree(site(), 'a-2', [10, 20], null),
    ]
    for (const gesture of gestures) {
      const made = gesture()
      if ('refused' in made) throw new Error(made.refused)
      expect(session.run(made.commands, { author: 'architect', label: 'Alentours' }).ok).toBe(true)
      expect(now()).not.toEqual(start)
      session.undo()
      expect(now()).toEqual(start)
    }
  })

  test('Claude changes nothing of the surroundings', () => {
    const { site, session } = desk()
    const made = drawBuilding(site(), 'a-1', box(60, -4, 10, 8), 6)
    expect('commands' in made && session.run(made.commands, { author: 'claude', label: 'Alentours' })).toMatchObject({ ok: false, reason: "Seul l'architecte peut changer ce réglage." })
  })
})

describe('the model in 3D and what the croquis gets', () => {
  test('a redrawn neighbour stands on its new outline, and casts its shadow from there', () => {
    const { site, done, model } = desk()
    expect(heightAt(model().volumes, 32, 0)).toBeNull()
    done(dragSide(site(), 'o-shop', { ...OUTER, corner: 1 }, [34, 0]))
    const after = model()
    expect(heightAt(after.volumes, 32, 0)).toBeCloseTo(9, 2)
    expect(after.counts).toMatchObject({ measured: 2, architect: 0 })
    // The croquis « Le site » draws what is beside the building from this list.
    expect(after.beside.map(({ footprint }) => Math.max(...footprint[0]!.outer.map(([x]) => x)))).toContain(34)
  })

  test('real faces give way to a simple volume of the same height, and come back when the outline is taken back', () => {
    const { site, done, model, session, now } = desk()
    // Halfway up the slope of the roof, then its ridge.
    expect(heightAt(model().volumes, 45, -2)).toBeLessThan(5)
    expect(heightAt(model().volumes, 45, 0)).toBeCloseTo(9, 2)
    expect(hasLostFaces(extract, now(), 'u-hall')).toBe(false)
    done(dragSide(site(), 'u-hall', { ...OUTER, corner: 1 }, [55, 0]))
    expect(hasLostFaces(extract, now(), 'u-hall')).toBe(true)
    for (const [x, y] of [[45, -2], [45, 0], [53, 3]] as Point[]) expect(heightAt(model().volumes, x, y)).toBeCloseTo(9, 2)
    expect(standingOf(changed(extract, now()).neighbours[1]!, now())).toMatchObject({ from: 'measured', top: 9 })
    session.undo()
    expect(heightAt(model().volumes, 45, -2)).toBeLessThan(5)
    expect(heightAt(model().volumes, 53, 3)).toBeNull()
  })

  test('moved whole, a neighbour keeps its real faces', () => {
    const { site, done, model, now } = desk()
    done(moveNeighbour(site(), 'u-hall', [20, 0]))
    expect(hasLostFaces(extract, now(), 'u-hall')).toBe(false)
    expect(heightAt(model().volumes, 65, 0)).toBeCloseTo(9, 2)
    expect(heightAt(model().volumes, 65, -2)).toBeLessThan(5)
    expect(heightAt(model().volumes, 45, 0)).toBeNull()
    expect(ROOF.points[0]).toBe(40)
  })

  test('a drawn building stands once it has a height, and only shows its outline before', () => {
    const { site, done, model, run, now } = desk()
    done(drawBuilding(site(), 'a-1', box(60, -4, 10, 8), null))
    expect(heightAt(model().volumes, 65, 0)).toBeNull()
    expect(model().counts).toMatchObject({ unknown: 2, architect: 0 })
    expect(model().beside.at(-1)).toEqual({ footprint: [{ outer: box(60, -4, 10, 8), holes: [] }], height: null })
    run(correct(now(), 'a-1', 7.5))
    expect(heightAt(model().volumes, 65, 0)).toBeCloseTo(7.5, 2)
    expect(model().counts).toMatchObject({ unknown: 1, architect: 1 })
    expect(model().beside.at(-1)!.height).toBeCloseTo(7.5, 2)
  })

  test('trees stand where the architect put them', () => {
    const { site, done, model } = desk()
    const crowns = () => Array.from({ length: model().crowns.balls.length / 4 }, (_, i) => [...model().crowns.balls.slice(i * 4, i * 4 + 2)].map((v) => Math.round(v * 100) / 100))
    expect(crowns()).toEqual([[0, 30]])
    done(moveTree(site(), 't-oak', [4, -10]))
    done(plantTree(site(), 'a-1', [-8, 12], 5))
    expect(crowns()).toEqual([[4, 20], [-8, 12]])
  })

  test('what stands at the place of the building is looked for where the architect put it, and never among what the architect drew', () => {
    const footprint = [{ outer: box(18, -6, 14, 12), holes: [] }]
    const { site, done, now } = desk()
    expect(beneath(extract, now(), 90, footprint).map(({ id }) => id)).toEqual(['o-shop'])
    done(moveNeighbour(site(), 'o-shop', [0, 30]))
    done(moveTree(site(), 't-lime', [20, -30]))
    done(drawBuilding(site(), 'a-1', box(20, -4, 10, 8), 6))
    expect(beneath(extract, now(), 90, footprint).map(({ id }) => id)).toEqual(['t-lime'])
  })
})

describe('the maps collected again', () => {
  const before = around({
    at: [3, 4],
    corrections: {
      'o-shop': { height: 12, outline: [{ outer: box(20, -4, 14, 8), holes: [] }] },
      'u-hall': { moved: [2, 0] },
      't-oak': { hidden: true },
      'o-gone': { outline: [{ outer: box(100, 0, 10, 10), holes: [] }], height: 5 },
      'o-away': { height: 7 },
      'o-hidden': { hidden: true, outline: [{ outer: box(120, 0, 10, 10), holes: [] }] },
    },
    own: { 'a-1': { outline: [{ outer: box(60, -4, 10, 8), holes: [] }], height: 6 }, 'a-2': { at: [10, 20] } },
  })
  // The same town, asked again 100 m further east: everything lies 100 m further west in the new maps.
  const again = { ...extract, id: 'again', centre: toGlobe(extract.centre)([100, 0]) }

  test('every change follows to the new maps, in their axes', () => {
    const kept = carriedTo(again, { around: before, centre: extract.centre })!
    expect(kept.by[0]).toBeCloseTo(-100, 2)
    expect(kept.corrections).toEqual({
      'o-shop': { height: 12, outline: [{ outer: box(-80, -4, 14, 8), holes: [] }] }, 'u-hall': { moved: [2, 0] }, 't-oak': { hidden: true },
    })
    // What the new maps do not have: an outline of the architect stands by itself, the rest has nothing left to change.
    expect(kept.own).toEqual({
      'a-1': { outline: [{ outer: box(-40, -4, 10, 8), holes: [] }], height: 6 }, 'a-2': { at: [-90, 20] },
      'a-o-gone': { outline: [{ outer: box(0, 0, 10, 10), holes: [] }], height: 5 },
    })
    expect(kept).toMatchObject({ adopted: ['a-o-gone'], lost: ['o-away', 'o-hidden'] })
    expect(carriedNote(kept)).toBe("2 de vos changements ne retrouvent pas leur voisin ou leur arbre sur les nouvelles cartes : ils sont retirés. Un voisin que vous aviez redessiné n'est plus sur les cartes : son contour reste, comme un bâtiment ajouté par vous.")
    expect(carriedNote({ adopted: [], lost: [], outside: [], split: [], own: {} })).toBeNull()
  })

  test('the project takes them with the new maps in one step, and a project accepts them', () => {
    const session = createSession(sampleVilla())
    const run = (commands: Command[]) => session.run(commands, { author: 'architect', label: 'Alentours' })
    expect(run([{ do: 'settings', field: ['around'], to: before }]).ok).toBe(true)
    expect(run(placeAt(again, null, [0, 0], 90, { around: before, centre: extract.centre })).ok).toBe(true)
    const now = session.project.settings.around!
    expect(now.extract).toBe('again')
    expect(now.at[0]).toBeCloseTo(-97, 2)
    expect(Object.keys(now.own!)).toEqual(['a-1', 'a-2', 'a-o-gone'])
    expect(Object.keys(now.corrections)).toEqual(['o-shop', 'u-hall', 't-oak'])
  })

  test('at another place nothing of them is kept', () => {
    const far = { ...extract, id: 'far', centre: { latitude: 50.9, longitude: 4.35 } }
    expect(carriedTo(far, { around: before, centre: extract.centre })).toBeNull()
    const [first] = placeAt(far, null, [0, 0], 90, { around: before, centre: extract.centre })
    expect(first).toMatchObject({ to: { corrections: {} } })
    expect((first as { to: Surroundings }).to).not.toHaveProperty('own')
  })
})

describe('what a project accepts, on the device and on the server', () => {
  const villa = sampleVilla()
  const square = (x: number): SiteOutline => [{ outer: box(x, 0, 4, 4), holes: [] }]
  const round = (corners: number): SiteOutline => [{ outer: Array.from({ length: corners }, (_, i): Point => [40 * Math.cos((i / corners) * 2 * Math.PI), 40 * Math.sin((i / corners) * 2 * Math.PI)]), holes: [] }]
  const yard = (hole: Point[]): SiteOutline => [{ outer: box(0, 0, 20, 20), holes: [hole] }]
  /** The reason why the project refuses these surroundings. The server, which only checks, has to say the same. */
  const judged = (part: object): string => {
    const to = { ...around(), ...part }
    const result = apply(villa, [{ do: 'settings', field: ['around'], to }], 'architect')
    expect(isProject({ ...villa, settings: { ...villa.settings, around: to } })).toBe(result.ok)
    return result.ok ? 'accepted' : result.reason
  }
  const own = (thing: unknown) => ({ own: { 'a-1': thing } })
  const change = (correction: unknown) => ({ corrections: { 'o-shop': correction } })

  test('projects of before, and everything that the gestures make', () => {
    expect(judged({ corrections: { a: { hidden: true }, b: { height: 7 } } })).toBe('accepted')
    expect(judged({
      corrections: { a: { hidden: true, height: 7, outline: yard(box(5, 5, 4, 4).reverse()) }, b: { moved: [-3.2, 0.5] }, 't-1': { moved: [1, 1], height: 12 } },
      own: { 'a-1': { outline: square(50), height: 9 }, 'a-2': { outline: round(300) }, 'a-3': { at: [299, -40] }, 'a-4': { at: [0, 0], height: 3 } },
    })).toBe('accepted')
  })

  test.each<[string, object, string]>([
    ['a name that a map could give', { own: { shed: { outline: square(0) } } }, '« around.own.shed » : identifiant non valable.'],
    ['a name that is none', { own: JSON.parse('{"__proto__":{"at":[0,0]}}') }, '« around.own.__proto__ » : identifiant non valable.'],
    ['501 trees', { own: Object.fromEntries(Array.from({ length: 501 }, (_, i) => [`a-${i}`, { at: [i / 10, 0] }])) }, '« around.own » : il en faut 500 au plus.'],
    ['an outline of 301 corners', own({ outline: round(301) }), 'Contour : il faut 300 angles au plus.'],
    ['eleven outlines of 300 corners', { own: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`a-${i}`, { outline: round(300) }])) }, "Contour : les contours donnés ont trop d'angles : il en faut 3\u202f000 au plus."],
    ['a corner that is no number', own({ outline: [{ outer: [[0, 0], [4, Number.NaN], [4, 4]], holes: [] }] }), 'Contour : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a corner without end', own({ outline: [{ outer: [[0, 0], [Infinity, 0], [4, 4]], holes: [] }] }), 'Contour : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a corner far beyond the maps', change({ outline: [{ outer: [[0, 0], [1000.01, 0], [4, 4]], holes: [] }] }), 'Contour : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a corner with a height', own({ outline: [{ outer: [[0, 0, 0], [4, 0, 0], [4, 4, 0]], holes: [] }] }), 'Contour : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a corner in words', own({ outline: [{ outer: [['0', '0'], [4, 0], [4, 4]], holes: [] }] }), 'Contour : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['two corners', own({ outline: [{ outer: [[0, 0], [4, 0]], holes: [] }] }), 'Contour : il faut au moins 3 angles.'],
    ['no part at all', own({ outline: [] }), 'Contour : il faut au moins 3 angles.'],
    ['the same corner twice', own({ outline: [{ outer: [[0, 0], [4, 0], [4, 0], [4, 4]], holes: [] }] }), 'Contour : deux angles qui se suivent sont confondus.'],
    ['an outline that crosses itself', own({ outline: [{ outer: [[0, 0], [4, 0], [0, 4], [4, 4]], holes: [] }] }), 'Contour : il se croise lui-même.'],
    ['an outline without area', own({ outline: [{ outer: [[0, 0], [4, 0], [8, 0]], holes: [] }] }), "Contour : il n'entoure aucune surface."],
    ['an outline that runs clockwise', own({ outline: [{ outer: box(0, 0, 4, 4).reverse(), holes: [] }] }), 'Contour : il tourne dans le mauvais sens.'],
    ['a wall without a building', own({ outline: [{ outer: [[0, 0], [4, 0], [4, 4], [2, 4], [6, 4], [0, 4]], holes: [] }] }), 'Contour : il revient sur lui-même.'],
    ['a courtyard across the wall', change({ outline: yard([[15, 5], [15, 9], [25, 9], [25, 5]]) }), 'Contour : il se croise lui-même.'],
    ['a courtyard outside the building', change({ outline: yard(box(30, 5, 4, 4).reverse()) }), 'Contour : une cour sort du bâtiment.'],
    ['a part without its courtyards', own({ outline: [{ outer: box(0, 0, 4, 4) }] }), 'Contour : il faut le contour de chaque partie, et ses cours.'],
    ['something else than parts', own({ outline: 'rond' }), 'Contour : il faut une liste.'],
    ['a building that is also a tree', own({ outline: square(0), at: [0, 0] }), 'Contour : champ inconnu.'],
    ['a tree in three dimensions', own({ at: [0, 0, 0] }), 'Emplacement : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a height of nothing', own({ at: [0, 0], height: 0 }), 'Hauteur : il faut une valeur supérieure à zéro.'],
    ['a correction that changes nothing', change({}), '« around.corrections.o-shop » : il faut dire ce qui change.'],
    ['a neighbour that is shown by a correction', change({ hidden: false }), '« around.corrections.o-shop.hidden » : il faut choisir parmi true.'],
    ['an outline that is also moved', change({ outline: square(0), moved: [1, 0] }), 'Ce voisin est à la fois redessiné et déplacé, ce que deux appareils font en le changeant au même moment : refaites votre geste.'],
    ['a move without end', change({ moved: [1e9, 0] }), '« around.corrections.o-shop.moved » : il faut un lieu à 1\u202f000 m au plus du milieu des cartes.'],
    ['a field that nobody knows', change({ height: 5, colour: 'red' }), 'Couleur : champ inconnu.'],
  ])('%s: refused in words', (_name, part, reason) => {
    expect(judged(part)).toBe(reason)
  })

  test('the largest surroundings that are accepted are checked in no time', () => {
    const most = { own: Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`a-${i}`, { outline: round(300) }])) }
    expect(judged(most)).toBe('accepted')
    // The server checks them at each change. Ten times over, so that a busy machine does not count.
    const settings = { ...villa.settings, around: { ...around(), ...most } }
    const times = Array.from({ length: 10 }, () => {
      const start = performance.now()
      inspectSettings(settings)
      return performance.now() - start
    })
    expect(Math.min(...times)).toBeLessThan(25)
  })
})
