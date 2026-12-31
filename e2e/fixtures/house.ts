import type { Id } from '../../src/core/types'
import type { Piece, Shape } from '../../src/shapes/types'
import type { Scene } from '../../src/view/types'

/**
 * An invented house made of boxes, to try the viewer without the rest of the app. Inside it is 9.6 m by 4.6 m:
 *
 *   y 5 ┌──────────┬────────────────┐
 *       │          │  ░░ stair ░░░→ │   16 steps of 3.00 / 16 = 0.1875 m, 0.25 m deep, from x = 5 to x = 9
 *       │  salon   door    atelier  │   the door is a closed leaf 0.90 m wide, from y = 2.0 to 2.9
 *   y 0 └─window───┴────────────────┘
 *      x 0         4               10
 *
 * Its roof is a terrace at 3.00 m. The stair hole has no railing, nor has the east edge of the terrace.
 */

export type Corner = readonly [x: number, y: number, z: number]

export function box(role: Piece['role'], finish: Id | null, [x, y, z]: Corner, [X, Y, Z]: Corner): Piece {
  return {
    role, finish,
    positions: new Float32Array([x, y, z, X, y, z, X, Y, z, x, Y, z, x, y, Z, X, y, Z, X, Y, Z, x, Y, Z]),
    indices: new Uint32Array([0, 2, 1, 0, 3, 2, 4, 5, 6, 4, 6, 7, 0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]),
  }
}

const shape = (id: Id, type: Shape['type'], storey: Id, ...pieces: Piece[]): Shape => ({ id, type, storey, pieces, incomplete: [] })

export const STEPS = { count: 16, rise: 3 / 16, going: 0.25, from: 5 }

export function house(): Map<Id, Shape> {
  const steps = Array.from({ length: STEPS.count }, (_, i) =>
    box('step', 'oak', [STEPS.from + i * STEPS.going, 3.8, 0], [STEPS.from + (i + 1) * STEPS.going, 4.8, (i + 1) * STEPS.rise]))
  const shapes = [
    shape('floor', 'slab', 'ground', box('layer', 'oak', [0, 0, -0.2], [10, 5, 0])),
    shape('south', 'wall', 'ground',
      box('layer', 'brick', [0, 0, 0], [1, 0.2, 2.8]), box('layer', 'brick', [3, 0, 0], [10, 0.2, 2.8]),
      box('layer', 'brick', [1, 0, 0], [3, 0.2, 0.9]), box('layer', 'brick', [1, 0, 2.3], [3, 0.2, 2.8])),
    shape('window', 'opening', 'ground', box('glass', null, [1, 0.09, 0.9], [3, 0.11, 2.3])),
    shape('north', 'wall', 'ground', box('layer', 'brick', [0, 4.8, 0], [10, 5, 2.8])),
    shape('west', 'wall', 'ground', box('layer', 'brick', [0, 0.2, 0], [0.2, 4.8, 2.8])),
    shape('east', 'wall', 'ground', box('layer', 'brick', [9.8, 0.2, 0], [10, 4.8, 2.8])),
    shape('partition', 'wall', 'ground',
      box('layer', 'plaster', [4, 0.2, 0], [4.1, 2, 2.8]), box('layer', 'plaster', [4, 2.9, 0], [4.1, 4.8, 2.8]), box('layer', 'plaster', [4, 2, 2.1], [4.1, 2.9, 2.8])),
    shape('door', 'opening', 'ground', box('leaf', 'oak', [4.03, 2, 0], [4.07, 2.9, 2.1])),
    shape('stair', 'stair', 'ground', ...steps),
    shape('table', 'item', 'ground', { ...box('furniture', null, [1.5, 2.6, 0], [2.5, 3.4, 0.75]), colour: '#8a6a4a' }),
    shape('deck', 'slab', 'first',
      box('layer', 'stone', [0, 0, 2.8], [10, 3.8, 3]), box('layer', 'stone', [0, 4.8, 2.8], [10, 5, 3]),
      box('layer', 'stone', [0, 3.8, 2.8], [5, 4.8, 3]), box('layer', 'stone', [9, 3.8, 2.8], [10, 4.8, 3])),
    shape('guard', 'railing', 'first',
      box('rail', 'glass', [0, 0, 3], [10, 0.03, 4.1]), box('rail', 'steel', [0, 4.97, 3], [10, 5, 4.1]), box('rail', 'steel', [0, 0.03, 3], [0.03, 4.97, 4.1])),
  ]
  return new Map(shapes.map((one) => [one.id, one]))
}

const inside = (x: number, y: number, X: number, Y: number): Array<[number, number]> => [[x, y], [X, y], [X, Y], [x, Y]]

export const houseScene: Scene = {
  storeys: [{ id: 'ground', name: 'RDC', order: 0, elevation: 0 }, { id: 'first', name: 'R+1', order: 1, elevation: 3 }],
  finishes: [
    { id: 'brick', name: 'Brique claire', pattern: 'brick', colour: '#d9cbb3' },
    { id: 'oak', name: 'Parquet chêne', pattern: 'wood', colour: '#b98d5c' },
    { id: 'stone', name: 'Dalles de pierre', pattern: 'tiles', colour: '#b9b4a8' },
    { id: 'plaster', name: 'Plâtre blanc', pattern: 'plain', colour: '#f7f5f0' },
    { id: 'steel', name: 'Acier noir', pattern: 'metal', colour: '#2f3133' },
    { id: 'glass', name: 'Verre', pattern: 'glass', colour: '#c7dbe0' },
  ],
  rooms: [
    // 3.8 m by 4.6 m = 17.48 m².
    { id: 'salon', name: 'Salon', storey: 'ground', area: 17.48, at: [2, 1.6, 0], boundary: inside(0.2, 0.2, 4, 4.8) },
    // 5.7 m by 4.6 m = 26.22 m².
    { id: 'atelier', name: 'Atelier', storey: 'ground', area: 26.22, at: [7, 2, 0], boundary: inside(4.1, 0.2, 9.8, 4.8) },
    { id: 'terrace', name: 'Terrasse', storey: 'first', area: null, at: [3, 2, 3], boundary: inside(0.03, 0.03, 10, 4.97) },
  ],
  north: null,
  location: null,
}
