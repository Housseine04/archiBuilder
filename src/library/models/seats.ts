import type { LibraryPiece } from '../types'
import { arc, block, closed, open, oval } from '../lines'
import { loft, mirror, move, turn, type Mesh, type Spot } from '../mesh'
import { model, piece, type Line, type Size, type Variant } from '../model'
import { palette } from '../palette'
import { bar, box, corners, cylinder, leg, soft } from '../solids'
import { cushion, pillow } from './cushions'

// ---------------------------------------------------------------- sofa

const SOFA = { depth: 0.95, height: 0.82, arm: 0.17, armTop: 0.56, back: 0.2, leg: 0.11, seat: 0.27 }
const CHAISE = { width: 0.92, depth: 1.62 }

/** A back cushion that leans on the back of the sofa, its full side towards the seat. */
const leaning = (width: number): Mesh => move(turn(cushion(width, 0.385, 0.18), 'x', 76), 0, 0.09, 0.19)

const throwPillow = (): Mesh => move(turn(pillow(0.44, 0.44, 0.16), 'x', 62), 0, 0.02, 0.145)

const sofaLegs = (width: number, depth: number) =>
  corners(width / 2 - 0.1, depth / 2 - 0.1, (x, y) => move(box(0.035, 0.035, SOFA.leg + 0.02), x, y))

function straight(id: string, name: string, width: number, seats: number): Variant {
  const { depth, height, arm, armTop, back, leg, seat } = SOFA
  const inside = width - 2 * arm
  const each = inside / seats
  const places = Array.from({ length: seats }, (_, i) => (i + 0.5) * each - inside / 2)
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.linen, true,
        soft(inside + 0.04, depth - 0.02, seat - leg, { z: leg, edge: 0.02 }),
        move(soft(inside + 0.04, back, 0.66 - leg, { z: leg, edge: 0.03 }), 0, (depth - back) / 2),
        ...[-1, 1].map((side) => move(soft(arm, depth, armTop - leg, { z: leg, edge: 0.03 }), side * (width - arm) / 2, 0)),
        ...places.map((x) => move(cushion(each - 0.008, depth - back, 0.17), x, -back / 2, seat)),
        ...places.map((x) => move(leaning(each - 0.02), x, depth / 2 - back - 0.09, seat + 0.13))),
      piece(palette.clay, false, move(throwPillow(), inside / 2 - 0.25, 0, seat + 0.17)),
      piece(palette.black, false, ...sofaLegs(width, depth)),
    ],
    symbol: () => [
      block(0, 0, width, depth, 0.05),
      open([-inside / 2, -depth / 2], [-inside / 2, depth / 2 - back], [inside / 2, depth / 2 - back], [inside / 2, -depth / 2]),
      ...places.slice(1).map((x) => open([x - each / 2, -depth / 2], [x - each / 2, depth / 2 - back])),
    ],
  }
}

/** The chaise longue is on the right for someone who faces the sofa. `side` is -1 for the left. */
function cornerSofa(id: string, name: string, side: 1 | -1): Variant {
  const { height, arm, armTop, back, leg, seat } = SOFA
  const [width, depth] = [2.6, CHAISE.depth]
  const main = SOFA.depth
  const y = (depth - main) / 2
  const seatWidth = (width - arm - CHAISE.width) / 2
  const seats = [0.5, 1.5].map((i) => -width / 2 + arm + i * seatWidth)
  const chaise = width / 2 - CHAISE.width / 2
  const place = (mesh: Mesh) => (side === 1 ? mesh : mirror(mesh))
  const flip = (line: Line): Line => ({ ...line, points: line.points.map(([x, y]) => [side * x, y] as const) })
  return {
    id, name, size: [width, depth, height],
    pieces: () => [
      piece(palette.linen, true, ...[
        move(soft(width, main - 0.02, seat - leg, { z: leg, edge: 0.02 }), 0, y),
        move(soft(CHAISE.width, depth, seat - leg - 0.004, { z: leg, edge: 0.02 }), chaise, 0),
        move(soft(width, back, 0.66 - leg, { z: leg, edge: 0.03 }), 0, (depth - back) / 2),
        move(soft(arm, main, armTop - leg, { z: leg, edge: 0.03 }), (arm - width) / 2, y),
        ...seats.map((x) => move(cushion(seatWidth - 0.008, main - back, 0.17), x, y - back / 2, seat)),
        move(cushion(CHAISE.width - 0.008, depth - back, 0.17), chaise, -back / 2, seat),
        ...[...seats, chaise].map((x, i) => move(leaning((i < 2 ? seatWidth : CHAISE.width) - 0.03), x, depth / 2 - back - 0.09, seat + 0.13)),
      ].map(place)),
      piece(palette.clay, false, place(move(throwPillow(), chaise + 0.12, y, seat + 0.17))),
      piece(palette.black, false, ...sofaLegs(width, depth).slice(1).map(place), place(move(box(0.035, 0.035, leg + 0.02), 0.1 - width / 2, y - main / 2 + 0.1))),
    ],
    symbol: () => [
      closed([-width / 2, depth / 2], [-width / 2, y - main / 2], [chaise - CHAISE.width / 2, y - main / 2], [chaise - CHAISE.width / 2, -depth / 2], [width / 2, -depth / 2], [width / 2, depth / 2]),
      open([arm - width / 2, y - main / 2], [arm - width / 2, depth / 2 - back], [width / 2, depth / 2 - back]),
      open([seats[1]! - seatWidth / 2, y - main / 2], [seats[1]! - seatWidth / 2, depth / 2 - back]),
      open([chaise - CHAISE.width / 2, y - main / 2], [chaise - CHAISE.width / 2, depth / 2 - back]),
    ].map(flip),
  }
}

export const sofa = model('sofa', 'Canapé', 'Séjour', [
  straight('three', 'Trois places', 2.2, 3),
  straight('two', 'Deux places', 1.65, 2),
  cornerSofa('corner-right', 'Méridienne à droite', 1),
  cornerSofa('corner-left', 'Méridienne à gauche', -1),
])

// ---------------------------------------------------------------- armchair

const ARMCHAIR: Size = [0.76, 0.78, 0.74]

/** A shell that wraps around the seat: low at the arms, higher at the back, soft at both ends. */
function wrap(): Mesh {
  const [width, depth, height] = ARMCHAIR
  const [thickness, base, arm, front] = [0.09, 0.16, 0.55, -0.27]
  const radius = width / 2
  const centre = depth / 2 - radius
  const section = (x: number, y: number, outX: number, outY: number, inset = 0): Spot[] => {
    const top = arm + (height - arm) * (0.5 - 0.5 * Math.cos(Math.PI * Math.max(0, outY))) - inset
    const at = (inward: number, z: number): Spot => [x - outX * inward, y - outY * inward, z]
    const [outside, inside] = [inset, thickness - inset]
    return [at(outside, base + inset), at(inside, base + inset), at(inside, top - 0.035), at(inside - 0.025, top), at(outside + 0.025, top), at(outside, top - 0.035)]
  }
  return loft([
    section(radius, front - 0.02, 1, 0, 0.016), section(radius, front, 1, 0),
    ...Array.from({ length: 13 }, (_, i) => {
      const angle = (Math.PI * i) / 12
      return section(radius * Math.cos(angle), centre + radius * Math.sin(angle), Math.cos(angle), Math.sin(angle))
    }),
    section(-radius, front, -1, 0), section(-radius, front - 0.02, -1, 0, 0.016),
  ])
}

export const armchair = model('armchair', 'Fauteuil', 'Séjour', [{
  id: 'usual', name: 'Enveloppant', size: ARMCHAIR,
  pieces: () => [
    piece(palette.clay, true, wrap(),
      move(soft(0.6, 0.64, 0.12, { z: 0.17, corner: 0.09, edge: 0.02, steps: 3 }), 0, -0.02),
      move(cushion(0.575, 0.64, 0.17, 0.12, 3), 0, -0.065, 0.285)),
    piece(palette.oak, false, ...corners(0.25, 0.23, (x, y) => leg([x, y, 0.2], [x * 1.2, y * 1.2, 0], 0.02, 0.012, 6))),
  ],
  symbol: () => {
    const [width, depth] = ARMCHAIR
    const centre = (depth - width) / 2
    const inner = width - 0.17
    return [
      closed(...arc(0, centre, width, width, 0, 180), [-width / 2, -0.27], [-width / 2 + 0.085, -0.27], [-inner / 2, -depth / 2 + 0.01], [inner / 2, -depth / 2 + 0.01], [width / 2 - 0.085, -0.27], [width / 2, -0.27]),
      open([inner / 2, -0.27], ...arc(0, centre, inner, inner, 0, 180), [-inner / 2, -0.27]),
    ]
  },
}])

// ---------------------------------------------------------------- chair

/** A curved panel with rounded ends, its hollow towards -y. */
function backrest(width: number, height: number, curve: number, thickness: number): Mesh {
  return loft([[-1, 0.04], [-0.94, 0.012], [-0.84, 0], [0, 0], [0.84, 0], [0.94, 0.012], [1, 0.04]].map(([t = 0, trim = 0]): Spot[] => {
    const [x, y] = [(t * width) / 2, -curve * t * t]
    return [[x, y - thickness, trim], [x, y, trim], [x, y, height - trim], [x, y - thickness, height - trim]]
  }))
}

const SEAT = 0.46

const seatPlate = () => soft(0.45, 0.44, 0.035, { z: SEAT - 0.035, corner: 0.08, edge: 0.012, steps: 3 })

function diningChair(arms: boolean): LibraryPiece[] {
  const legs = [
    ...[-1, 1].map((side) => leg([side * 0.175, -0.17, SEAT - 0.02], [side * 0.205, -0.24, 0], 0.017, 0.011, 6)),
    ...[-1, 1].flatMap((side) => [leg([side * 0.185, 0.165, SEAT - 0.01], [side * 0.205, 0.24, 0], 0.016, 0.011, 6), bar([[side * 0.185, 0.165, SEAT - 0.02], [side * 0.18, 0.205, 0.74]], 0.012, 6)]),
  ]
  const armrests = [-1, 1].map((side) => bar([[side * 0.2, -0.17, SEAT - 0.02], [side * 0.235, -0.16, 0.66], [side * 0.235, 0.02, 0.675], [side * 0.195, 0.2, 0.69]], 0.013, 6))
  return [
    piece(palette.oak, false, ...legs, ...(arms ? armrests : [])),
    piece(palette.graphite, true, move(seatPlate(), 0, -0.02), move(turn(backrest(0.43, 0.17, 0.045, 0.018), 'x', -9), 0, 0.211, 0.63)),
  ]
}

const chairSymbol = (width: number): Line[] => [
  block(0, -0.03, width - 0.02, 0.45, 0.07),
  open(...arc(0, 0.06, width, 0.36, 15, 165)),
]

export const chair = model('chair', 'Chaise', 'Repas', [
  { id: 'dining', name: 'Sans accoudoirs', size: [0.45, 0.51, 0.81], pieces: () => diningChair(false), symbol: () => chairSymbol(0.45) },
  {
    id: 'arms', name: 'Avec accoudoirs', size: [0.5, 0.51, 0.81], pieces: () => diningChair(true),
    symbol: () => [...chairSymbol(0.45), ...[-1, 1].map((side) => open([side * 0.248, -0.17], [side * 0.248, 0.1]))],
  },
  {
    id: 'stool', name: 'Tabouret haut', size: [0.42, 0.42, 0.68],
    pieces: () => [
      piece(palette.black, false,
        ...corners(0.12, 0.12, (x, y) => leg([x, y, 0.65], [x * 1.62, y * 1.62, 0], 0.012, 0.012, 6)),
        ...[0, 90, 180, 270].map((angle) => turn(bar([[-0.166, -0.166, 0.27], [0.166, -0.166, 0.27]], 0.009, 4), 'z', angle))),
      piece(palette.oak, true, cylinder(0.17, 0.035, 20, 0.645, 0.18)),
    ],
    symbol: () => [oval(0, 0, 0.36), oval(0, 0, 0.28)],
  },
])
