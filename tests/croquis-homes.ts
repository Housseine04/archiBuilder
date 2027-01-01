import { emptyProject, type Command, type Id, type Point, type Project } from '../src/core'
import { add, after, given } from './core-sample'
import { at, box, choose, path } from './levels-house'

/** Two invented houses for the croquis: one under a hipped roof with a cellar in a slope, and one with half levels. */

const element = (storey: Id, type: string, id: Id, own: Record<string, unknown>): Command => add('elements', { id, type, storey, ...own })
const level = (id: Id, name: string, elevation: number) => add('levels', { id, name, elevation: given(elevation) })
const storey = (id: Id, name: string, order: number, on: Id) => add('storeys', { id, name, order, level: on })
const layer = (name: string, role: string, thickness: number) => ({ name, role, thickness: given(thickness) })
const assembly = (id: Id, name: string, ...layers: object[]) => add('assemblies', { id, name, layers })

const wall = (on: Id, id: Id, from: Point, to: Point, base: unknown, top: unknown, own: Record<string, unknown> = {}) =>
  element(on, 'wall', id, { path: path(from, to), assembly: 'wall', line: 'left', external: true, base, top, ...own })
const partition = (on: Id, id: Id, from: Point, to: Point, base: unknown, top: unknown) =>
  wall(on, id, from, to, base, top, { assembly: 'light', line: 'centre', external: false })
/** The inner face is on the path: the walls go around anticlockwise. */
const around = (on: Id, name: string, [left, bottom, right, top]: readonly [number, number, number, number], base: unknown, high: unknown) => [
  wall(on, `${name}-south`, [left, bottom], [right, bottom], base, high), wall(on, `${name}-east`, [right, bottom], [right, top], base, high),
  wall(on, `${name}-north`, [right, top], [left, top], base, high), wall(on, `${name}-west`, [left, top], [left, bottom], base, high),
]
const slab = (on: Id, id: Id, outline: object, top: unknown, ...holes: object[]) => element(on, 'slab', id, { outline, holes, assembly: 'floor', top })
const room = (on: Id, id: Id, name: string, place: Point, use = 'interior') => element(on, 'room', id, { name, at: place, use })
const opening = (on: Id, id: Id, holder: Id, kind: string, position: number, width: number, sill: number, height: number, own: Record<string, unknown> = {}) =>
  element(on, 'opening', id, { name: id, wall: holder, kind, position: given(position), width: given(width), sill: given(sill), height: given(height), ...own })
const stair = (on: Id, id: Id, points: Point[], risers: number, from: unknown, to: unknown) =>
  element(on, 'stair', id, { name: id, path: path(...points), width: given(0.9), risers: given(risers), from, to, thickness: given(0.15) })

const shared: Command[] = [
  assembly('wall', 'Mur', layer('Enduit', 'finish', 0.02), layer('Brique', 'structure', 0.28)),
  assembly('light', 'Cloison', layer('Brique', 'structure', 0.1)),
  assembly('floor', 'Plancher', layer('Chape', 'finish', 0.06), layer('Béton', 'structure', 0.2)),
  assembly('cover', 'Couverture', layer('Ardoise', 'finish', 0.05), layer('Charpente', 'structure', 0.15)),
  choose('north', given(70)), choose('location', { latitude: 47.2, longitude: 1.5 }), choose('areaRule', 'finished-faces'), choose('sheetFormat', 'A3'),
  choose('scales', { plan: 100, section: 100, elevation: 100 }), choose('planCut', 1.2), choose('headroom', given(1.8)), choose('roomStep', given(0.5)),
]
const signed = (project: string) => choose('titleBlock', { project, client: 'Client inventé', author: 'Architecte inventée' })

/**
 * 12 m by 8 m outside, so 11.40 by 7.40 m inside walls of 0.30 m. The eaves line is the outer face, at +5.60, and the four slopes rise at 35°:
 * the ridge is at 5.60 + 4.00 × tan 35° = 8.40 m. The cellar is at −2.60, under a garden that rises from −0.80 in the street to +0.40.
 */
export const hipped = (...more: Command[]): Project => after(emptyProject('hipped', 'Maison du verger'), [
  level('low', 'Cave', -2.6), level('zero', 'RDC', 0), level('high', 'Étage', 2.9),
  storey('cellar', 'Cave', -1, 'low'), storey('ground', 'RDC', 0, 'zero'), storey('first', 'Étage', 1, 'high'),
  ...shared, signed('Maison du verger'),
  slab('cellar', 'raft', box(-0.3, -0.3, 11.7, 7.7), at('low')),
  ...around('cellar', 'cellar', [0, 0, 11.4, 7.4], at('low'), at('zero', -0.26)),
  partition('cellar', 'cellar-light', [6, 0], [6, 7.4], at('low'), at('zero', -0.26)),
  opening('cellar', 'P-1', 'cellar-light', 'door', 2, 0.9, 0, 2.05),
  opening('cellar', 'F-1', 'cellar-south', 'window', 8, 1, 1.85, 0.4),
  stair('cellar', 'E-1', [[10.9, 2], [10.9, 6]], 15, at('low'), at('zero')),
  room('cellar', 'wine', 'Cave', [3, 4]), room('cellar', 'boiler', 'Chaufferie', [8, 3]),

  slab('ground', 'ground-floor', box(-0.3, -0.3, 11.7, 7.7), at('zero'), box(10.4, 2, 11.4, 6)),
  ...around('ground', 'ground', [0, 0, 11.4, 7.4], at('zero'), at('high', -0.26)),
  partition('ground', 'ground-light', [6.5, 0], [6.5, 7.4], at('zero'), at('high', -0.26)),
  opening('ground', 'P0', 'ground-south', 'door', 7.6, 1, 0, 2.15, { leaf: { hinge: 'start', side: 'left' } }),
  opening('ground', 'B0', 'ground-south', 'glazed', 1, 4, 0, 2.3, { mullions: [given(1), given(3)] }),
  opening('ground', 'F0', 'ground-north', 'window', 1.5, 1.2, 0.9, 1.25), opening('ground', 'F1', 'ground-west', 'window', 2, 2, 0.9, 1.25, { panels: 2 }),
  opening('ground', 'P1', 'ground-light', 'door', 2, 0.9, 0, 2.05),
  stair('ground', 'E0', [[7.2, 6.9], [9.4, 6.9], [9.4, 4.2]], 16, at('zero'), at('high')),
  element('ground', 'railing', 'ramp', { name: 'Rampe', path: path([7.2, 6.45], [8.95, 6.45], [8.95, 4.2]), base: at('zero'), height: given(0.9), style: 'bars', stair: 'E0' }),
  room('ground', 'living', 'Séjour', [3, 3.5]), room('ground', 'hall', 'Entrée', [8, 2]),

  slab('first', 'first-floor', box(-0.3, -0.3, 11.7, 7.7), at('high'), box(7.2, 4.2, 9.85, 7.4)),
  ...around('first', 'first', [0, 0, 11.4, 7.4], at('high'), at('high', 2.7)),
  partition('first', 'first-light', [5.5, 0], [5.5, 7.4], at('high'), at('high', 2.5)),
  opening('first', 'F2', 'first-south', 'window', 1.5, 1.2, 0.9, 1.25), opening('first', 'F3', 'first-south', 'window', 7.5, 1.2, 0.9, 1.25),
  opening('first', 'F4', 'first-west', 'window', 3, 1.2, 0.9, 1.25), opening('first', 'P2', 'first-light', 'door', 2.5, 0.9, 0, 2.05),
  room('first', 'bedroom', 'Chambre', [2.5, 3.5]), room('first', 'landing', 'Palier', [8, 2]),
  element('first', 'roof', 'roof', {
    name: 'Toit', outline: box(-0.3, -0.3, 11.7, 7.7), holes: [], assembly: 'cover', top: at('high', 2.7),
    slopes: { 0: given(35), 1: given(35), 2: given(35), 3: given(35) },
    sides: { 0: { overhang: given(0.4) }, 1: { overhang: given(0.4) }, 2: { overhang: given(0.4) }, 3: { overhang: given(0.4) } },
  }),

  add('sections', { id: 'AA', name: 'Coupe AA', from: [8.2, -6], to: [8.2, 14] }), add('sections', { id: 'BB', name: 'Coupe BB', from: [-4, 3.5], to: [15, 3.5] }),
  choose('ground', {
    outline: box(-12, -10, 24, 18), digs: [],
    marks: [
      { id: 'street', name: 'Rue', kind: 'line', path: path([-12, -10], [24, -10]), height: { above: 'zero', value: given(-0.8) } },
      { id: 'garden', name: 'Jardin', kind: 'line', path: path([-12, 18], [24, 18]), height: { above: 'zero', value: given(0.4) } },
    ],
  }),
  ...more,
])

/** Where the two halves meet on the outer walls. */
const facade = { south: [5.9, 0], north: [5.9, 8] } satisfies Record<string, Point>

/**
 * Two halves of 6.20 and 6.40 m by 8.60 m, walls included, half a storey apart. West: 0.00 and +2.80 under a flat roof at +5.60. East: a garage at
 * −1.40, then +1.40 under a flat roof at +4.20. Each flight climbs 1.40 m in 8 risers, and a duct stands beside them.
 */
export const halfLevels = (...more: Command[]): Project => after(emptyProject('halves', 'Maison à demi-niveaux'), [
  level('low', 'Garage', -1.4), level('zero', 'RDC', 0), level('half', 'Salon', 1.4), level('high', 'Chambres', 2.8), level('top', 'Toit', 5.6),
  storey('garage', 'Garage', -1, 'low'), storey('ground', 'RDC', 0, 'zero'), storey('salon', 'Salon', 0, 'half'), storey('first', 'Chambres', 1, 'high'),
  ...shared, signed('Maison à demi-niveaux'),
  slab('garage', 'garage-floor', box(5.9, -0.3, 12.3, 8.3), at('low')),
  ...around('garage', 'garage', [6.2, 0, 12, 8], at('low'), at('half', -0.26)),
  opening('garage', 'P-1', 'garage-east', 'door', 1, 2.6, 0, 2.1, { leaf: { hinge: 'start', side: 'left', double: true } }),
  opening('garage', 'V-1', 'garage-west', 'void', 6.5, 0.9, 1.4, 1.1),
  stair('garage', 'E-1', [[8, 1.05], [6.2, 1.05]], 8, at('low'), at('zero')),
  room('garage', 'cars', 'Garage', [9.5, 5]),

  slab('ground', 'ground-floor', box(-0.3, -0.3, 5.9, 8.3), at('zero')),
  wall('ground', 'ground-south', [0, 0], facade.south, at('zero'), at('high', -0.26)), wall('ground', 'ground-north', facade.north, [0, 8], at('zero'), at('high', -0.26)),
  wall('ground', 'ground-west', [0, 8], [0, 0], at('zero'), at('high', -0.26)),
  opening('ground', 'P0', 'ground-south', 'door', 4.2, 1, 0, 2.1, { leaf: { hinge: 'end', side: 'left' } }),
  opening('ground', 'B0', 'ground-west', 'glazed', 2, 3.6, 0, 2.2, { panels: 3 }), opening('ground', 'F0', 'ground-north', 'window', 2, 1.4, 1, 1.1),
  stair('ground', 'E0', [[4, 2.6], [5.9, 2.6]], 8, at('zero'), at('half')),
  element('ground', 'railing', 'ramp', { name: 'Rampe', path: path([4, 3.05], [5.9, 3.05]), base: at('zero'), height: given(0.9), style: 'bars', stair: 'E0' }),
  room('ground', 'kitchen', 'Cuisine', [2.5, 5.5]),

  slab('salon', 'salon-floor', box(5.9, -0.3, 12.3, 8.3), at('half'), box(6.2, 0.6, 8, 1.5)),
  wall('salon', 'salon-south', facade.south, [12, 0], at('half'), at('half', 2.54)), wall('salon', 'salon-east', [12, 0], [12, 8], at('half'), at('half', 2.54)),
  wall('salon', 'salon-north', [12, 8], facade.north, at('half'), at('half', 2.54)),
  opening('salon', 'B1', 'salon-south', 'glazed', 1.8, 3, 0, 2.2, { mullions: [given(1)] }), opening('salon', 'F1', 'salon-east', 'window', 3, 2, 0.8, 1.3, { panels: 2 }),
  stair('salon', 'E1', [[7.9, 6.6], [5.9, 6.6]], 8, at('half'), at('high')),
  room('salon', 'salon-room', 'Salon', [9.5, 4]),
  element('salon', 'roof', 'salon-roof', { name: 'Toit du salon', outline: box(5.9, -0.3, 12.3, 8.3), holes: [], assembly: 'floor', top: at('high', 1.4), slopes: {} }),

  slab('first', 'first-floor', box(-0.3, -0.3, 5.9, 8.3), at('high')),
  wall('first', 'first-south', [0, 0], [5.9, 0], at('high'), at('top', -0.26)), wall('first', 'first-east', [5.9, 0], [5.9, 8], at('high'), at('top', -0.26), { line: 'right' }),
  wall('first', 'first-north', [5.9, 8], [0, 8], at('high'), at('top', -0.26)), wall('first', 'first-west', [0, 8], [0, 0], at('high'), at('top', -0.26)),
  opening('first', 'F2', 'first-south', 'window', 2, 1.4, 0.9, 1.3), opening('first', 'F3', 'first-west', 'window', 3, 1.4, 0.9, 1.3),
  opening('first', 'V1', 'first-east', 'void', 6.1, 1, 0, 2.1),
  partition('first', 'first-light', [0, 4], [5.6, 4], at('high'), at('top', -0.26)), opening('first', 'P2', 'first-light', 'door', 4.2, 0.9, 0, 2.05),
  partition('first', 'duct-south', [0, 7], [0.8, 7], at('high'), at('top', -0.26)), partition('first', 'duct-east', [0.8, 7], [0.8, 8], at('high'), at('top', -0.26)),
  room('first', 'bedroom', 'Chambre', [2.5, 2]), room('first', 'office', 'Bureau', [3, 6]), room('first', 'duct', 'Gaine', [0.4, 7.5], 'void'),
  element('first', 'roof', 'first-roof', { name: 'Toit des chambres', outline: box(-0.3, -0.3, 5.9, 8.3), holes: [], assembly: 'floor', top: at('top'), slopes: {} }),

  add('sections', { id: 'AA', name: 'Coupe AA', from: [-4, 2.6], to: [16, 2.6] }),
  choose('groundLevel', given(-0.15)),
  ...more,
])
