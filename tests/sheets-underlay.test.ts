import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { boxUnder, createUnderlay, joined } from '../src/app/sheets/underlay'
import type { Project, Sheet } from '../src/project'
import { sampleVilla } from '../src/samples/villa'
import type { SheetFile } from '../src/sheets/types'

let open = 0
beforeEach(() => {
  open = 0
  vi.stubGlobal('createImageBitmap', async () => { open++; return { close: () => { open-- } } })
})
afterEach(() => vi.unstubAllGlobals())

const settled = () => new Promise((resolve) => setTimeout(resolve, 5))
/** Straight pictures of 2000 × 1000 pixels, at 1 cm a pixel. */
const plan = (id: string, storey: string, change: Partial<Sheet> = {}): Sheet => ({
  id, name: id, shows: { kind: 'plan', storey }, size: [2000, 1000], placed: { at: [0, 0], rotation: 0, metresPerPixel: 0.01 },
  source: { corners: [[0, 0], [2000, 0], [2000, 1000], [0, 1000]], evened: false }, file: { id: `file-${id}`, name: `${id}.pdf` }, ...change,
})
const villaWith = (...sheets: Sheet[]): Project => ({ ...sampleVilla(), sheets: Object.fromEntries(sheets.map((sheet) => [sheet.id, sheet])) })
const [GROUND, FIRST] = Object.values(sampleVilla().storeys).sort((a, b) => a.order - b.order).map(({ id }) => id) as [string, string]

function laid() {
  const asked: string[] = []
  const underlay = createUnderlay({
    open: async (sheet) => { asked.push(sheet.id); return { straight: new Blob(), original: new Blob(), name: '', source: sheet.source! } satisfies SheetFile },
    darkroom: {} as never,
  })
  /** What a plan of 40 pixels for a metre gets, with its origin at (100, 900). */
  function painted() {
    const strokes: string[] = []
    let [way, alpha] = ['', 1]
    const pen = {
      save() {}, restore() {}, transform: (...numbers: number[]) => { way = numbers.map((value) => Math.round(value * 1000) / 1000 || 0).join(' ') },
      set globalAlpha(value: number) { alpha = value }, drawImage: () => { strokes.push(`${way} at ${alpha}`) },
    }
    underlay.paint(pen as never, { x: 100, y: 900, scale: 40 }, 1)
    return strokes
  }
  return { asked, underlay, painted }
}

test('only the plans of the storey that is drawn lie under it, where they belong', async () => {
  const { asked, underlay, painted } = laid()
  const project = villaWith(plan('a', GROUND), plan('b', FIRST), plan('no scale yet', GROUND, { placed: undefined as never }), plan('c', GROUND, { shows: { kind: 'unknown' } }))
  underlay.follow(project, GROUND)
  await settled()
  expect(asked).toEqual(['a'])
  // 0,01 m × 40 = 0,4 pixels of the screen for each of the sheet. Its top is 1000 × 0,01 = 10 m above the origin: 900 − 400 = 500.
  expect(painted()).toEqual(['0.4 0 0 0.4 100 500 at 0.45'])
  underlay.follow(project, FIRST)
  await settled()
  expect(asked).toEqual(['a', 'b'])
  // The memory of a tablet is small.
  expect(open).toBe(1)
})

test('a sheet that is lined up moves at once, without being opened again', async () => {
  const { asked, underlay, painted } = laid()
  underlay.follow(villaWith(plan('a', GROUND)), GROUND)
  await settled()
  underlay.follow(villaWith(plan('a', GROUND, { placed: { at: [2, 1], rotation: 0, metresPerPixel: 0.01 } })), GROUND)
  // 2 m to the right and 1 m up, at 40 pixels for a metre.
  expect(painted()).toEqual(['0.4 0 0 0.4 180 460 at 0.45'])
  expect(asked).toEqual(['a'])
})

test('the plan is painted again when a picture is there, when its strength changes, and when one is put aside', async () => {
  const { underlay, painted } = laid()
  const told = vi.fn()
  underlay.onChange(told)
  underlay.follow(villaWith(plan('a', GROUND), plan('b', GROUND)), GROUND)
  await settled()
  const count = told.mock.calls.length
  expect(painted()).toHaveLength(2)
  underlay.state.set({ opacity: 0.8, hidden: new Set(['a']) })
  expect(told.mock.calls.length).toBeGreaterThan(count)
  expect(painted()).toEqual(['0.4 0 0 0.4 100 500 at 0.8'])
})

test('the strength and what was put aside stay while another screen is looked at, and the pictures leave the memory', async () => {
  const { underlay, painted } = laid()
  const project = villaWith(plan('a', GROUND))
  underlay.state.set({ opacity: 0.2 })
  underlay.follow(project, GROUND)
  underlay.clear()
  await settled()
  expect(open).toBe(0)
  underlay.follow(project, GROUND)
  await settled()
  expect(painted()).toEqual(['0.4 0 0 0.4 100 500 at 0.2'])
})

test('the whole of a storey is its plan with the sheets that are shown under it', () => {
  const project = villaWith(plan('a', GROUND))
  // 2000 × 1000 pixels of 1 cm: 20 × 10 m.
  const sheet = boxUnder(project, GROUND, new Set())
  expect(sheet).toEqual({ minX: 0, minY: 0, maxX: 20, maxY: 10 })
  expect(boxUnder(project, FIRST, new Set())).toBeNull()
  expect(joined(null, sheet)).toEqual(sheet)
  // A first wall of 5 m on it does not make the sheet leave the screen.
  const wall = { minX: 2, minY: -1, maxX: 7, maxY: -0.7 }
  expect(joined(wall, sheet)).toEqual({ minX: 0, minY: -1, maxX: 20, maxY: 10 })
  expect(joined(wall, boxUnder(project, GROUND, new Set(['a'])))).toEqual(wall)
})
