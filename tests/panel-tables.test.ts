import { expect, test } from 'vitest'
import { projectRooms } from '../src/plan'
import { tables } from '../src/tables'
import { areasOf, asHtml, asText } from '../src/app/panels/table-text'
import { squareMetres } from '../src/core/french'
import { planDrawing } from '../src/draw'
import { sampleVilla } from '../src/samples/villa'
import { after, building as bare, set, unknown } from './core-sample'

/** Areas are measured between the finished faces. */
const building = (storeys: number) => after(bare(storeys), [{ do: 'settings', field: ['areaRule'], to: 'finished-faces' }])

test('the areas of each storey are added, and then those of the building', () => {
  const project = building(2)
  // Inside 10 m by 8 m less 20 cm on each side: 9.60 by 7.60, less the partition of 10 cm: 9.50 x 7.60 = 72.20 m².
  const { headings, rows } = areasOf(project, projectRooms(project))
  expect(headings).toEqual(['Étage', 'Intérieur (m²)', 'Terrasses (m²)'])
  expect(rows.map(({ cells }) => cells)).toEqual([['RDC', 72.2, 0], ['R+1', 72.2, 0], ['Total', 144.4, 0]])
})

test('a terrace is counted apart', () => {
  const project = after(building(1), [set('bedroom0', ['use'], 'terrace')])
  // From the partition at 4 m less 5 cm to the face of the wall at 20 cm: 3.75 x 7.60 = 28.50, and 72.20 - 28.50 = 43.70.
  expect(areasOf(project, projectRooms(project)).rows[0]!.cells).toEqual(['RDC', 43.7, 28.5])
})

test('a total with an area that is not known is not known either', () => {
  const project = after(building(2), [set('partition', ['value'], unknown, 'globals')])
  const [ground, , total] = areasOf(project, projectRooms(project)).rows
  expect([ground!.cells[1], total!.cells[1]]).toEqual([null, null])
})

test('a room has one area: in the table, on its plan and in the sum', () => {
  // Half a hundredth goes up, with or without the noise of the calculation.
  expect([41.315, 41.31499999999999, 14.455].map(squareMetres)).toEqual(['41,32 m²', '41,32 m²', '14,46 m²'])
  const project = sampleVilla()
  const areas = tables(project).rooms.rows.map(({ cells }) => ({ storey: cells[0], name: cells[1], area: cells[3] as number }))
  for (const { id, name } of Object.values(project.storeys)) {
    const drawing = planDrawing(project, id)
    if (!('marks' in drawing)) throw new Error('no drawing')
    const onPlan = drawing.marks.flatMap((mark) => (mark.kind === 'text' && mark.text.endsWith(' m²') ? [mark.text] : []))
    const inTable = areas.filter(({ storey }) => storey === name).map(({ area }) => squareMetres(area))
    expect(onPlan.sort()).toEqual(inTable.sort())
  }
  // The total is what one finds by adding the list, in whole hundredths.
  const added = Math.round(areas.reduce((total, { area }) => total + area * 100, 0)) / 100
  const [, inside, terraces] = areasOf(project, projectRooms(project)).rows.at(-1)!.cells as [string, number, number]
  expect(Math.round((inside + terraces) * 100) / 100).toBe(added)
})

test('nothing is measured while the architect has not said between which faces', () => {
  const project = bare(1)
  expect(areasOf(project, projectRooms(project)).rows[0]!.cells).toEqual(['RDC', null, 0])
})

test('a pasted table has one line for each row, commas in its figures and nothing where it is not known', () => {
  const text = asText({ headings: ['Étage', 'Repère', 'Largeur (m)'], rows: [{ id: 'a', cells: ['RDC', 'F1', 1.5] }, { id: 'b', cells: ['RDC', 'F\t2\n', null] }, { id: 'c', cells: ['RDC', 'F3', -0.2] }] })
  expect(text).toBe('Étage\tRepère\tLargeur (m)\nRDC\tF1\t1,50\nRDC\tF 2 \t\nRDC\tF3\t-0,20')
})

test('an area is pasted with the two decimals that are read on the screen, a length with its millimetres', () => {
  const text = asText({ headings: ['Pièce', 'Surface (m²)', 'Largeur (m)'], rows: [{ id: 'a', cells: ['Bureau', 11.653, 0.875] }] })
  expect(text.split('\n')[1]).toBe('Bureau\t11,65\t0,875')
})

test('a name cannot bring anything but text into a document', () => {
  const html = asHtml({ headings: ['Pièce'], rows: [{ id: 'a', cells: ['<img src=x> & "bar"'] }] })
  expect(html).toBe('<table><tr><th>Pièce</th></tr><tr><td>&lt;img src=x&gt; &amp; &quot;bar&quot;</td></tr></table>')
})

test('doors and windows are all in the table, with the height of the shared value', () => {
  const { openings } = tables(building(1))
  const lines = asText(openings).split('\n')
  expect(lines).toHaveLength(3)
  expect(lines.find((line) => line.includes('P0'))).toContain('0,90\t2,10')
})
