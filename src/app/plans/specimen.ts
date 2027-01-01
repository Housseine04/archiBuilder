import { emptyProject } from '../../core/empty'
import type { DrawingStyle, Element, Id, Layer, Project, Wall } from '../../core/types'
import { pageSvg, planDrawing, type Mark, type Page } from '../../draw'
import { lookOf } from '../../draw/look'
import { moved, words } from '../../draw/paper'
import { given } from '../sharing'

/** What a small picture shows of the invented room: most of it, a corner of its wall, the end of a dimension, or two letters. */
export type Shown = 'room' | 'wall' | 'ends' | 'letters'

/** Parts of a plan at 1:50 in millimetres of paper, from the inside corner of the room at the top left. */
const PARTS: Record<Exclude<Shown, 'letters'>, { left: number; top: number; width: number; height: number }> = {
  room: { left: -12, top: 21, width: 62, height: 46 },
  wall: { left: -11, top: 10, width: 24, height: 15 },
  ends: { left: 7, top: 20, width: 14, height: 8 },
}
const LETTERS = { text: 'Aa', size: 9, width: 20, height: 12.4 }

const SCALE = 50
/** An invented room, only there to show a style: no building follows it. */
const ROOM = { width: 2.4, depth: 1.6, wall: [0.02, 0.14, 0.2], partition: 0.1, top: 3 } as const

const layer = (role: Layer['role'], thickness: number): Layer => ({ name: role, role, thickness: given(thickness) })

function roomProject(style: DrawingStyle): Project {
  const { width, depth, wall: [finish, insulation, structure], partition, top } = ROOM
  const empty = emptyProject('specimen', '')
  const storey = 'storey'
  const wall = (id: Id, points: Wall['path']['points'], assembly: 'outer' | 'inner'): Wall =>
    ({ type: 'wall', id, storey, path: { points }, assembly, line: assembly === 'outer' ? 'right' : 'left', external: assembly === 'outer', base: { level: 'floor' }, top: { level: 'top' } })
  const elements: Element[] = [
    wall('outer', [[0, -2 * depth], [0, 0], [2 * width, 0]], 'outer'),
    wall('right', [[width, 0], [width, -2 * depth]], 'inner'),
    wall('bottom', [[width, -depth], [0, -depth]], 'inner'),
    { type: 'opening', id: 'window', storey, wall: 'outer', kind: 'window', position: given(2 * depth + 0.7), width: given(1.1), sill: given(0.9), height: given(1.4), panels: 2 },
    { type: 'opening', id: 'door', storey, wall: 'right', kind: 'door', position: given(0.65), width: given(0.8), sill: given(0), height: given(2.1), leaf: { hinge: 'end', side: 'right' } },
    { type: 'room', id: 'room', storey, name: 'Bureau', at: [width / 2, -depth / 2], use: 'interior' },
  ]
  return {
    ...empty,
    settings: { ...empty.settings, areaRule: 'finished-faces', planCut: 1.2, scales: { plan: SCALE, section: SCALE, elevation: SCALE }, style },
    levels: { floor: { id: 'floor', name: '', elevation: given(0) }, top: { id: 'top', name: '', elevation: given(top) } },
    storeys: { [storey]: { id: storey, name: '', order: 0, level: 'floor' } },
    assemblies: {
      outer: { id: 'outer', name: '', layers: [layer('finish', finish), layer('insulation', insulation), layer('structure', structure)] },
      inner: { id: 'inner', name: '', layers: [layer('structure', partition)] },
    },
    elements: Object.fromEntries(elements.map((element) => [element.id, element])),
  }
}

/** A small picture of a style, drawn like the sheets. Empty when the drawing cannot be made. */
export async function specimen(style: DrawingStyle, shown: Shown): Promise<string> {
  const { font, lines } = lookOf(style)
  const page = (width: number, height: number, marks: Mark[]): Page => ({ title: '', width, height, marks, lines })
  if (shown === 'letters') {
    const { text, size, width, height } = LETTERS
    return pageSvg(page(width, height, [words('text', [width / 2, (height - 0.7 * size) / 2], text, size, { font })]))
  }
  const drawing = planDrawing(roomProject({ ...style, hides: ['levels'], dimensions: { ...style.dimensions, unit: 'm', show: shown === 'wall' ? 'none' : 'all' } }), 'storey')
  if ('missing' in drawing) return ''
  const { left, top, width, height } = PARTS[shown]
  return pageSvg(page(width, height, moved(drawing.marks, [-drawing.origin[0] - left, height - top - drawing.origin[1]])))
}
