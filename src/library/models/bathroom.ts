import type { LibraryPiece } from '../types'
import { block, closed, cross, open, oval } from '../lines'
import { loft, mirror, move, type Mesh, type Spot } from '../mesh'
import { model, piece, type Line, type Size, type Variant } from '../model'
import { palette } from '../palette'
import { bar, box, cylinder, ellipse, rectangle, soft } from '../solids'
import { tap } from './kitchen'

// ---------------------------------------------------------------- washbasin

/** A basin that sits on its cabinet: straight outside, rounded inside. */
function bowl(width: number, depth: number, z: number, height: number): Mesh {
  const outer = (inset: number, level: number) => rectangle(width - 2 * inset, depth - 2 * inset, level, 0.025, 3)
  const inner = (inset: number, level: number) => rectangle(width - 2 * inset, depth - 2 * inset, level, 0.07, 3)
  return loft([outer(0.004, z), outer(0, z + 0.004), outer(0, z + height - 0.004), outer(0.004, z + height), inner(0.02, z + height), inner(0.03, z + height - 0.05), inner(0.09, z + 0.02)])
}

function washbasin(id: string, name: string, width: number, depth: number, bowls: number): Variant {
  const [low, top, total] = [0.42, 0.8, 1.06]
  const each = width / bowls
  const places = Array.from({ length: bowls }, (_, i) => (i + 0.5) * each - width / 2)
  const small = width < 0.5
  const [bowlWidth, bowlDepth] = [bowls > 1 ? 0.5 : width, bowls > 1 ? 0.36 : depth - 0.1]
  const y = bowls > 1 ? -0.02 : -0.05
  const at = depth / 2 - 0.05
  return {
    id, name, size: [width, depth, total],
    pieces: () => [
      piece(palette.oak, true,
        ...places.flatMap((x) => [0, 1].map((i) => move(soft(each - 0.004, 0.018, (top - low) / 2 - 0.004, { z: low + i * (top - low) / 2, edge: 0.003 }), x, 0.009 - depth / 2))),
        ...[-1, 1].map((side) => move(box(0.016, depth - 0.022, top - low, low), side * (width / 2 - 0.008), 0.011)),
        move(box(width - 0.032, depth - 0.04, 0.016, low), 0, 0.02)),
      piece(palette.graphite, false, move(box(width - 0.032, depth - 0.026, top - low - 0.016, low + 0.016), 0, 0.013)),
      piece(palette.ceramic, false, soft(width, depth, 0.02, { z: top, edge: 0.003 }), ...places.map((x) => move(bowl(bowlWidth, bowlDepth, top + 0.02, 0.1), x, y))),
      piece(palette.black, false, ...places.map((x) => move(tap(total - top - 0.02, small ? 0.1 : 0.14, top + 0.02, 0.01), x, at)), ...places.map((x) => move(cylinder(0.022, 0.004, 12, top + 0.039), x, y))),
    ],
    symbol: () => [
      block(0, 0, width, depth, 0.01),
      ...places.flatMap((x) => [block(x, y, bowlWidth - 0.05, bowlDepth - 0.05, 0.07), oval(x, y, 0.045), oval(x, at, 0.035), open([x, at], [x, at - (small ? 0.1 : 0.14)])]),
    ],
  }
}

// ---------------------------------------------------------------- bathtub

/** The tap is at the end towards +x. */
const built = (id: string, name: string, width: number, depth: number): Variant => ({
  id, name, size: [width, depth, 0.66],
  pieces: () => {
    const height = 0.57
    const [drain, tap] = [width / 2 - 0.33, width / 2 - 0.05]
    const outer = (inset: number, z: number) => rectangle(width - 2 * inset, depth - 2 * inset, z, 0.02, 4)
    // The slope to lean on is at the end opposite the tap.
    const inner = (inset: number, slope: number, z: number, radius: number) =>
      rectangle(width - 2 * inset - slope, depth - 2 * inset, z, radius, 4).map(([x, y, z]): Spot => [x + slope / 2, y, z])
    return [
      piece(palette.ceramic, true, loft([
        outer(0.02, 0), outer(0.02, height - 0.045), outer(0, height - 0.04), outer(0, height - 0.006), outer(0.006, height),
        inner(0.055, 0, height, 0.13), inner(0.062, 0.02, height - 0.02, 0.13), inner(0.1, 0.16, 0.2, 0.12), inner(0.15, 0.22, 0.14, 0.1),
      ])),
      piece(palette.steel, false,
        move(cylinder(0.03, 0.006, 12, 0.14), drain, 0),
        bar([[tap, 0, height], [tap, 0, height + 0.075], [tap - 0.14, 0, height + 0.075]], 0.012, 12),
        ...[-0.09, 0.09].map((y) => move(cylinder(0.018, 0.05, 12, height), tap, y))),
    ]
  },
  symbol: () => {
    const [drain, tap] = [width / 2 - 0.33, width / 2 - 0.05]
    return [
      block(0, 0, width, depth, 0.02), block(0, 0, width - 0.13, depth - 0.13, 0.14), oval(drain, 0, 0.06),
      open([tap, 0], [tap - 0.12, 0]), oval(tap, 0.09, 0.03), oval(tap, -0.09, 0.03),
    ]
  },
})

const freestanding: Variant = {
  id: 'free', name: 'Îlot ovale, 1,70 × 0,78 m', size: [1.7, 0.78, 0.6],
  pieces: () => {
    const ring = (inset: number, z: number) => ellipse(1.7 - 2 * inset, 0.78 - 2 * inset, z, 36)
    return [
      piece(palette.ceramic, true, loft([
        ring(0.13, 0), ring(0.115, 0.03), ring(0.05, 0.32), ring(0, 0.585), ring(0.004, 0.6),
        ring(0.022, 0.6), ring(0.028, 0.585), ring(0.075, 0.32), ring(0.13, 0.17), ring(0.24, 0.13),
      ])),
      piece(palette.steel, false, cylinder(0.03, 0.006, 12, 0.13)),
    ]
  },
  symbol: () => [oval(0, 0, 1.7, 0.78), oval(0, 0, 1.6, 0.68), oval(0, 0, 0.06)],
}

// ---------------------------------------------------------------- shower

/** A black frame drawn around the pane. The glass itself is left out: clear glass is not visible at this scale. */
function screen(length: number, height: number, posts: number): Mesh[] {
  const [bar, z] = [0.02, 0.04]
  return [
    box(length, bar, bar, z), box(length, bar, bar, height - bar), box(length, bar * 0.6, bar * 0.6, z + (height - z) / 2),
    ...Array.from({ length: posts }, (_, i) => move(box(bar, bar, height - z, z), -length / 2 + bar / 2 + (i * (length - bar)) / (posts - 1), 0)),
  ]
}

function shower(id: string, name: string, width: number, depth: number, side: 1 | -1): Variant {
  const height = 2.05
  const place = (mesh: Mesh) => (side === 1 ? mesh : mirror(mesh))
  const upright = (mesh: Mesh, x: number, y: number) => move({ ...mesh, positions: mesh.positions.map((_, i, p) => (i % 3 === 0 ? -p[i + 1]! : i % 3 === 1 ? p[i - 1]! : p[i]!)) }, x, y)
  return {
    id, name, size: [width, depth, height],
    pieces: () => {
      const ring = (inset: number, z: number) => rectangle(width - 2 * inset, depth - 2 * inset, z)
      return [
        piece(palette.ceramic, true, loft([ring(0, 0), ring(0, 0.035), ring(0.004, 0.04), ring(0.035, 0.04), ring(0.045, 0.03)])),
        piece(palette.black, false, ...[
          ...screen(depth, height, 3).map((mesh) => upright(mesh, width / 2 - 0.01, 0)),
          bar([[0, depth / 2 - 0.03, 0.95], [0, depth / 2 - 0.03, height - 0.03], [0, depth / 2 - 0.33, height - 0.03], [0, depth / 2 - 0.33, height - 0.06]], 0.01, 6),
          move(cylinder(0.125, 0.012, 20, height - 0.075), 0, depth / 2 - 0.33),
          move(box(0.28, 0.035, 0.035, 1.05), 0, depth / 2 - 0.03),
        ].map(place)),
        piece(palette.steel, false, move(box(width - 0.3, 0.05, 0.004, 0.03), 0, depth / 2 - 0.12)),
      ]
    },
    symbol: () => [
      block(0, 0, width, depth), ...cross(0, 0, width, depth), oval(0, 0, 0.09),
      block(side * (width / 2 - 0.02), 0, 0.03, depth),
    ],
  }
}

// ---------------------------------------------------------------- wc

const WC = { width: 0.37, depth: 0.68 }
const CASING = 0.18

/** Straight at the back, round at the front. `back` and `front` are positions on the depth. */
function pan(width: number, back: number, front: number, z: number): Spot[] {
  const round = Math.min(0.24, (back - front) * 0.6)
  const straight = front + round
  return [
    ...Array.from({ length: 13 }, (_, i): Spot => {
      const angle = Math.PI + (Math.PI * i) / 12
      return [(width / 2) * Math.cos(angle), straight + round * Math.sin(angle), z]
    }),
    [width / 2, back - 0.03, z], [width / 2 - 0.03, back, z], [0.03 - width / 2, back, z], [-width / 2, back - 0.03, z],
  ]
}

const seat = (back: number, front: number): Mesh =>
  loft([pan(0.355, back, front + 0.006, 0.4), pan(0.365, back, front, 0.41), pan(0.365, back, front, 0.432), pan(0.345, back - 0.008, front + 0.01, 0.44)])

function toilet(id: string, name: string, size: Size, pieces: (back: number, front: number) => LibraryPiece[], symbol: (back: number, front: number) => Line[]): Variant {
  return { id, name, size, pieces: () => pieces(size[1] / 2, -size[1] / 2), symbol: () => symbol(size[1] / 2, -size[1] / 2) }
}

const flat = (ring: Spot[]): Line => closed(...ring.map(([x, y]) => [x, y] as const))

const standing = toilet('standing', 'À poser', [WC.width, WC.depth, 0.81], (back, front) => [
  piece(palette.ceramic, true,
    loft([pan(0.24, back - 0.02, front + 0.13, 0), pan(0.25, back - 0.015, front + 0.12, 0.05), pan(0.31, back - 0.01, front + 0.05, 0.26), pan(0.36, back - 0.01, front + 0.004, 0.37), pan(0.36, back - 0.01, front + 0.004, 0.4)]),
    seat(back - 0.18, front),
    move(soft(WC.width, 0.165, 0.38, { z: 0.4, corner: 0.03, edge: 0.012, steps: 3 }), 0, back - 0.0825),
    move(soft(WC.width - 0.01, 0.16, 0.02, { z: 0.782, corner: 0.03, edge: 0.006, steps: 3 }), 0, back - 0.0825)),
  piece(palette.steel, false, move(cylinder(0.022, 0.006, 14, 0.802), 0, back - 0.0825)),
], (back, front) => [
  block(0, back - 0.0825, WC.width, 0.165, 0.03),
  flat(pan(0.365, back - 0.165, front, 0)),
  flat(pan(0.25, back - 0.24, front + 0.06, 0)),
  oval(0, back - 0.0825, 0.045),
])

const hung = toilet('hung', 'Suspendu, avec habillage', [0.5, 0.72, 1.12], (back, front) => [
  piece(palette.ceramic, true,
    loft([pan(0.22, back - CASING, front + 0.17, 0.12), pan(0.3, back - CASING, front + 0.07, 0.22), pan(0.36, back - CASING, front + 0.004, 0.35), pan(0.36, back - CASING, front + 0.004, 0.4)]),
    seat(back - CASING - 0.04, front)),
  piece(palette.lacquer, false, move(box(0.5, CASING, 1.1), 0, back - CASING / 2)),
  piece(palette.oak, false, move(soft(0.5, CASING, 0.02, { z: 1.1, edge: 0.004 }), 0, back - CASING / 2)),
  piece(palette.steel, false, move(soft(0.24, 0.008, 0.16, { z: 0.88, edge: 0.003 }), 0, back - CASING - 0.004)),
], (back, front) => [
  block(0, back - CASING / 2, 0.5, CASING),
  flat(pan(0.365, back - CASING, front, 0)),
  flat(pan(0.25, back - CASING - 0.09, front + 0.06, 0)),
])

export const bathroom = [
  model('sink', 'Lavabo', 'Bains', [
    washbasin('usual', 'Meuble de 0,60 m', 0.6, 0.46, 1),
    washbasin('double', 'Double vasque, 1,20 m', 1.2, 0.48, 2),
    washbasin('small', 'Lave-mains, 0,40 m', 0.4, 0.28, 1),
  ]),
  model('bathtub', 'Baignoire', 'Bains', [
    built('built', 'Encastrée, 1,60 × 0,75 m', 1.6, 0.75),
    built('built-long', 'Encastrée, 1,70 × 0,75 m', 1.7, 0.75),
    freestanding,
  ]),
  model('shower', 'Douche', 'Bains', [
    shower('right', '0,90 × 0,90 m, paroi à droite', 0.9, 0.9, 1),
    shower('left', '0,90 × 0,90 m, paroi à gauche', 0.9, 0.9, -1),
    shower('wide-right', '1,20 × 0,90 m, paroi à droite', 1.2, 0.9, 1),
    shower('wide-left', '1,20 × 0,90 m, paroi à gauche', 1.2, 0.9, -1),
  ]),
  model('wc', 'WC', 'Bains', [standing, hung]),
]
