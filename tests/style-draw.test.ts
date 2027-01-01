import { beforeAll, describe, expect, test, vi } from 'vitest'
import type { DrawingStyle, Project } from '../src/core'
import { elevationDrawing, planDrawing, sectionDrawing, type Drawing, type Ink, type Mark } from '../src/draw'
import { crossSection } from '../src/draw/cross-section'
import { cutShape } from '../src/draw/cut-marks'
import { outsideOf } from '../src/draw/plan-sizes'
import { sightOf } from '../src/draw/sight'
import { contains } from '../src/plan/polygon'
import { projectRooms } from '../src/plan'
import { sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Shape } from '../src/shapes/types'
import { collisions } from './draw-collisions'
import { drawn, extent, textsOf, type Dot } from './draw-reading'

vi.mock('../src/draw/cross-section', { spy: true })
vi.mock('../src/draw/cut-marks', { spy: true })
vi.mock('../src/draw/plan-sizes', { spy: true })
vi.mock('../src/draw/sight', { spy: true })

/** What a style changes in a drawing of the villa, and what it leaves as it is. */

/** The whole villa is drawn many times: longer than usual on a busy machine. */
const SLOW = { timeout: 60_000 }

const villa = sampleVilla()
let shapes: ReadonlyMap<string, Shape>
beforeAll(async () => {
  const shaper = await createShaper()
  shaper.update(villa)
  shapes = shaper.all()
}, 60_000)

const withStyle = (style: DrawingStyle | undefined, scale = 50): Project =>
  ({ ...villa, settings: { ...villa.settings, scales: { plan: scale, section: scale, elevation: scale }, style } })
const plan = (style?: DrawingStyle, storey = 'first', scale = 50) => drawn(planDrawing(withStyle(style, scale), storey))
const section = (style?: DrawingStyle, scale = 50) => drawn(sectionDrawing(withStyle(style, scale), 'B', shapes))
const south = (style?: DrawingStyle, scale = 50) => drawn(elevationDrawing(withStyle(style, scale), 'south', shapes))
const all = (style?: DrawingStyle, scale = 50): Drawing[] => [
  ...Object.keys(villa.storeys).map((id) => plan(style, id, scale)),
  ...Object.keys(villa.sections).map((id) => drawn(sectionDrawing(withStyle(style, scale), id, shapes))),
  ...Object.keys(villa.elevations).map((id) => drawn(elevationDrawing(withStyle(style, scale), id, shapes))),
]

const has = (drawing: Drawing, ...inks: Ink[]) => drawing.marks.some(({ ink }) => inks.includes(ink))
const sizeOf = ({ marks }: Drawing, text: string) => marks.flatMap((mark) => (mark.kind === 'text' && mark.text === text ? [mark.size] : []))[0]
const segments = (marks: readonly Mark[], ink: Ink): [Dot, Dot][] => marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === ink
  ? mark.points.slice(1).map((to, i): [Dot, Dot] => [mark.points[i]!, to]).concat(mark.closed ? [[mark.points.at(-1)!, mark.points[0]!]] : []) : []))

describe('the look of the app', SLOW, () => {
  test('a style that chooses the same changes nothing', () => {
    const same: DrawingStyle = { lines: 1, texts: 1, font: 'sans', cut: { look: 'layers' }, dimensions: { ends: 'tick', unit: 'm', show: 'all' }, hides: [] }
    expect(all(same)).toEqual(all())
  })
})

describe('letters', SLOW, () => {
  test.each([[2, 'serif'], [2, 'narrow'], [2, 'hand'], [2, 'sans'], [0.5, 'serif'], [0.5, 'hand']] as const)(
    'letters × %f in %s cover nothing', (texts, font) => {
      for (const scale of [50, 100]) for (const drawing of all({ texts, font }, scale)) expect(collisions(drawing, texts), `${drawing.title} 1:${scale}`).toEqual([])
    })

  test('arrows and dots leave the figures clear too', () => {
    for (const ends of ['arrow', 'dot'] as const) for (const drawing of all({ texts: 1.5, dimensions: { ends, unit: 'cm' } }, 100)) expect(collisions(drawing, 1.5), drawing.title).toEqual([])
  })

  test('a figure of 2.5 mm becomes 5 mm high with letters twice as large, and the building keeps its size', () => {
    const [usual, large] = [plan(), plan({ texts: 2 })]
    expect(sizeOf(usual, '14,90')).toBeCloseTo(2.5)
    expect(sizeOf(large, '14,90')).toBeCloseTo(5)
    const widthOf = (drawing: Drawing) => {
      const { left, right } = extent(segments(drawing.marks, 'cut').flat())
      return right - left
    }
    expect(widthOf(large)).toBeCloseTo(widthOf(usual))
  })
})

describe('what is cut', SLOW, () => {
  const fills = ({ marks }: Drawing) => new Set(marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'cut-fill' ? [mark.colour] : [])))

  test.each([['plan', plan], ['section', section]] as const)('one tone hides the layers of a %s', (_, draw) => {
    expect(has(draw(), 'insulation')).toBe(true)
    const solid = draw({ cut: { look: 'solid', colour: '#1f5a47' } })
    expect(has(solid, 'insulation')).toBe(false)
    expect([...fills(solid)]).toEqual(['#1f5a47'])
    expect([...fills(draw({ cut: { look: 'empty' } }))]).toEqual(['#ffffff'])
  })

  test('with its layers, only the structure takes the colour', () => {
    const colours = fills(plan({ cut: { look: 'layers', colour: '#1f5a47' } }))
    expect(colours).toContain('#1f5a47')
    expect([...colours].sort()).toEqual([...fills(plan())].map((one) => (one === '#5a5a5a' ? '#1f5a47' : one)).sort())
  })

  test('the air in a wall belongs to the wall when it has one tone', () => {
    // The outer walls of the villa have a gap behind their facing: each wall is one shape, without a line in it.
    const shapesIn = (drawing: Drawing) => drawing.marks.filter((mark) => mark.kind === 'area' && mark.ink === 'cut-fill').length
    expect(shapesIn(section({ cut: { look: 'solid' } }))).toBeLessThan(shapesIn(section()) / 2)
  })
})

describe('dimensions', SLOW, () => {
  test('in centimetres: 14,90 m is 1490, and 13,175 m is 1317,5', () => {
    const [metres, centimetres] = [plan(), plan({ dimensions: { unit: 'cm' } })].map(({ marks }) => textsOf(marks, 'dimension'))
    expect(metres).toEqual(expect.arrayContaining(['14,90', '13,175']))
    expect(centimetres).toEqual(expect.arrayContaining(['1490', '1317,5']))
    expect(centimetres!.join(' ')).not.toMatch(/14,90|13,175/)
    // Levels stay in metres, as on every drawing of an architect.
    expect(textsOf(section({ dimensions: { unit: 'cm' } }).marks)).toContain('+3,20')
  })

  test('only outside, or none at all', () => {
    const rooms = [...projectRooms(villa)].flatMap(([id, { boundary }]) => (villa.elements[id]!.storey === 'first' && boundary ? [boundary] : []))
    const inside = ({ marks, origin }: Drawing) => marks.filter((mark) => mark.kind === 'text' && mark.ink === 'dimension'
      && rooms.some((room) => contains(room, [((mark.at[0] - origin[0]) * 50) / 1000, ((mark.at[1] - origin[1]) * 50) / 1000]))).length
    expect(inside(plan())).toBeGreaterThan(3)
    const outside = plan({ dimensions: { show: 'outside' } })
    expect(inside(outside)).toBe(0)
    expect(textsOf(outside.marks, 'dimension')).toContain('14,90')
    for (const drawing of all({ dimensions: { show: 'none' } })) expect(textsOf(drawing.marks, 'dimension').filter((text) => /^[\d,]+$/.test(text)), drawing.title).toEqual([])
  })

  test('dots and arrows stand where the strokes were', () => {
    const ends = (drawing: Drawing) => drawing.marks.filter((mark) => mark.kind === 'area' && mark.ink === 'dimension').length
    expect(ends(south())).toBe(0)
    // On a façade: 0,00 / 3,20 / 6,30 / 9,40 / 9,75, and from the ground to the top: 5 + 2 dots.
    expect(ends(south({ dimensions: { ends: 'dot' } }))).toBe(7)
    // Two arrows for each of the 4 + 1 lengths. 0,35 m is 7 mm at 1:50, more than two arrows of 2.2 mm.
    expect(ends(south({ dimensions: { ends: 'arrow' } }))).toBe(10)
  })

  // The known defect of the first version: the dimensions of a room ran over a bed or a table.
  test.each([50, 100, 200])('no dimension line of a room crosses furniture at 1:%i', (scale) => {
    for (const storey of Object.keys(villa.storeys)) {
      const { marks, title } = plan(undefined, storey, scale)
      const [dimensions, furniture] = [segments(marks, 'dimension').filter(([a, b]) => Math.hypot(b[0] - a[0], b[1] - a[1]) > 14), segments(marks, 'furniture')]
      expect(dimensions.length).toBeGreaterThan(8)
      const crossed = dimensions.filter((one) => furniture.some((other) => cross(one, other)))
      expect(crossed, title).toEqual([])
    }
  })
})

describe('parts left out', SLOW, () => {
  test('each of them goes, and nothing else with it', () => {
    const rest = (drawing: Drawing, without: (mark: Mark) => boolean) => drawing.marks.filter((mark) => !without(mark)).length
    expect(has(plan(), 'furniture')).toBe(true)
    expect(has(plan({ hides: ['furniture'] }), 'furniture')).toBe(false)
    expect(has(section({ hides: ['furniture'] }), 'furniture')).toBe(false)
    expect(textsOf(plan({ hides: ['areas'] }).marks).join(' ')).not.toContain('m²')
    expect(textsOf(plan({ hides: ['areas'] }).marks)).toContain('Palier')
    const unnamed = textsOf(plan({ hides: ['room-names'] }).marks)
    expect(unnamed).not.toContain('Palier')
    expect(unnamed.join(' ')).toContain('24,06 m²')
    expect(textsOf(section({ hides: ['room-names'] }).marks)).not.toContain('Palier')
    for (const draw of [plan, section, south]) {
      expect(textsOf(draw().marks)).toContain('+3,20')
      expect(textsOf(draw({ hides: ['levels'] }).marks).filter((text) => /^[+±]/.test(text))).toEqual([])
    }
    expect(has(plan(), 'mark')).toBe(true)
    expect(has(plan({ hides: ['section-marks'] }), 'mark')).toBe(false)
    const swings = ({ marks }: Drawing) => marks.filter((mark) => mark.kind === 'arc' && mark.to - mark.from < 360).length
    expect(swings(plan())).toBeGreaterThan(6)
    expect(swings(plan({ hides: ['doors'] }))).toBe(0)
    const tones = ({ marks }: Drawing) => marks.filter((mark) => mark.ink === 'finish' && mark.kind === 'area').length
    for (const draw of [plan, south]) {
      expect(tones(draw())).toBeGreaterThan(0)
      expect(tones(draw({ hides: ['finishes'] }))).toBe(0)
    }
    expect(rest(south({ hides: ['finishes'] }), ({ ink }) => ink === 'finish')).toBe(rest(south(), ({ ink }) => ink === 'finish'))
  })
})

describe('names of rooms without place', SLOW, () => {
  // The known defect of the first version: at 1:100 the line to a name beside the building ran through another room.
  test.each([100, 200, 500])('at 1:%i a number stands in the room, and a list beside the dimensions says the rest', (scale) => {
    const rooms = projectRooms(villa)
    let listed = 0
    for (const storey of Object.keys(villa.storeys)) {
      const { marks, origin, title } = plan(undefined, storey, scale)
      const circles = marks.flatMap((mark) => (mark.kind === 'arc' && mark.to - mark.from === 360 ? [mark.centre] : []))
      const numbers = marks.flatMap((mark) => (mark.kind === 'text' && mark.ink === 'text' && /^\d+$/.test(mark.text) ? [mark] : []))
      // The number in a room has a circle around it, the one in the list has none.
      const isInside = ({ at: [x, y] }: { at: Dot }) => circles.some(([cx, cy]) => Math.abs(cx - x) < 0.01 && Math.abs(cy - y) < 2)
      const [within, beside] = [numbers.filter(isInside), numbers.filter((one) => !isInside(one))]
      expect(within.map(({ text }) => text).sort(), title).toEqual(beside.map(({ text }) => text).sort())
      for (const line of beside) {
        const name = marks.find((mark) => mark.kind === 'text' && mark !== line && Math.abs(mark.at[1] - line.at[1]) < 0.01 && mark.at[0] > line.at[0] && /\D/.test(mark.text) && !mark.text.includes('m²'))
        const room = Object.values(villa.elements).find((one) => one.type === 'room' && one.storey === storey && name?.kind === 'text' && one.name === name.text)
        const number = within.find(({ text }) => text === line.text)!
        const boundary = rooms.get(room!.id)!.boundary!
        expect(contains(boundary, [((number.at[0] - origin[0]) * scale) / 1000, ((number.at[1] - origin[1]) * scale) / 1000]), `${title}, ${line.text}`).toBe(true)
        listed += 1
      }
    }
    expect(listed).toBeGreaterThan(0)
  })
})

describe('speed', SLOW, () => {
  test('another style cuts nothing again and looks for nothing hidden again', () => {
    const drawings = [plan, section, south]
    for (const draw of drawings) draw()
    vi.clearAllMocks()
    for (const draw of drawings) draw({ texts: 1.3, lines: 0.7, font: 'serif', cut: { look: 'layers', colour: '#7a2e1f' }, dimensions: { ends: 'dot', unit: 'cm' }, hides: ['areas', 'levels'] })
    for (const work of [crossSection, sightOf, cutShape, outsideOf]) expect(work).not.toHaveBeenCalled()
  })
})

/** Whether two segments cross each other, more than by touching. */
function cross([a, b]: [Dot, Dot], [c, d]: [Dot, Dot]): boolean {
  const side = ([ax, ay]: Dot, [bx, by]: Dot, [x, y]: Dot) => (bx - ax) * (y - ay) - (by - ay) * (x - ax)
  const [p, q, r, s] = [side(a, b, c), side(a, b, d), side(c, d, a), side(c, d, b)]
  return p * q < -1e-6 && r * s < -1e-6
}
