import { emptyProject, type Command, type Id, type Point, type Project } from '../src/core'
import { add, after, given } from './core-sample'
import { at, box, choose, path } from './levels-house'

/**
 * An invented house on a slope that has one of everything, 10 m by 8 m inside walls of 0,34 m.
 *
 * - A cellar at −2,70, with a yard in front of its door and a stair with a landing.
 * - Living room and kitchen at 0,00, one space divided by a limit, half of it under a double height.
 * - West, a studio half a storey higher, at +1,40: a curved façade, and a flat roof behind a parapet.
 * - A mezzanine and a bedroom at +2,90. The outer walls go from 0,00 up to +5,50.
 * - An attic at +5,80 under a roof at 40° whose eaves are at +6,80, with a dormer, a roof window and a chimney.
 * - A duct through two storeys.
 */

const element = (storey: Id, type: string, id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey, ...own })
const level = (id: Id, name: string, elevation: number) => add('levels', { id, name, elevation: given(elevation) })
const layer = (name: string, role: string, thickness: number) => ({ name, role, thickness: given(thickness) })
const assembly = (id: Id, name: string, ...layers: object[]) => add('assemblies', { id, name, layers })
const finish = (id: Id, name: string, pattern: string, colour: string) => add('finishes', { id, name, pattern, colour })

/** The inner face is on the path when the walls go around anticlockwise. */
const wall = (storey: Id, id: Id, from: Point, to: Point, own: Record<string, unknown>) =>
  element(storey, 'wall', id, { path: path(from, to), assembly: 'facade', line: 'left', external: true, finish: 'render', ...own })
const partition = (storey: Id, id: Id, from: Point, to: Point, own: Record<string, unknown>) =>
  wall(storey, id, from, to, { assembly: 'partition', line: 'centre', external: false, finish: undefined, ...own })
const slab = (storey: Id, id: Id, outline: object, own: Record<string, unknown>) => element(storey, 'slab', id, { outline, holes: [], assembly: 'floor', ...own })
const room = (storey: Id, id: Id, name: string, place: Point, own: Record<string, unknown> = {}) => element(storey, 'room', id, { name, at: place, use: 'interior', ...own })
const opening = (storey: Id, id: Id, on: Id, kind: string, position: number, width: number, own: Record<string, unknown>) =>
  element(storey, 'opening', id, { name: id, wall: on, kind, position: given(position), width: given(width), sill: given(0), height: given(2.1), ...own })
const stair = (storey: Id, id: Id, from: Point, to: Point, risers: number, own: Record<string, unknown>) =>
  element(storey, 'stair', id, { name: id, path: path(from, to), width: given(1), risers: given(risers), thickness: given(0.15), ...own })

const corners: Point[] = [[0, 0], [10, 0], [10, 8], [0, 8]]
const SIDES = ['south', 'east', 'north', 'west']
const around = (name: string, storey: Id, own: (side: string) => Record<string, unknown>): Command[] =>
  SIDES.map((side, i) => wall(storey, `${name}-${side}`, corners[i]!, corners[(i + 1) % 4]!, own(side)))

const studio = { points: [[-5.34, 0], [-0.34, 0], [-0.34, 8], [-5.34, 8]], bulges: { 3: -0.2 } }
const duct = (storey: Id, own: Record<string, unknown>) => [
  partition(storey, `${storey}-duct-south`, [9, 7.2], [10, 7.2], own), partition(storey, `${storey}-duct-west`, [9, 8], [9, 7.2], own),
  room(storey, `${storey}-duct`, 'Gaine', [9.5, 7.6], { use: 'void' }),
]

export const LAND = {
  outline: box(-16, -16, 26, 24),
  marks: [
    { id: 'street', name: 'Rue', kind: 'line', path: path([-16, -16], [26, -16]), height: { above: 'zero', value: given(-0.6) } },
    { id: 'garden', name: 'Jardin', kind: 'line', path: path([-16, 24], [26, 24]), height: { above: 'zero', value: given(0.5) } },
  ],
  digs: [{
    id: 'yard', name: 'Cour', kind: 'well', outline: box(5.6, -3.34, 9, -0.34), bottom: at('low'),
    sides: [{ hold: 'wall', thickness: given(0.2) }, { hold: 'wall', thickness: given(0.2) }, { hold: 'nothing' }, { hold: 'wall', thickness: given(0.2) }],
  }],
}

export const commands: Command[] = [
  level('low', 'Cave', -2.7), level('zero', 'RDC', 0), level('half', 'Atelier', 1.4), level('high', 'Étage', 2.9), level('attic', 'Combles', 5.8),
  ...([['cellar', 'Cave', -1, 'low'], ['ground', 'RDC', 0, 'zero'], ['studio', 'Atelier', 0, 'half'], ['first', 'Étage', 1, 'high'], ['attic', 'Combles', 2, 'attic']] as const)
    .map(([id, name, order, on]) => add('storeys', { id, name, order, level: on })),
  finish('render', 'Enduit', 'render', '#e9e4d8'), finish('tiles', 'Tuiles', 'tiles', '#9c5a45'), finish('oak', 'Chêne', 'wood', '#b58d5f'),
  assembly('facade', 'Façade', layer('Enduit', 'finish', 0.02), layer('Béton', 'structure', 0.18), layer('Isolant', 'insulation', 0.14)),
  assembly('partition', 'Cloison', layer('Plaque', 'finish', 0.0125), layer('Ossature', 'structure', 0.075), layer('Plaque', 'finish', 0.0125)),
  assembly('floor', 'Plancher', layer('Chape', 'finish', 0.08), layer('Béton', 'structure', 0.22)),
  assembly('cover', 'Couverture', layer('Tuiles', 'finish', 0.05), layer('Charpente', 'structure', 0.15)),
  assembly('crest', "Haut de l'acrotère", layer('Béton', 'structure', 0.15)),

  // The cellar
  slab('cellar', 'raft', box(-0.34, -0.34, 10.34, 8.34), { top: at('low') }),
  element('cellar', 'footing', 'footing', { outline: box(-0.6, -0.6, 10.6, 8.6), holes: [box(0.3, 0.3, 9.7, 7.7)], top: at('low', -0.3), depth: given(0.5) }),
  ...around('cellar', 'cellar', () => ({ base: at('low'), top: at('zero', -0.3) })),
  element('cellar', 'pillar', 'post', { outline: box(7, 4, 7.3, 4.3), base: at('low'), top: at('zero', -0.3) }),
  opening('cellar', 'P-1', 'cellar-south', 'void', 7, 1, { height: given(2.1) }),
  stair('cellar', 'E-1', [0.5, 7.4], [5.42, 7.4], 16, { from: at('low'), to: at('zero'), landings: [{ at: given(1.96), length: given(1) }] }),
  room('cellar', 'cave', 'Cave', [7.5, 2]),

  // The ground floor and its walls, which carry the floor above
  slab('ground', 'ground-floor', box(-0.34, -0.34, 10.34, 8.34), { top: at('zero'), holes: [box(0.5, 6.9, 5.42, 7.9)], edge: 'render' }),
  ...around('main', 'ground', () => ({ base: at('zero'), top: at('attic', -0.3) })),
  opening('ground', 'B0', 'main-south', 'glazed', 1, 3, { height: given(5), mullions: [given(1)], transoms: [given(2.6)] }),
  opening('ground', 'P0', 'main-south', 'void', 9, 0.9, {}),
  opening('ground', 'F0', 'main-north', 'window', 2, 1.2, { sill: given(1.1), height: given(1.1), ledge: { side: 'right', out: given(0.04), thickness: given(0.05) } }),
  opening('ground', 'P1', 'main-west', 'void', 5.5, 1, { sill: given(1.4) }),
  element('ground', 'limit', 'limit', { path: path([6, 0], [6, 8]) }),
  ...duct('ground', { base: at('zero'), top: at('high', -0.3) }),
  stair('ground', 'E1', [6.6, 0.5], [6.6, 4.7], 16, { from: at('zero'), to: at('high') }),
  stair('ground', 'E0', [1.96, 2], [0, 2], 8, { from: at('zero'), to: at('half') }),
  element('ground', 'railing', 'ramp', { name: 'Rampe', path: path([6.15, 0.5], [6.15, 4.7]), base: at('zero'), height: given(0.9), style: 'bars', stair: 'E1' }),
  room('ground', 'living', 'Séjour', [3, 4.5], { finishes: { floor: 'oak' } }), room('ground', 'kitchen', 'Cuisine', [8.5, 3]),

  // The studio, half a storey higher
  slab('studio', 'studio-floor', studio, { top: at('half') }),
  wall('studio', 'studio-south', [-5.34, 0], [-0.34, 0], { base: at('zero', -0.3), top: at('half', 3.1), upper: { from: at('half', 2.7), assembly: 'crest', flush: 'right' }, cap: { thickness: given(0.05), left: given(0.03), right: given(0.03) } }),
  wall('studio', 'studio-north', [-0.34, 8], [-5.34, 8], { base: at('zero', -0.3), top: at('half', 3.1), upper: { from: at('half', 2.7), assembly: 'crest', flush: 'right' }, cap: { thickness: given(0.05), left: given(0.03), right: given(0.03) } }),
  add('elements', {
    id: 'studio-west', type: 'wall', storey: 'studio', path: { points: [[-5.34, 8], [-5.34, 0]], bulges: { 0: -0.2 } }, assembly: 'facade', line: 'left', external: true, finish: 'render',
    base: at('zero', -0.3), top: at('half', 3.1), upper: { from: at('half', 2.7), assembly: 'crest', flush: 'right' }, cap: { thickness: given(0.05), left: given(0.03), right: given(0.03) },
  }),
  element('studio', 'roof', 'studio-roof', { outline: studio, holes: [], assembly: 'floor', top: at('half', 2.7), slopes: {} }),
  opening('studio', 'B1', 'studio-west', 'glazed', 2.5, 3, { sillAt: at('half'), headAt: at('half', 2.3), panels: 3 }),
  opening('studio', 'F1', 'studio-south', 'window', 1.5, 1.2, { sillAt: at('half', 0.9), headAt: at('half', 2.1), jambs: { start: given(75), end: given(105) } }),
  room('studio', 'studio', 'Atelier', [-3, 4]),
  element('studio', 'item', 'chair', { model: 'chair', at: [-3, 2], rotation: 0 }),

  // The mezzanine and the bedroom
  slab('first', 'deck', path([5, 0], [10, 0], [10, 7.25], [9.05, 7.25], [9.05, 8], [0, 8], [0, 4], [5, 4]), { top: at('high'), holes: [box(6.1, 0.5, 7.1, 4.7)] }),
  element('first', 'railing', 'guard', { name: 'Garde-corps', path: path([4.97, 0], [4.97, 4.03], [0, 4.03]), base: at('high'), height: given(1), style: 'glass' }),
  partition('first', 'bedroom-west', [7.5, 0], [7.5, 8], { base: at('high'), top: at('attic', -0.3) }),
  opening('first', 'P2', 'bedroom-west', 'void', 5.3, 0.9, {}),
  opening('ground', 'F2', 'main-east', 'window', 3, 1.5, { sillAt: at('high', 0.9), headAt: at('high', 2.2), panels: 2 }),
  ...duct('first', { base: at('high'), top: at('attic', -0.3) }),
  stair('first', 'E2', [1, 5], [5.2, 5], 16, { from: at('high'), to: at('attic') }),
  room('first', 'mezzanine', 'Mezzanine', [3, 7]), room('first', 'bedroom', 'Chambre', [8.5, 2], { finishes: { walls: 'render', ceiling: 'render' } }),
  room('first', 'double', 'Vide sur séjour', [2, 2], { use: 'void', finishes: { walls: 'render' } }),

  // The attic
  slab('attic', 'attic-floor', box(-0.34, -0.34, 10.34, 8.34), { top: at('attic'), holes: [box(1, 4.5, 5.2, 5.5)] }),
  ...around('attic', 'attic', (side) => ({ base: at('attic'), top: at('attic', side === 'south' || side === 'north' ? 1 : 4.5) })),
  element('attic', 'roof', 'roof', {
    name: 'Toit', outline: box(-0.34, -0.34, 10.34, 8.34), holes: [], assembly: 'cover', top: at('attic', 1), slopes: { 0: given(40), 2: given(40) },
    sides: { 0: { overhang: given(0.4) }, 2: { overhang: given(0.4) } },
    openings: [
      { id: 'skylight', name: 'F3', kind: 'window', side: 0, position: given(2), up: given(2), width: given(0.9), length: given(1.2) },
      {
        id: 'dormer', name: 'Lucarne', kind: 'dormer', side: 2, position: given(3), up: given(1), width: given(2.4), height: given(1.9), walls: given(0.15), slopes: {},
        window: { position: given(0.4), sill: given(0.6), width: given(1.6), height: given(0.9) },
      },
    ],
  }),
  element('attic', 'pillar', 'chimney', { name: 'Cheminée', outline: box(8, 5, 8.5, 5.5), base: at('attic'), top: at('attic', 5.5) }),
  room('attic', 'loft', 'Grenier', [7, 4]),

  // Through the studio, its door and the kitchen; then through the double height and the roof.
  add('sections', { id: 'AA', name: 'AA', from: [-9, 2.2], to: [13, 2.2] }), add('sections', { id: 'BB', name: 'BB', from: [8.3, -8], to: [8.3, 12] }),
  ...([['south', 'Façade sud', 90], ['north', 'Façade nord', -90], ['west', 'Façade ouest', 0], ['east', 'Façade est', 180]] as const)
    .map(([id, name, towards]) => add('elevations', { id, name, towards })),

  choose('north', given(100)), choose('areaRule', 'finished-faces'), choose('sheetFormat', 'A1'), choose('scales', { plan: 50, section: 50, elevation: 100 }), choose('planCut', 1.2),
  choose('titleBlock', { project: 'Maison du coteau', client: 'Client inventé', author: 'Architecte inventée' }),
  choose('headroom', given(1.8)), choose('roomStep', given(0.5)), choose('stairsInRooms', false), choose('ground', LAND),
]

export const wholeHouse = (...more: Command[]): Project => after(emptyProject('whole', 'Maison du coteau'), [...commands, ...more])
