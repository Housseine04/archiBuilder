import { expect, it } from 'vitest'
import { elevationDrawing } from '../src/draw'
import { createShaper } from '../src/shapes'
import { add, given } from './core-sample'
import { depthBuffer, drawn, facetsOf, withSettings, type Dot } from './draw-reading'
import { at, box, house, shell, slab, wall } from './levels-house'

/**
 * A house with one round wall, seen askew. At these angles one piece of the curve shows less than a hair of itself, and
 * the tone of the whole wall must still be there: compared with a picture of it made of pixels of 4 cm.
 */
const opening = (id: string, position: number, width: number, sill: number, height: number, kind: string) =>
  add('elements', { id, type: 'opening', storey: 'rdc', wall: 'round', kind, position: given(position), width: given(width), sill: given(sill), height: given(height) })

it.each([[-0.3, 16.71], [-0.3, 352.26], [-0.3, 11.28], [-0.3, 11.03], [-0.6, 137.59], [-0.6, 26.38], [-0.6, 8.91], [-1, 100.71], [-1, 277.86]])('a wall rounded by %f, seen towards %f°, is filled where it is seen', async (bulge, towards) => {
  const path = { points: [[0, 0], [12, 0]], bulges: { 0: bulge } }
  const project = withSettings({
    ...house(...shell('wall').slice(1), wall('round', [0, 0], [12, 0], { path }), slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')),
      opening('f', 1.5, 1.2, 0.9, 1.2, 'window'), opening('g', 6, 2.4, 0, 2.3, 'glazed'), opening('v', 9.5, 1, 0, 2.1, 'void')),
    elevations: { view: { id: 'view', name: 'Façade', towards } },
  })
  const shaper = await createShaper()
  shaper.update(project)
  const shapes = shaper.all()
  const drawing = drawn(elevationDrawing(project, 'view', shapes))

  const [dx, dy] = [Math.cos((towards * Math.PI) / 180), Math.sin((towards * Math.PI) / 180)]
  const facets = facetsOf(shapes.values(), (x, y, z) => [x * dy - y * dx, z, x * dx + y * dy])
  const { columns, rows, facet, at: placeOf } = depthBuffer(facets, 0.04)
  const metres = ([x, y]: Dot): Dot => [((x - drawing.origin[0]) * drawing.scale) / 1000, ((y - drawing.origin[1]) * drawing.scale) / 1000]
  const tones = drawing.marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'finish'
    ? [mark.rings.flatMap((ring) => ring.map((to, i): [Dot, Dot] => [metres(ring.at(i - 1)!), metres(to)]))] : []))
  const lookAt = (pixel: number) => facets[facet[pixel]!]?.look ?? 'sky'
  const wrong: string[] = []
  let count = 0
  for (let pixel = columns + 1; pixel < (rows - 1) * columns - 1; pixel++) {
    // Pixels on the border of a surface can belong to either side.
    if ([1, -1, columns, -columns].some((step) => lookAt(pixel + step) !== lookAt(pixel))) continue
    const [u, v] = placeOf(pixel % columns, Math.floor(pixel / columns))
    const found = tones.filter((sides) => sides.filter(([a, b]) => a[1] > v !== b[1] > v && u < a[0] + ((b[0] - a[0]) * (v - a[1])) / (b[1] - a[1])).length % 2 === 1)
    if (found.length !== (lookAt(pixel) === 'sky' ? 0 : 1)) wrong.push(`${u.toFixed(2)} ${v.toFixed(2)} ${lookAt(pixel)}: ${found.length} tones`)
    count++
  }
  // At least 6 m of wall by 2,90 m.
  expect(count).toBeGreaterThan((6 * 2.9) / 0.04 ** 2 / 2)
  expect(wrong).toEqual([])
})
