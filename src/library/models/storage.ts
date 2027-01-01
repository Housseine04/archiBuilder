import type { LibraryPiece } from '../types'
import { block, open } from '../lines'
import { move } from '../mesh'
import { model, piece, type Variant } from '../model'
import { palette } from '../palette'
import { box, corners, cylinder, soft, turned } from '../solids'

// ---------------------------------------------------------------- wardrobe

const WARDROBE = { depth: 0.6, height: 2.2, plinth: 0.07, door: 0.022, gap: 0.004 }

/** Hinged doors have a handle. Sliding doors run in front of each other and have an edge to hold. */
function closet(id: string, name: string, width: number, doors: number, sliding = false): Variant {
  const { depth, height, plinth, door, gap } = WARDROBE
  const leaf = width / doors
  const places = Array.from({ length: doors }, (_, i) => (i + 0.5) * leaf - width / 2)
  const front = -depth / 2
  const forward = (i: number) => front + door / 2 + (sliding && i % 2 ? door + 0.004 : 0.012)
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.lacquer, true,
        move(box(width, depth - 0.065, 0.03, height - 0.03), 0, 0.0325),
        ...[-1, 1].map((side) => move(box(0.02, depth - 0.065, height - 0.03), side * (width / 2 - 0.01), 0.0325)),
        move(box(width - 0.04, 0.008, height - 0.03), 0, depth / 2 - 0.004),
        ...places.map((x, i) => move(soft(leaf - gap, door, height - plinth - gap, { z: plinth, edge: 0.003 }), x, forward(i)))),
      piece(palette.graphite, false,
        move(box(width - 0.04, depth - 0.1, height - 0.03), 0, 0.04),
        ...places.map((x, i) => {
          const side = sliding || i % 2 ? -1 : 1
          return move(box(0.012, 0.012, sliding ? height - plinth - 0.1 : 0.42, sliding ? plinth + 0.05 : 0.86), x + side * (leaf / 2 - (sliding ? 0.012 : 0.045)), forward(i) - door / 2 - 0.004)
        })),
    ],
    symbol: () => [
      block(0, 0, width, depth),
      open([-width / 2, front + 0.05], [width / 2, front + 0.05]),
      open([0.04 - width / 2, 0.02], [width / 2 - 0.04, 0.02]),
      // Hangers, never quite straight.
      ...Array.from({ length: Math.floor((width - 0.16) / 0.1) + 1 }, (_, i) => {
        const x = 0.08 - width / 2 + i * 0.1
        const lean = [0.018, -0.012, 0.03, 0.004, -0.02][i % 5]!
        return open([x - lean, -0.19], [x + lean, 0.23])
      }),
    ],
  }
}

// ---------------------------------------------------------------- cupboard

const CUPBOARD = { depth: 0.6, height: 2.5, frame: 0.04, door: 0.022 }

/** A closet that fills a recess: a frame around doors that are flush with it, half for clothes that hang and half with shelves. */
function recess(id: string, name: string, width: number, doors: number, sliding = false): Variant {
  const { depth, height, frame, door } = CUPBOARD
  const [front, back] = [-depth / 2, depth / 2]
  const inside = width - 2 * frame
  // Sliding doors pass in front of each other, and the others leave a thin gap.
  const leaf = sliding ? (inside + 0.05 * (doors - 1)) / doors : inside / doors
  const places = Array.from({ length: doors }, (_, i) => -inside / 2 + leaf / 2 + i * (sliding ? leaf - 0.05 : leaf))
  const lineOf = (i: number) => front + door / 2 + (!sliding ? 0.018 : i % 2 ? door + 0.008 : 0.004)
  const half = doors > 2 ? places[0]! + leaf / 2 : 0
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.lacquer, true,
        ...[-1, 1].map((side) => move(box(frame, depth, height), side * (width - frame) / 2, 0)),
        move(box(inside, depth, frame, height - frame), 0, 0),
        move(box(inside, 0.01, height - frame), 0, back - 0.005),
        ...places.map((x, i) => move(soft(leaf - (sliding ? 0 : 0.004), door, height - frame - 0.016, { z: 0.008, edge: 0.003 }), x, lineOf(i)))),
      piece(palette.graphite, false,
        move(box(inside, depth - 0.08, height - frame), 0, 0.03),
        ...places.map((x, i) => {
          const side = i % 2 ? -1 : 1
          return sliding ? move(box(0.03, 0.006, 0.2, 0.95), x + side * (leaf / 2 - 0.05), lineOf(i) - door / 2)
            : move(box(0.012, 0.02, 0.42, 0.86), x + side * (leaf / 2 - 0.045), lineOf(i) - door / 2 - 0.006)
        })),
    ],
    symbol: () => [
      block(0, 0, width, depth),
      ...(sliding ? places.map((x, i) => block(x, front + 0.03 + (i % 2 ? 0.03 : 0), leaf, 0.03)) : [open([-width / 2, front + 0.03], [width / 2, front + 0.03]), ...places.slice(1).map((x) => open([x - leaf / 2, front], [x - leaf / 2, front + 0.03]))]),
      open([half, front + 0.09], [half, back]),
      // Clothes on one side, and the edge of the shelves on the other.
      open([0.04 - width / 2, 0.03], [half - 0.04, 0.03]),
      ...Array.from({ length: Math.floor((half + width / 2 - 0.12) / 0.1) + 1 }, (_, i) => {
        const x = 0.06 - width / 2 + i * 0.1
        const lean = [0.014, -0.02, 0.006, 0.026, -0.008][i % 5]!
        return open([x - lean, -0.17], [x + lean, 0.23])
      }),
      open([half, -0.1], [width / 2, -0.1]),
    ],
  }
}

// ---------------------------------------------------------------- shelf

const BOOKS = [palette.bedding, palette.clay, palette.graphite, palette.sage]

/** Rows of books and a few objects. Widths, heights and gaps come from a short list, so that every shelf looks lived in. */
function bookcase(id: string, name: string, width: number, height: number, bays: number): Variant {
  const [depth, board, plinth] = [0.34, 0.022, 0.06]
  const levels = Math.round((height - plinth) / 0.36)
  const step = (height - plinth - board) / levels
  const bay = (width - board) / bays
  const contents = (): LibraryPiece[] => {
    const books = BOOKS.map(() => [] as ReturnType<typeof box>[])
    const vases: ReturnType<typeof box>[] = []
    for (let level = 0; level < levels; level++) {
      for (let column = 0; column < bays; column++) {
        const turnOf = (level * 5 + column * 3) % 7
        const z = plinth + board + level * step
        const left = -width / 2 + board + column * bay
        if (turnOf === 3) {
          vases.push(move(turned([[0.045, 0], [0.066, 0.035], [0.074, 0.08], [0.062, 0.125], [0.036, 0.165], [0.026, 0.195], [0.033, 0.215]], 16), left + bay * 0.62, 0, z))
          continue
        }
        const from = turnOf % 2 ? 0.02 : bay * 0.3
        const until = turnOf % 2 ? bay * (0.55 + turnOf * 0.03) : bay - board - 0.02
        for (let x = from, i = turnOf; x < until; i++) {
          const thick = [0.05, 0.032, 0.066, 0.04, 0.058][i % 5]!
          if (x + thick > until) break
          const tall = [0.25, 0.22, 0.28, 0.235, 0.2, 0.265][(i * 5 + level) % 6]!
          books[(i * 3 + level) % BOOKS.length]!.push(move(box(thick - 0.003, 0.17 + (i % 3) * 0.018, tall), left + x + thick / 2, 0.02, z))
          x += thick
        }
      }
    }
    return [
      ...books.flatMap((meshes, i) => (meshes.length ? [piece(BOOKS[i]!, false, ...meshes)] : [])),
      ...(vases.length ? [piece(palette.ceramic, false, ...vases)] : []),
    ]
  }
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.oak, true,
        ...Array.from({ length: bays + 1 }, (_, i) => move(box(board, depth, height), -width / 2 + board / 2 + i * bay, 0)),
        ...Array.from({ length: levels + 1 }, (_, i) => move(box(width - 2 * board, depth - 0.01, board), 0, 0.004, plinth + i * step)),
        move(box(width - 2 * board, 0.008, height - plinth), 0, depth / 2 - 0.006, plinth)),
      ...contents(),
    ],
    symbol: () => [
      block(0, 0, width, depth),
      ...Array.from({ length: bays }, (_, i) => {
        const [left, right] = [(i / bays - 0.5) * width, ((i + 1) / bays - 0.5) * width]
        return open([left, depth / 2], [left, -depth / 2], [right, depth / 2])
      }),
    ],
  }
}

// ---------------------------------------------------------------- desk

function table(id: string, name: string, width: number, depth: number): Variant {
  const [height, drawers] = [0.75, 0.4]
  const x = width / 2 - 0.06 - drawers / 2
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.oak, true, soft(width, depth, 0.03, { z: height - 0.03, corner: 0.02, edge: 0.007 })),
      piece(palette.lacquer, false,
        move(box(drawers, depth - 0.14, 0.4), x, 0.02, height - 0.45),
        ...[0, 1, 2].map((i) => move(soft(drawers - 0.004, 0.02, 0.129, { edge: 0.003 }), x, 0.08 - depth / 2, height - 0.45 + i * 0.133))),
      piece(palette.black, false,
        ...corners(width / 2 - 0.05, depth / 2 - 0.06, (x, y) => move(box(0.03, 0.03, height - 0.03), x, y)),
        ...[-1, 1].map((side) => move(box(0.03, depth - 0.12, 0.03), side * (width / 2 - 0.05), 0, height - 0.06)),
        move(box(width - 0.1, 0.03, 0.03), 0, depth / 2 - 0.06, height - 0.06),
        ...[0, 1, 2].map((i) => move(cylinder(0.009, 0.014, 8), x, 0.066 - depth / 2, height - 0.39 + i * 0.133))),
    ],
    symbol: () => [
      block(0, 0, width, depth, 0.02),
      open([x - drawers / 2, -depth / 2], [x - drawers / 2, depth / 2]),
    ],
  }
}

export const wardrobe = model('wardrobe', 'Armoire', 'Chambre', [
  closet('two', 'Deux portes, 1,20 m', 1.2, 2),
  closet('three', 'Trois portes, 1,80 m', 1.8, 3),
  closet('sliding', 'Portes coulissantes, 2,40 m', 2.4, 3, true),
])

export const cupboard = model('cupboard', 'Placard', 'Chambre', [
  recess('two', 'Deux portes, 1,20 m', 1.2, 2),
  recess('sliding', 'Portes coulissantes, 1,80 m', 1.8, 2, true),
  recess('sliding-wide', 'Portes coulissantes, 2,70 m', 2.7, 3, true),
])

export const shelf = model('shelf', 'Bibliothèque', 'Séjour', [
  bookcase('tall', 'Haute, 0,90 m', 0.9, 2.02, 1),
  bookcase('wide', 'Haute, 1,80 m', 1.8, 2.02, 2),
  bookcase('low', 'Basse, 1,60 m', 1.6, 0.82, 2),
])

export const desk = model('desk', 'Bureau', 'Bureau', [
  table('usual', '1,40 × 0,70 m', 1.4, 0.7),
  table('large', '1,80 × 0,80 m', 1.8, 0.8),
  table('small', '1,10 × 0,60 m', 1.1, 0.6),
])
