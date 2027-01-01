import { describe, expect, it } from 'vitest'
import { apply, resolve, type Dig, type LandMark, type Point } from '../src/project'
import { above, box, flat, given, held, house, plot, point, sloped, unknown } from './ground-building'
import { heightOfMark, landOn } from './land-hand'
import { ground as landWith } from './land-house'

/** The house of 10 m by 8 m, its corner at (0, 0), with a cellar at −3,00. Its walls are 0,30 m thick, inside these sizes. */
const withLand = (land = plot([])) => {
  const result = apply(house, [{ do: 'settings', field: ['ground'], to: land }], 'architect')
  if (!result.ok) throw new Error(result.reason)
  return landOn(result.project)
}
type Well = Extract<Dig, { kind: 'well' }>
type Ramp = Extract<Dig, { kind: 'ramp' }>

describe('the limit of the plot', () => {
  it('is drawn corner by corner, closed on the first one, in one step to undo', () => {
    const hand = landOn(house)
    hand.board.setTool('plot')
    const corners: Point[] = [[-10, -8], [20, -8], [20, 18], [4, 18], [4, 12], [-10, 12]]
    hand.tap(...corners)
    expect(hand.board.state().isDrawing).toBe(true)
    expect(hand.plot()).toBeUndefined()
    hand.tap([-10, -8])
    expect(hand.plot()).toEqual(corners)
    expect(hand.steps()).toHaveLength(1)
    hand.undo()
    expect(hand.plot()).toBeUndefined()
  })

  it('is a rectangle in one stroke, with both sizes shown before the hand lets go', () => {
    const hand = landOn(house)
    hand.board.setTool('plot')
    hand.press([-10, -8])
    hand.move([5, 0])
    hand.move([20, 14])
    // From −10 to 20 = 30 m, from −8 to 14 = 22 m.
    expect(hand.board.state().entries.map(({ label, value }) => [label, value])).toEqual([['Largeur', 30], ['Profondeur', 22]])
    hand.release([20, 14])
    expect(hand.plot()).toHaveLength(4)
    expect(hand.plot()).toEqual(expect.arrayContaining([[-10, -8], [20, -8], [20, 14], [-10, 14]]))
  })

  it('refuses a line that crosses itself, and keeps what was drawn', () => {
    const hand = landOn(house)
    hand.board.setTool('plot')
    hand.tap([-10, -8], [20, 16], [20, -8], [-10, 16])
    hand.board.finish()
    expect(hand.plot()).toBeUndefined()
    expect(hand.hint()).toEqual({ text: 'Ce contour se croise lui-même.', isRefusal: true })
    hand.board.back()
    expect(hand.board.state().isDrawing).toBe(true)
  })

  it('comes before everything else of the land', () => {
    const hand = landOn(house)
    for (const tool of ['point', 'line', 'flat', 'well', 'ramp'] as const) {
      hand.board.setTool(tool)
      if (tool === 'well') hand.board.choose({ hold: 'wall' })
      hand.tap([14, 3])
      expect(hand.hint(), tool).toEqual({ text: "Tracez d'abord la limite du terrain.", isRefusal: true })
    }
    expect(hand.steps()).toEqual([])
  })
})

describe('the given heights', () => {
  it('a point is made by one touch, and its height is asked, never assumed', () => {
    const hand = withLand()
    hand.board.setTool('point')
    hand.tap([-6, 4])
    const [mark] = hand.marks()
    expect(mark).toMatchObject({ kind: 'point', at: [-6, 4], height: { above: 'zero', value: unknown } })
    expect(hand.board.state().entries).toEqual([{ field: 'height', label: 'Hauteur', unit: 'm', value: null }])
    hand.board.type('height', -0.45)
    expect(heightOfMark(hand.marks()[0])).toBe(-0.45)
    expect(hand.steps()).toHaveLength(2)
  })

  it('goes on from one point to the next, in the measure that was chosen', () => {
    const hand = withLand()
    hand.board.setTool('point')
    hand.board.choose({ above: 'sea' })
    hand.tap([-6, 4])
    hand.board.type('height', 62.35)
    hand.tap([-6, 12])
    expect(hand.marks().map(({ height }) => [height.above, 'value' in height.value ? height.value.value : null])).toEqual([['sea', 62.35], ['sea', null]])
  })

  it('a touch on a point that is there chooses it, and makes no other one', () => {
    const hand = withLand(plot([point('p', [-6, 4], above(0.2))]))
    hand.board.setTool('point')
    hand.tap([-6.01, 4])
    expect(hand.marks()).toHaveLength(1)
    expect(hand.board.state().selected).toBe('p')
  })

  it('a height can be taken back: « Je ne sais pas » makes it unknown again', () => {
    const hand = withLand(plot([point('p', [-6, 4], above(0.2))]))
    hand.board.select('p')
    hand.board.type('height', null)
    expect(hand.part<LandMark>('p').height).toEqual({ above: 'zero', value: unknown })
  })

  it('a line of the land is drawn point by point, and ends on its last one', () => {
    const hand = withLand()
    hand.board.setTool('line')
    hand.tap([-15, 12], [0, 12], [0, 16], [0, 16])
    expect(hand.marks()).toMatchObject([{ kind: 'line', path: { points: [[-15, 12], [0, 12], [0, 16]] }, height: { value: unknown } }])
  })

  it('a flat area is drawn by its two corners', () => {
    const hand = withLand()
    hand.board.setTool('flat')
    hand.drag([12, 0], [17, 4])
    expect(hand.marks()).toMatchObject([{ kind: 'flat' }])
    expect((hand.marks()[0] as Extract<LandMark, { kind: 'flat' }>).outline.points).toEqual(expect.arrayContaining([[12, 0], [17, 0], [17, 4], [12, 4]]))
  })
})

describe('what is dug', () => {
  it('asks what holds the earth before the first yard', () => {
    const hand = withLand()
    hand.board.setTool('well')
    hand.drag([2, 8], [7, 11])
    expect(hand.digs()).toEqual([])
    expect(hand.hint()).toEqual({ text: "Choisissez d'abord ce qui tient la terre : un mur, un talus ou rien.", isRefusal: true })
  })

  it('a yard against the building is open on that side, and held on the three others', () => {
    const hand = withLand()
    hand.board.setTool('well')
    hand.board.choose({ hold: 'wall' })
    hand.drag([2, 8], [7, 11])
    const [yard] = hand.digs() as [Well]
    const { points } = yard.outline
    // The side on y = 8 lies along the north wall of the house.
    const holds = points.map((at, i) => [at[1] === 8 && points[(i + 1) % 4]![1] === 8 ? 'along the house' : 'free', yard.sides[i]!.hold])
    expect(holds.filter(([place]) => place === 'along the house')).toEqual([['along the house', 'nothing']])
    expect(holds.filter(([place]) => place === 'free').map(([, hold]) => hold)).toEqual(['wall', 'wall', 'wall'])
    // Nothing else is known: neither the thickness of the walls, nor the bottom.
    expect(yard.sides.flatMap((side) => (side.hold === 'wall' ? [side.thickness] : []))).toEqual([unknown, unknown, unknown])
    expect(yard.bottom).toEqual({ level: 'zero', offset: unknown })
  })

  it('keeps the height of the bottom from level 0,00, whatever the level it follows', () => {
    const hand = withLand(landWith(-0.3))
    hand.board.select('yard')
    // It follows the level at −3,00. −2,85 is 0,15 m above it.
    expect(hand.board.state().entries).toEqual([{ field: 'bottom', label: 'Fond', unit: 'm', value: -3 }])
    hand.board.type('bottom', -2.85)
    const { bottom } = hand.part<Well>('yard')
    expect(bottom.level).toBe('below')
    expect(resolve(hand.session.project, bottom.offset!)).toBeCloseTo(0.15)
  })

  it('offers again the thickness and the width that were given last', () => {
    const before: Ramp = { id: 'r', kind: 'ramp', path: { points: [[12, -4], [18, -4]] }, width: given(2.8), from: { level: 'zero' }, to: { level: 'zero' }, left: held(0.25), right: sloped(40) }
    const hand = withLand(plot([], [before]))
    hand.board.setTool('ramp')
    hand.board.choose({ hold: 'wall' })
    hand.drag([12, 14], [18, 14])
    const ramp = hand.digs()[1] as Ramp
    expect([ramp.width, ramp.left, ramp.right]).toEqual([given(2.8), held(0.25), held(0.25)])
    expect([ramp.from, ramp.to]).toEqual([{ level: 'zero', offset: unknown }, { level: 'zero', offset: unknown }])
  })

  it('a ramp is given by its width and two heights, one step for each', () => {
    const hand = withLand()
    hand.board.setTool('ramp')
    hand.board.choose({ hold: 'nothing' })
    hand.drag([18, 4], [11, 4])
    expect(hand.board.state().entries.map(({ label, value }) => [label, value])).toEqual([['Largeur', null], ['Départ', null], ['Arrivée', null]])
    for (const [field, value] of [['width', 3], ['from', -0.2], ['to', -2.9]] as const) hand.board.type(field, value)
    expect(hand.board.state().entries.map(({ value }) => value)).toEqual([3, -0.2, -2.9])
    expect(hand.steps()).toHaveLength(4)
  })
})

describe('the hand on what is drawn', () => {
  const terrace = () => withLand(plot([flat('terrace', box(12, 0, 16, 3), -0.1), point('p', [-6, 4], above(0.2))]))
  const outlineOf = (hand: ReturnType<typeof withLand>, id: string) => hand.part<Extract<LandMark, { kind: 'flat' }>>(id).outline.points

  it('moves a whole part, and nothing else', () => {
    const hand = terrace()
    hand.tap([14, 1])
    expect(hand.board.state().selected).toBe('terrace')
    hand.drag([14, 1], [15, 3])
    // 1 m to the right and 2 m up.
    expect(outlineOf(hand, 'terrace')).toEqual([[13, 2], [17, 2], [17, 5], [13, 5]])
    expect(hand.part<Extract<LandMark, { kind: 'point' }>>('p').at).toEqual([-6, 4])
    expect(hand.steps()).toHaveLength(1)
  })

  it('moves one corner', () => {
    const hand = terrace()
    hand.tap([14, 1])
    hand.drag([16, 3], [17.2, 4.1])
    expect(outlineOf(hand, 'terrace')).toEqual([[12, 0], [16, 0], [17.2, 4.1], [12, 3]])
  })

  it('moves one side along its own direction', () => {
    const hand = terrace()
    hand.tap([14, 1])
    // The middle of the right side. What the hand does along the side counts for nothing.
    hand.drag([16, 1.5], [17.5, 1.9])
    expect(outlineOf(hand, 'terrace')).toEqual([[12, 0], [17.5, 0], [17.5, 3], [12, 3]])
  })

  it('shows what a gesture does before the hand lets go, and forgets it when the gesture is abandoned', () => {
    const hand = terrace()
    hand.tap([14, 1])
    hand.press([14, 1])
    hand.move([15, 3])
    expect(hand.board.state().overlay.some(({ kind }) => kind === 'ghost')).toBe(true)
    hand.board.abandon()
    expect(outlineOf(hand, 'terrace')).toEqual([[12, 0], [16, 0], [16, 3], [12, 3]])
    expect(hand.steps()).toEqual([])
  })

  it('a corner that would make the outline cross itself stays where it was, and it is said', () => {
    const hand = terrace()
    hand.tap([14, 1])
    hand.drag([16, 3], [14, -3])
    expect(outlineOf(hand, 'terrace')).toHaveLength(4)
    expect(outlineOf(hand, 'terrace')[2]).toEqual([16, 3])
    expect(hand.hint()).toEqual({ text: 'Ce contour se croise lui-même.', isRefusal: true })
  })

  it('the keys move a part by small steps, and remove it', () => {
    const hand = terrace()
    hand.board.select('p')
    hand.board.nudge([0.01, 0])
    expect(hand.part<Extract<LandMark, { kind: 'point' }>>('p').at).toEqual([-5.99, 4] satisfies Point)
    hand.board.remove()
    expect(hand.marks().map(({ id }) => id)).toEqual(['terrace'])
    expect(hand.board.state().selected).toBeNull()
  })

  it('the limit of the plot stays while something is measured inside it', () => {
    const hand = terrace()
    hand.board.select(':plot')
    expect(hand.board.remove()).toBe("Supprimez d'abord les hauteurs et ce qui est creusé : sans limite, il n'y a plus de terrain.")
    expect(hand.plot()).toHaveLength(4)
  })

  it('nothing of the building changes', () => {
    const hand = terrace()
    hand.tap([14, 1])
    hand.drag([14, 1], [5, 4])
    expect(hand.session.project.elements).toEqual(house.elements)
    expect(hand.session.project.levels).toEqual(house.levels)
  })
})
