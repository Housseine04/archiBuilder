import { describe, expect, test } from 'vitest'
import { UNKNOWN } from '../src/app/draft/choosing'
import { belowOf, coveredOf, PAPER, pictureOf, storeyUnder } from '../src/app/draft/picture'
import type { Mark } from '../src/draw/types'
import { analyse, emptyProject, type Id, type Project } from '../src/project'
import { incompleteVilla, sampleVilla } from '../src/samples/villa'
import { add, after, given, set } from './core-sample'
import { at, box, house, limit, room, shell, slab } from './levels-house'

/** The villa is drawn several times. */
const SLOW = 30_000

const storeyOf = (project: Project, name: string) => Object.values(project.storeys).find((storey) => storey.name === name)!.id
const drawn = (project: Project, storey: Id) => pictureOf(project, storey, analyse(project).rooms)
const inks = (marks: Mark[]) => new Set(marks.map(({ ink }) => ink))

describe('the plan on which one draws', () => {
  test('names each room with its area, and marks nothing as incomplete in a complete villa', () => {
    const villa = sampleVilla()
    const { rooms } = analyse(villa)
    const ground = storeyOf(villa, 'RDC')
    const { labels, marks, box } = drawn(villa, ground)
    const room = Object.values(villa.elements).find((one) => one.type === 'room' && one.storey === ground)!
    const label = labels.find(({ id }) => id === room.id)!
    // The figure is the area of the core, with a decimal comma and two decimals.
    expect(label.figure!.replace(/\s/g, ' ')).toBe(`${rooms.get(room.id)!.area!.toFixed(2).replace('.', ',')} m²`)
    expect(labels.filter(({ isIncomplete }) => isIncomplete)).toEqual([])
    expect(inks(marks)).toContain('cut-fill')
    expect(inks(marks)).toContain('furniture')
    // Each section is marked at its two ends with one letter.
    const ends = labels.filter(({ look }) => look === 'section').map(({ text }) => text)
    expect(ends).toHaveLength(2 * Object.keys(villa.sections).length)
    for (const section of Object.values(villa.sections)) expect(section.from[0]).toBeGreaterThanOrEqual(box!.minX - 1e-9)
  }, SLOW)

  test('keeps what is unknown in sight, in its own colour', () => {
    const villa = incompleteVilla()
    const { marks, labels } = drawn(villa, storeyOf(villa, 'RDC'))
    expect(inks(marks)).toContain('incomplete')
    expect(labels.filter(({ look }) => look === 'unknown').length).toBeGreaterThan(0)
    expect(labels.some(({ figure }) => figure === 'surface à compléter')).toBe(true)
  }, SLOW)

  test('a wall whose height is not known yet is drawn where it is', () => {
    const { marks, box } = drawn({
      ...emptyProject('new', 'Essai'),
      levels: { floor: { id: 'floor', name: 'RDC', elevation: UNKNOWN } },
      storeys: { ground: { id: 'ground', name: 'RDC', order: 0, level: 'floor' } },
      assemblies: { block: { id: 'block', name: 'Mur de 20', layers: [{ name: 'Bloc', role: 'structure', thickness: { status: 'confirmed', value: 0.2, origin: { kind: 'architect' } } }] } },
      elements: {
        one: {
          id: 'one', type: 'wall', storey: 'ground', path: { points: [[0, 0], [5, 0]] }, line: 'centre', assembly: 'block', external: false,
          base: { level: 'floor' }, top: { level: 'floor', offset: UNKNOWN },
        },
      },
    }, 'ground')
    expect(marks.length).toBeGreaterThan(0)
    // 5 m long and 20 cm thick around its line.
    expect(box!.maxX - box!.minX).toBeCloseTo(5, 6)
    expect(box!.maxY - box!.minY).toBeCloseTo(0.2, 6)
  })

  test('an empty storey is an empty sheet', () => {
    expect(drawn(emptyProject('new', 'Essai'), 'none')).toEqual({ marks: [], labels: [], box: null })
  })
})

describe('what is rare', () => {
  const ground = slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero'))

  test('a void has its name and a cross, and no area to complete', () => {
    const project = house(...shell('wall'), ground, room('hall', 'Entrée', [2, 3]), limit('line', [5, 0], [5, 6]), room('well', 'Vide', [9, 3], { use: 'void' }))
    const { labels } = drawn(project, 'rdc')
    expect(labels.map(({ text, figure, isIncomplete }) => [text, figure?.replace(/\s/g, ' '), isIncomplete])).toEqual([['Entrée', '30,00 m²', false], ['Vide', undefined, false]])
    // Where nothing closes it, that is what is missing.
    const open = house(ground, room('well', 'Vide', [9, 3], { use: 'void' }))
    expect(drawn(open, 'rdc').labels).toMatchObject([{ text: 'Vide', figure: 'contour à fermer', isIncomplete: true }])
  })

  test('a footing shows its holes, and in the colour of what waits when one does not know where it ends', () => {
    const project = house(add('elements', { id: 'footing', type: 'footing', storey: 'rdc', outline: box(0, 0, 4, 3), holes: [box(1, 1, 2, 2)], top: at('zero', -0.5), depth: given(0.4) }))
    const rings = (one: Project, ink: string) => drawn(one, 'rdc').marks.flatMap((mark) => (mark.kind === 'line' && mark.ink === ink ? [mark.points.map(([x, y]) => [x / PAPER, y / PAPER])] : []))
    expect(rings(project, 'hidden')).toEqual([[[0, 0], [4, 0], [4, 3], [0, 3]], [[1, 1], [2, 1], [2, 2], [1, 2]]])
    expect(rings(project, 'incomplete')).toEqual([])
    expect(rings(after(project, [set('footing', ['extent'], 'unknown')]), 'incomplete')).toEqual([[[0, 0], [4, 0], [4, 3], [0, 3]]])
  })

  test('a high window over the floor of the next storey belongs to the plan of that storey', () => {
    const high = add('elements', { id: 'high', type: 'opening', storey: 'rdc', wall: 'wall-south', kind: 'window', position: given(8), width: given(1.2), sill: given(3.5), height: given(1) })
    const tall = [...shell('wall', [0, 12], { top: at('high', 3) }), ground, room('sejour', 'Séjour', [3, 3])]
    const marksOf = (project: Project) => drawn(project, 'rdc').marks.length
    const withFloor = [...tall, slab('deck', box(7, -0.34, 12.34, 6.34), at('high'), { storey: 'et' })]
    // Over a double height, one sees it from the ground floor.
    expect(marksOf(house(...tall, high))).toBeGreaterThan(marksOf(house(...tall)))
    expect(marksOf(house(...withFloor, high))).toBe(marksOf(house(...withFloor)))
  })
})

describe('the storey below', () => {
  test('is the one under it, and there is none under the ground floor', () => {
    const villa = sampleVilla()
    expect(storeyUnder(villa, storeyOf(villa, 'R+1'))?.name).toBe('RDC')
    expect(belowOf(villa, storeyOf(villa, 'RDC'))).toEqual([])
    const marks = belowOf(villa, storeyOf(villa, 'R+1'))
    const xs = marks.flatMap((mark) => (mark.kind === 'area' ? mark.rings.flat().map(([x]) => x / PAPER) : []))
    const { box } = drawn(villa, storeyOf(villa, 'RDC'))
    // Its walls lie within the plan of that storey.
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(box!.minX - 1e-9)
    expect(Math.max(...xs)).toBeLessThanOrEqual(box!.maxX + 1e-9)
  }, SLOW)
})

describe('the tool in hand', () => {
  test('shows the whole roof, which the walls under it hide on the plan', () => {
    const villa = sampleVilla()
    const storey = storeyOf(villa, 'R+2')
    const roof = Object.values(villa.elements).find((one) => one.type === 'roof' && one.storey === storey)!
    const marks = coveredOf(villa, storey, 'roof')
    expect(marks).toHaveLength(1)
    const corners = marks.flatMap((mark) => (mark.kind === 'line' ? mark.points.map(([x, y]) => [x / PAPER, y / PAPER]) : []))
    expect(corners).toHaveLength(roof.type === 'roof' ? roof.outline.points.length : 0)
    expect(coveredOf(villa, storey, 'wall')).toEqual([])
  })
})
