import type { Command, Ground, Height, Id, Path, Point, Project } from '../src/project'
import { above, at, box, build, given, held, levels, open, point, slab, walls } from './ground-building'

const add = (to: string, entry: unknown) => ({ do: 'add', to, entry }) as Command
const element = (entry: unknown) => add('elements', entry)

const door = (id: Id, wall: Id, storey: Id, position: number, width = 1): Command => element({
  id, type: 'opening', storey, wall, kind: 'void', position: given(position), width: given(width), sill: given(0.2), height: given(2.2),
})
const stair = (id: Id, storey: Id, points: Point[], risers: number, from: Height, to: Height): Command => element({
  id, type: 'stair', storey, path: { points }, width: given(0.9), risers: given(risers), from, to, thickness: given(0.15),
})
const room = (id: Id, storey: Id, place: Point): Command => element({ id, type: 'room', storey, name: id, at: place, use: 'interior' })
const holed = (command: Command, ...holes: Path[]): Command =>
  (command.do === 'add' ? { ...command, entry: { ...command.entry, holes } } as Command : command)

export const landOf = (ground: Ground | undefined, level?: number): Command[] => [
  ...(ground ? [{ do: 'settings', field: ['ground'], to: ground } as Command] : []),
  ...(level === undefined ? [] : [{ do: 'settings', field: ['groundLevel'], to: given(level) } as Command]),
]

/** In front of the cellar door, 5 m by 3 m, with retaining walls of 0,20 m. */
export const yard: Ground['digs'][number] = { id: 'yard', name: 'Cour', kind: 'well', outline: box(2, 8, 7, 11), bottom: at('below'), sides: [open, held(0.2), held(0.2), held(0.2)] }

/** A plot of 40 m by 40 m. */
export const ground = (height: number, digs: Ground['digs'] = [yard]): Ground => ({ outline: box(-16, -16, 24, 24), marks: [point('p', [-10, -10], above(height))], digs })

/**
 * West, 8 m by 8 m: a cellar at −3,00, a ground floor at 0,00 with an entrance from the south at x = 6 to 7, and over its north part a
 * mezzanine at +2,60. East, 6 m by 8 m: half a storey higher, at +1,40. The roof is at +5,50. Each floor is reached by a stair from the
 * ground floor.
 */
export const halves: Command[] = [
  ...levels,
  ...([['half', 1.4], ['gallery', 2.6], ['roof', 5.5]] as const).map(([id, height]) => add('levels', { id, name: id, elevation: given(height) })),
  add('storeys', { id: 'east', name: 'Demi-niveau', order: 0, level: 'half' }),
  add('storeys', { id: 'mezzanine', name: 'Mezzanine', order: 1, level: 'gallery' }),
  ...walls('c', 'cellar', box(0, 0, 8, 8), at('below', -0.2), at('zero', -0.2)),
  slab('cf', 'cellar', box(0, 0, 8, 8), at('below')),
  ...walls('g', 'ground', box(0, 0, 8, 8), at('zero', -0.2), at('roof', -0.2)),
  holed(slab('gf', 'ground', box(0, 0, 8, 8), at('zero')), box(1, 0.5, 5.5, 1.5)),
  ...walls('e', 'east', box(8, 0, 14, 8), at('zero', -0.8), at('roof', -0.2)).slice(0, 3),
  holed(slab('ef', 'east', box(8, 0, 14, 8), at('half')), box(8, 5.6, 10, 6.6)),
  slab('mf', 'mezzanine', box(0.3, 5, 7.7, 7.7), at('gallery')),
  slab('r', 'mezzanine', box(0, 0, 14, 8), at('roof'), 'roof'),
  stair('down', 'cellar', [[1, 1], [5.5, 1]], 18, at('below'), at('zero')),
  stair('across', 'ground', [[8, 6.1], [10, 6.1]], 8, at('zero'), at('half')),
  stair('up', 'ground', [[6.5, 2], [6.5, 5]], 15, at('zero'), at('gallery')),
  door('entrance', 'g0', 'ground', 6),
  door('between', 'g1', 'ground', 5.6),
  door('garden', 'c2', 'cellar', 3),
  room('cave', 'cellar', [6, 4]), room('living', 'ground', [3, 3]), room('bedroom', 'east', [12, 3]), room('study', 'mezzanine', [3, 6.5]),
  element({ id: 'edge', type: 'limit', storey: 'mezzanine', path: { points: [[0.3, 5], [7.7, 5], [7.7, 7.7], [0.3, 7.7], [0.3, 5]] } }),
]

/** The entrance is 0,30 m above the land. */
export const halvesIn = (land = ground(-0.3)): Project => build([...halves, ...landOf(land)])
