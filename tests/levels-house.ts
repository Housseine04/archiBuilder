import { emptyProject, type Command, type Height, type Id, type Path, type Point, type Project } from '../src/core'
import { add, after, given } from './core-sample'

/** An invented house: walls of 0,34 m around an inside of 12 m by 6 m, from the corner (0 ; 0) to the corner (12 ; 6). */

export const at = (level: Id, offset?: number): Height => (offset === undefined ? { level } : { level, offset: given(offset) })
export const path = (...points: Point[]): Path => ({ points })
export const box = (left: number, bottom: number, right: number, top: number): Path => path([left, bottom], [right, bottom], [right, top], [left, top])

export const choose = (field: string, to: unknown): Command => ({ do: 'settings', field: [field], to })

const element = (type: string) => (id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey: 'rdc', ...own })

export const room = (id: Id, name: string, point: Point, own: Record<string, unknown> = {}) => element('room')(id, { name, at: point, use: 'interior', ...own })
export const slab = (id: Id, outline: Path, top: Height, own: Record<string, unknown> = {}) => element('slab')(id, { outline, holes: [], assembly: 'floor', top, ...own })
export const limit = (id: Id, ...points: Point[]) => element('limit')(id, { path: path(...points) })
export const railing = (id: Id, line: Path) => element('railing')(id, { path: line, base: at('zero'), height: given(1), style: 'bars' })
export const stair = (id: Id, line: Path, own: Record<string, unknown> = {}) =>
  element('stair')(id, { path: line, width: given(1), risers: given(16), from: at('zero'), to: at('high'), thickness: given(0.15), ...own })

/** The inner face is on the path when it runs anticlockwise. */
export const wall = (id: Id, from: Point, to: Point, own: Record<string, unknown> = {}) =>
  element('wall')(id, { path: path(from, to), assembly: 'thick', line: 'left', external: true, base: at('zero'), top: at('high'), ...own })

/** The four walls of the house, or of a part of it. */
export const shell = (name: string, [left, right]: readonly [number, number] = [0, 12], own: Record<string, unknown> = {}): Command[] => [
  wall(`${name}-south`, [left, 0], [right, 0], own), wall(`${name}-east`, [right, 0], [right, 6], own),
  wall(`${name}-north`, [right, 6], [left, 6], own), wall(`${name}-west`, [left, 6], [left, 0], own),
]

const layers = (thickness: number) => [{ name: 'Béton', role: 'structure', thickness: given(thickness) }]

/** Storeys at 0,00 and +2,90, and the areas measured between the finished faces. */
export const house = (...commands: Command[]): Project => after(emptyProject('house', "Maison d'essai"), [
  add('levels', { id: 'zero', name: 'RDC', elevation: given(0) }),
  add('levels', { id: 'high', name: 'Étage', elevation: given(2.9) }),
  add('storeys', { id: 'rdc', name: 'RDC', order: 0, level: 'zero' }),
  add('storeys', { id: 'et', name: 'Étage', order: 1, level: 'high' }),
  add('assemblies', { id: 'thick', name: 'Mur', layers: layers(0.34) }),
  add('assemblies', { id: 'thin', name: 'Cloison', layers: layers(0.1) }),
  add('assemblies', { id: 'floor', name: 'Plancher', layers: layers(0.3) }),
  add('finishes', { id: 'lime', name: 'Chaux', pattern: 'plain', colour: '#eeeeee' }),
  choose('areaRule', 'finished-faces'), choose('planCut', 1.2), choose('scales', { plan: 50, section: null, elevation: null }),
  ...commands,
])

/** One storey at +2,90 above a part of the ground floor, for x > 7. Its walls are those of the ground floor, from 0,00 to +5,90. */
export const gallery = (...commands: Command[]): Project => house(
  ...shell('wall', [0, 12], { top: at('high', 3) }),
  slab('ground', box(-0.34, -0.34, 12.34, 6.34), at('zero')), slab('deck', box(7, -0.34, 12.34, 6.34), at('high'), { storey: 'et' }),
  room('sejour', 'Séjour', [3, 3]), room('mezzanine', 'Mezzanine', [9, 3], { storey: 'et' }), ...commands)
