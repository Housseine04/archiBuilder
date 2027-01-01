import { describe, expect, test } from 'vitest'
import type { Id, Project } from '../src/core/types'
import { elevationDrawing, planDrawing, sectionDrawing } from '../src/draw'
import { analyse } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { createShaper } from '../src/shapes'
import type { Piece, Shape } from '../src/shapes/types'
import { after, set } from './core-sample'
import { drawn, extent, lengthOf, missingOf, segmentsOf, shapeMap, textsOf, withSettings, type Dot } from './draw-reading'
import { assembly, known, layer, opening, storey, straight, unknown, wall } from './plan-building'

/** A block from one corner to the opposite one. */
function block(from: readonly [number, number, number], to: readonly [number, number, number], more: Partial<Piece> = {}): Piece {
  const corners = [0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [i & 1 ? to[0] : from[0], i & 2 ? to[1] : from[1], i & 4 ? to[2] : from[2]])
  // Two triangles on each face, anticlockwise from outside: bottom, top, south, north, west, east.
  const faces = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]
  return {
    role: 'body', finish: null, ...more, positions: new Float32Array(corners),
    indices: new Uint32Array(faces.flatMap(([a, b, c, d]) => [a!, b!, c!, a!, c!, d!])),
  }
}

const shape = (id: Id, pieces: Piece[], more: Partial<Shape> = {}): Shape => ({ id, type: 'wall', storey: 'ground', pieces, incomplete: [], ...more })

/** An empty project at level 0,00, with a façade seen from the south and a section along the x axis that looks north. */
const site: Project = {
  ...withSettings(storey([], [])),
  levels: { level: { id: 'level', name: 'RDC', elevation: known(0) } },
  elevations: { south: { id: 'south', name: 'Façade sud', towards: 90 }, corner: { id: 'corner', name: "Façade d'angle", towards: 45 } },
  sections: { a: { id: 'a', name: 'Coupe AA', from: [-1, 0], to: [6, 0] } },
}
const facade = (shapes: Shape[], id = 'south') => drawn(elevationDrawing(site, id, shapeMap(shapes)))
const section = (shapes: Shape[]) => drawn(sectionDrawing(site, 'a', shapeMap(shapes)))
/** The lines of the building: without the strokes under the ground, and the ticks of the dimensions on the left. */
const seen = (drawing: ReturnType<typeof facade>) =>
  segmentsOf(drawing, 'edge', 'far-edge').filter((ends) => ends.every(([x, z]) => x > -0.6 && z > -1e-6))

/** A wall of 4 × 3 m on the ground. */
const back = shape('back', [block([0, 5, 0], [4, 5.2, 3])])

describe('hidden parts of a façade', () => {
  test('a block hides what is behind it, and nothing else', () => {
    // Wall: 3 + 4 + 3 m above the ground line. Block of 1 × 1 m in front of it: 1 + 1 + 1 m.
    const lines = seen(facade([back, shape('front', [block([1, 2, 0], [2, 3, 1])])]))
    expect(lengthOf(lines)).toBeCloseTo(13, 5)
  })

  test('a block behind the wall appears only above it', () => {
    // It is 1 m wide and 1 m higher than the wall: 1 + 1 + 1 m more. The top of the wall stays whole.
    const lines = seen(facade([back, shape('behind', [block([1, 7, 0], [2, 8, 4])])]))
    expect(lengthOf(lines)).toBeCloseTo(10 + 3, 5)
  })

  test('the parts of one wall that touch in the same plane have no line between them', () => {
    const halves = shape('halves', [block([0, 5, 0], [2.5, 5.2, 3]), block([2.5, 5, 0], [4, 5.2, 3])])
    expect(lengthOf(seen(facade([halves])))).toBeCloseTo(10, 5)
  })

  test('two walls that go through each other have a line where they meet', () => {
    // Seen from the south-west, one face of each wall shows. They meet at x = 2, y = 0: 2 × cos 45° = 1.414 m to the right.
    const lines = seen(facade([shape('long', [block([0, 0, 0], [4, 0.2, 3])]), shape('across', [block([2, -2, 0], [2.2, 0.1, 3])])], 'corner'))
    const inner = lines.filter(([a, b]) => Math.abs(a[0] - Math.SQRT2) < 1e-3 && Math.abs(b[0] - Math.SQRT2) < 1e-3)
    expect(lengthOf(inner)).toBeCloseTo(3, 3)
  })

  test('the wall stays visible behind a glass railing', () => {
    const glass = shape('rail', [block([1, 4, 0], [3, 4.02, 1], { role: 'glass' })], { type: 'railing' })
    // The pane adds its sides and its top, 1 + 2 + 1 m, and hides nothing.
    expect(lengthOf(seen(facade([back, glass])))).toBeCloseTo(10 + 4, 5)
  })

  test('the ground hides the foundations', () => {
    const deep = shape('deep', [block([0, 5, -1], [4, 5.2, 3])])
    expect(lengthOf(seen(facade([deep])))).toBeCloseTo(10, 5)
  })
})

describe('what a section cuts', () => {
  /** A wall of 0.20 m of concrete and 0.10 m of insulation, that the plane y = 0 cuts across. It is 3 m high. */
  const cut = shape('cut', [
    block([0, -1, 0], [0.2, 4, 3], { role: 'layer', layer: 'structure' }),
    block([0.2, -1, 0], [0.3, 4, 3], { role: 'layer', layer: 'insulation' }),
  ])

  test('each layer is filled at its true size', () => {
    const areas = section([cut]).marks.flatMap((mark) => (mark.kind === 'area' && mark.ink === 'cut-fill' ? [extent(mark.rings[0]!)] : []))
    // At 1:50, 0.20 m is 4 mm, 0.10 m is 2 mm and 3 m is 60 mm.
    expect(areas.map(({ left, right, bottom, top }) => [right - left, top - bottom])).toEqual([[expect.closeTo(4, 3), expect.closeTo(60, 3)], [expect.closeTo(2, 3), expect.closeTo(60, 3)]])
  })

  test('two walls that touch have one bold outline', () => {
    // A lintel of 2 m on a post: outline of an L shape, 2 × (2 + 3) m. Without merging it would be longer.
    const post = shape('post', [block([0, -1, 0], [0.5, 1, 2.6])])
    const lintel = shape('lintel', [block([0, -1, 2.6], [2, 1, 3])])
    expect(lengthOf(segmentsOf(section([post, lintel]), 'cut').filter(([a, b]) => a[0] >= -1e-6 && b[0] <= 2.001 && (a[1] > 1e-6 || b[1] > 1e-6 || Math.abs(a[0]) < 0.6)))).toBeCloseTo(10, 4)
  })

  test('the plane hides nothing behind it, and shows nothing in front of it', () => {
    const table = shape('table', [block([1, 1, 0], [2, 2, 1])])
    const nearer = shape('nearer', [block([3, -2, 0], [4, -1, 1])])
    // Only the table is seen: 1 + 1 + 1 m above the floor.
    const lines = seen(section([cut, table, nearer])).filter(([a, b]) => a[0] > 0.5 && b[0] > 0.5)
    expect(lengthOf(lines)).toBeCloseTo(3, 5)
  })

  test('what stands behind the cut wall stays hidden', () => {
    const cupboard = shape('cupboard', [block([-0.5, 1, 0], [1, 2, 2])])
    // From -0.50 to 1.00 m, less the 0.30 m of the wall: two sides of 2 m and 1.20 m of top.
    const lines = seen(section([cut, cupboard])).filter(([a, b]) => !(a[0] > -0.001 && b[0] > -0.001 && a[0] < 0.301 && b[0] < 0.301))
    expect(lengthOf(lines)).toBeCloseTo(5.2, 5)
  })
})

describe('heights', () => {
  test('levels, storey heights and the highest point are written', () => {
    const tall: Project = {
      ...site, assemblies: { plain: assembly('plain', 0.2) },
      levels: { ...site.levels, above: { id: 'above', name: 'R+1', elevation: known(3.2) } },
      elements: { tall: { ...wall('tall', straight([0, 0], [4, 0]), 'plain'), top: { level: 'above', offset: known(3.3) } } },
    }
    const texts = textsOf(drawn(elevationDrawing(tall, 'south', shapeMap([shape('tall', [block([0, 0, 0], [4, 1, 6.5])])]))).marks)
    // 6.50 - 3.20 = 3.30 m.
    expect(texts).toEqual(expect.arrayContaining(['±0,00', '+3,20', '+6,50', '3,20', '3,30', '6,50', 'RDC', 'R+1', 'Point haut']))
  })

  test('no highest point is given while a part has no volume, and that part is named', () => {
    const open: Project = {
      ...site, assemblies: { plain: assembly('plain', 0.2) },
      elements: { roofless: { ...wall('roofless', straight([0, 0], [4, 0]), 'plain'), name: 'Pignon', top: { level: 'level', offset: unknown } } },
    }
    const corners: [number, number][] = [[0, 0], [4, 0], [4, 0.2], [0, 0.2]]
    const waiting = shape('roofless', [], { incomplete: ['Il manque une hauteur.'], outline: { polygon: { outer: corners, holes: [] }, z: 0.5 } })
    const drawing = drawn(elevationDrawing(open, 'south', shapeMap([back, waiting])))
    expect(textsOf(drawing.marks)).not.toContain('Point haut')
    expect(drawing.notes).toContain('Non dessiné, car une valeur manque : le mur « Pignon ».')
    // Its place is known: 4 m at 0.50 m above the floor, in the incomplete style.
    expect(segmentsOf(drawing, 'incomplete')).toEqual([[[expect.closeTo(0, 6), expect.closeTo(0.5, 6)], [expect.closeTo(4, 6), expect.closeTo(0.5, 6)]]])
  })
})

test('a section or a façade says what it needs first', () => {
  const none = withSettings(site, { scales: { plan: 50, section: null, elevation: null } })
  expect(missingOf(sectionDrawing(none, 'a', new Map()))).toEqual(["Choisissez l'échelle des coupes."])
  expect(missingOf(elevationDrawing(none, 'south', new Map()))).toEqual(["Choisissez l'échelle des façades."])
  expect(missingOf(sectionDrawing(site, 'gone', new Map()))).toEqual(["Cette coupe n'existe plus."])
  expect(missingOf(elevationDrawing(site, 'gone', new Map()))).toEqual(["Cette façade n'existe plus."])
  expect(missingOf(elevationDrawing(site, 'south', new Map()))).toEqual(["Aucune partie visible n'a encore de volume."])
})

/** The whole villa is calculated again in each of them: longer than usual on a busy machine. */
describe('parts of the villa that cannot be drawn', { timeout: 60_000 }, () => {
  const villa = sampleVilla()
  async function viewsOf(project: Project) {
    const shaper = await createShaper()
    shaper.update(project)
    const shapes = shaper.all()
    return {
      plan: drawn(planDrawing(project, 'ground')),
      section: drawn(sectionDrawing(project, 'B', shapes)),
      facades: Object.fromEntries(Object.keys(project.elevations).map((id) => [id, drawn(elevationDrawing(project, id, shapes))])),
    }
  }

  test('a window without sill: its place is marked in its wall, and the height of the building stays known', async () => {
    const { plan, facades } = await viewsOf(after(villa, [set('ground-corner-1', ['sill'], unknown)]))
    for (const { marks } of Object.values(facades)) expect(textsOf(marks)).toEqual(expect.arrayContaining(['+9,75', 'Point haut', '0,35', '9,75']))
    expect(facades.south!.notes).toContain('Non dessiné, car une valeur manque : la baie vitrée « B0.1 ».')
    expect(facades.north!.notes.join(' ')).not.toContain('Non dessiné')
    // The bay starts 1.25 m after 7.95 m along the south side, so 9.20 m from the corner of the building.
    const upright = segmentsOf(facades.south!, 'incomplete').filter(([a, b]) => Math.abs(a[0] - b[0]) < 1e-6)
    expect(upright.map(([[u]]) => u)).toEqual(expect.arrayContaining([expect.closeTo(7.95 + 1.25, 2)]))
    // From the bottom to the top of its wall, because its height in it is unknown.
    expect(extent(upright.flat())).toMatchObject({ bottom: expect.closeTo(0, 6), top: expect.closeTo(3.2, 6) })
    expect(plan.marks.some((mark) => mark.kind === 'area' && mark.ink === 'incomplete')).toBe(true)
  })

  test('a window above its wall is not drawn, does not raise the building, and the sheets say why', async () => {
    const { plan, facades } = await viewsOf(after(villa, [set('ground-corner-1', ['sill'], known(9))]))
    // Its head would be at 9.00 + 2.40 = 11.40 m, so 11.40 - 3.20 = 8.20 m above its wall.
    const reason = "Non dessiné : la baie vitrée « B0.1 » dépasse le haut du mur « Façade d'angle » de 8,20 m."
    for (const { marks, notes } of [facades.south!, facades.east!]) {
      expect(textsOf(marks)).toContain('+9,75')
      expect(textsOf(marks)).not.toContain('+11,40')
      expect(notes).toContain(reason)
    }
    expect(plan.notes).toContain(reason)
    expect(extent(segmentsOf(facades.south!, 'edge', 'incomplete').flat()).top).toBeLessThan(10.2)
  })

  test('a door past the end of its wall is not said to lack a value', async () => {
    // The wall is 7.70 m long: 40.00 + 0.90 - 7.70 = 33.20 m.
    const { plan, section } = await viewsOf(after(villa, [set('ground-core-south-1', ['position'], known(40))]))
    for (const { notes } of [plan, section]) {
      expect(notes.join(' ')).toMatch(/Non dessiné : la porte « [^»]+ » dépasse la fin du mur « Refend sud » de 33,20 m\./)
      expect(notes.join(' ')).not.toContain('une valeur manque')
    }
  })

  test('a pillar whose top is under its base is not drawn, and the façade says why', async () => {
    // The porch slab ends at -0.02 m, and the pillar would end at -1.00 m.
    const { facades } = await viewsOf(after(villa, [set('pillar-west', ['top', 'offset'], known(-1))]))
    expect(facades.south!.notes).toEqual([
      "Non dessiné : le poteau « Poteau ouest de l'auvent » n'a pas de hauteur : son haut n'est pas au-dessus de son bas (de −0,02 m à −1,00 m).",
    ])
    expect(textsOf(facades.south!.marks)).toContain('+9,75')
  })

  test('a pitched roof is said not to be drawn yet, although every value is known', async () => {
    const { facades } = await viewsOf(after(villa, [set('roof', ['slopes'], { 0: known(30) })]))
    const notes = facades.south!.notes.join(' ')
    expect(notes).toContain('les toits en pente ne sont pas encore dessinés en 3D')
    expect(notes).not.toContain('une valeur manque')
    expect(textsOf(facades.south!.marks)).not.toContain('Point haut')
  })

  test('a façade names only the parts that it would show', async () => {
    const { facades } = await viewsOf(incompleteVilla())
    const [south, north] = [facades.south!, facades.north!].map(({ notes }) => notes.join(' '))
    expect(north).toMatch(/Non dessiné, car une valeur manque : [^.]*« Façade nord »/)
    expect(south).toMatch(/Non dessiné, car une valeur manque : [^.]*« Façade sud en retrait »/)
    expect(south).not.toContain('« Façade nord »')
    expect(north).not.toContain('« Façade sud en retrait »')
  })
})

test('a section of an unfinished building prints its questions and names what is missing', async () => {
  const open = incompleteVilla()
  const shaper = await createShaper()
  shaper.update(open)
  const { notes, marks } = drawn(sectionDrawing(open, 'B', shaper.all()))
  for (const { text } of analyse(open).questions) expect(notes).toContain(text)
  expect(notes.at(-1)).toMatch(/^Non dessiné, car une valeur manque : .*« Toiture »/)
  // The roof has no height yet: neither its level nor a highest point is given.
  expect(textsOf(marks, 'dimension')).not.toEqual(expect.arrayContaining(['Toiture']))
  expect(textsOf(marks, 'dimension')).not.toContain('Point haut')
})

test('the plan, the section and the façade agree on the same window', async () => {
  // Window from 2.00 to 3.50 m, sill at 0.90 m and head at 0.90 + 1.20 = 2.10 m, in a wall 5.00 m long and 2.80 m high.
  const house: Project = {
    ...site, assemblies: { plain: assembly('plain', layer('structure', 0.2)) },
    sections: { a: { id: 'a', name: 'Coupe AA', from: [2.75, -2], to: [2.75, 2] } },
    elements: Object.fromEntries([
      { ...wall('wall', straight([0, 0], [5, 0]), 'plain'), top: { level: 'level', offset: known(2.8) } },
      opening('window', 'wall', known(2), known(1.5)),
    ].map((element) => [element.id, element])),
  }
  const shaper = await createShaper()
  shaper.update(house)
  const jambs = segmentsOf(drawn(planDrawing(house, 'ground')), 'cut').flat().map(([x]) => x).filter((x) => x > 0.2 && x < 4.8)
  expect(extent(jambs.map((x): Dot => [x, 0]))).toMatchObject({ left: expect.closeTo(2, 5), right: expect.closeTo(3.5, 5) })

  const front = seen(drawn(elevationDrawing(house, 'south', shaper.all()))).flat().filter(([x, z]) => x > 0.1 && x < 4.9 && z > 0.1 && z < 2.7)
  expect(extent(front)).toEqual({ left: expect.closeTo(2, 5), right: expect.closeTo(3.5, 5), bottom: expect.closeTo(0.9, 5), top: expect.closeTo(2.1, 5) })

  const heights = segmentsOf(drawn(sectionDrawing(house, 'a', shaper.all())), 'cut').filter(([a, b]) => Math.abs(a[0]) < 0.11 && Math.abs(b[0]) < 0.11)
    .flat().map(([, z]) => z).filter((z) => z > 0.1 && z < 2.7)
  expect(extent(heights.map((z): Dot => [0, z]))).toMatchObject({ bottom: expect.closeTo(0.9, 5), top: expect.closeTo(2.1, 5) })
})
