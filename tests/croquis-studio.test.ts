import { describe, expect, test } from 'vitest'
import type { Project } from '../src/core/types'
import { createStudio, CROQUIS, wholeSvg } from '../src/croquis'
import { moved, noted } from '../src/croquis/choices'
import { toCroquis, toSheet } from '../src/croquis/spots'
import { pagesPdf } from '../src/draw'
import { createDigger } from '../src/ground'
import { createShaper } from '../src/shapes'
import { after, building, set, unknown } from './core-sample'
import { withChoices } from './croquis-house'

const shaper = await createShaper()
const studio = createStudio(() => shaper.all(), await createDigger())
const onSheets = (project: Project, sheetFormat: 'A4' | 'A3' | 'A2'): Project =>
  ({ ...project, settings: { ...project.settings, sheetFormat, titleBlock: { project: 'Maison du verger', client: 'Client', author: 'Architecte' } } })
const house = onSheets(building(2), 'A3')
shaper.update(house)

describe('a croquis on its sheet', () => {
  test('grows with the format, pen included', async () => {
    const [a4, a3, a2] = [await studio.sheet(onSheets(house, 'A4'), 'angle'), await studio.sheet(house, 'angle'), await studio.sheet(onSheets(house, 'A2'), 'angle')]
    expect([a4.width, a4.height, a3.width, a3.height, a2.width, a2.height]).toEqual([297, 210, 420, 297, 594, 420])
    // What is beside the title block is a little more than 1/√2 and √2 as large, because the margins and the column do not grow.
    expect(a4.scale).toBeLessThan(0.75)
    expect(a3.scale).toBeCloseTo(1, 1)
    expect(a2.scale).toBeGreaterThan(1.35)
    const widest = ({ svg }: typeof a3) => Math.max(...[...svg.matchAll(/stroke-width="([\d.]+)"[^>]*\/>/g)].map(([, width]) => Number(width)))
    expect(widest(a2)).toBeGreaterThan(widest(a4))
  })

  test('has the title block of the project and the questions that are open', async () => {
    const open = after(house, [set('door0', ['height'], unknown)])
    shaper.update(open)
    const { svg } = await studio.sheet(open, 'section')
    shaper.update(house)
    expect(svg).toContain('Maison du verger')
    expect(svg).toContain('La coupe')
    expect(svg.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')).toMatch(/hauteur de la porte/i)
  })

  test('without a format, is shown alone and says what it needs to be printed', async () => {
    const bare = building(2)
    shaper.update(bare)
    const sheet = await studio.sheet(bare, 'angle')
    shaper.update(house)
    expect(sheet.lacks.length).toBeGreaterThan(0)
    expect(sheet.svg).toContain('<path')
    expect(studio.page(bare, 'angle')).toBeNull()
  })

  test('has the notes apart, where the hand finds them', async () => {
    const project = withChoices(house, noted({}, 'mine', { croquis: 'angle', on: { element: 'window0' }, away: [10, 40], text: 'La lumière' }))
    const sheet = await studio.sheet(project, 'angle')
    const mine = sheet.notes.find(({ id }) => id === 'mine')!
    expect(sheet.svg).not.toContain(mine.written)
    expect(wholeSvg(sheet)).toContain(mine.written)
    // The letters begin at the left of the box: the same place in millimetres of the sheet, y down.
    const [x, y] = toSheet(sheet, [mine.box.minX, mine.box.maxY])
    const first = mine.written.match(/M([\d.]+) ([\d.]+)/)!.slice(1).map(Number)
    expect(Math.abs(first[0]! - x)).toBeLessThan(4)
    expect(first[1]! - y).toBeLessThan(5)
    expect(toCroquis(sheet, [x, y])[0]).toBeCloseTo(mine.box.minX, 9)
  })

  test('does not draw the building again when a note moves', async () => {
    const project = withChoices(house, noted({}, 'mine', { croquis: 'angle', on: { element: 'window0' }, text: 'La lumière' }))
    const before = await studio.sheet(project, 'angle')
    const now = await studio.sheet(withChoices(house, moved(project.settings.croquis!, { id: 'mine', kind: 'text' }, [0, 60])), 'angle')
    expect(now.svg).toBe(before.svg)
    expect(now.notes).not.toEqual(before.notes)
  })
})

test('the six go in one PDF, drawn with lines and not with pixels', async () => {
  const pages = CROQUIS.map((id) => studio.page(house, id)!)
  const pdf = Buffer.from(await pagesPdf(pages)).toString('latin1')
  expect(pdf.match(/\/Type \/Page\b(?!s)/g)).toHaveLength(6)
  expect(pdf).not.toContain('/Subtype /Image')
}, 30_000)
