import type { LibraryPiece } from '../types'
import { arc, closed, open, oval } from '../lines'
import { loft, type Mesh, type Spot } from '../mesh'
import { model, piece, type Line, type Size, type Variant } from '../model'
import { palette } from '../palette'
import { random } from '../random'
import { bar, turned } from '../solids'

const GOLDEN = Math.PI * (3 - Math.sqrt(5))

const pot = (radius: number, height: number): LibraryPiece[] => [
  piece(palette.lacquer, true, turned([[radius * 0.72, 0], [radius * 0.96, height * 0.72], [radius, height], [radius - 0.018, height], [radius - 0.024, height - 0.05]], 20)),
  piece(palette.soil, false, turned([[radius - 0.03, height - 0.06], [radius - 0.03, height - 0.035]], 14)),
]

/** Half widths along the leaf, from its stem to its tip. A narrow leaf needs only one. */
const SLIM = [[0.45, 0.5]] as const
const BROAD = [[0.2, 0.36], [0.5, 0.5], [0.8, 0.3]] as const
const PLAIN = [[0.35, 0.47], [0.72, 0.36]] as const
type Outline = ReadonlyArray<readonly [along: number, half: number]>

/**
 * A leaf that starts at `from` in the direction `heading`, climbs at `rise` degrees and drops towards its tip.
 * It is folded along the middle and has an underside, so that it is a closed volume.
 */
function leaf(outline: Outline, from: Spot, heading: number, rise: number, length: number, width: number, drop: number): Mesh {
  const [c, s] = [Math.cos(heading), Math.sin(heading)]
  const up = (rise * Math.PI) / 180
  const at = (t: number, across: number, lift: number): Spot => {
    const out = length * t * Math.cos(up)
    return [from[0] + c * out - s * across, from[1] + s * out + c * across, from[2] + length * (t * Math.sin(up) - drop * t * t) + lift]
  }
  const section = ([t, half]: readonly [number, number]): Spot[] =>
    [at(t, -half * width, half * width * 0.35), at(t, 0, -0.002), at(t, half * width, half * width * 0.35)]
  return loft([[at(0, 0, 0)], ...outline.map(section), [at(1, 0, 0)]])
}

interface Crown {
  leaves: number
  centre: Spot
  radius: number
  tall: number
  outline: Outline
  length: number
  width: number
  seed: number
}

/** Leaves spread evenly through a rounded crown, each one pointing outwards. Two shades. */
function crown({ leaves, centre, radius, tall, outline, length, width, seed }: Crown): [Mesh[], Mesh[]] {
  const next = random(seed)
  const shades: [Mesh[], Mesh[]] = [[], []]
  for (let i = 0; i < leaves; i++) {
    const height = 1 - (2 * (i + 0.5)) / leaves
    const heading = i * GOLDEN + next() * 0.6
    const depth = Math.cbrt(0.08 + 0.92 * next())
    const reach = Math.sqrt(1 - height * height) * depth * radius
    const from: Spot = [centre[0] + Math.cos(heading) * reach, centre[1] + Math.sin(heading) * reach, centre[2] + height * tall * depth]
    const size = 0.8 + 0.4 * next()
    shades[i % 3 === 0 ? 1 : 0].push(leaf(outline, from, heading + (next() - 0.5), 15 + height * 45, length * size, width * size, 0.2 + 0.35 * next()))
  }
  return shades
}

const ficus = (): LibraryPiece[] => {
  const [dark, light] = crown({ leaves: 90, centre: [0, 0, 1.13], radius: 0.165, tall: 0.34, outline: PLAIN, length: 0.125, width: 0.075, seed: 3 })
  return [
    ...pot(0.16, 0.3),
    piece(palette.bark, false,
      bar([[0.01, 0, 0.24], [-0.02, 0.015, 0.6], [0.02, 0, 0.95], [0, 0, 1.25]], 0.014, 6, 0.006),
      bar([[-0.02, 0.012, 0.62], [-0.09, 0.05, 0.9], [-0.1, 0.06, 1.05]], 0.008, 5, 0.004),
      bar([[0.012, 0, 0.85], [0.09, -0.04, 1.05], [0.11, -0.05, 1.15]], 0.007, 5, 0.004)),
    piece(palette.leaf, false, ...dark), piece(palette.leafLight, false, ...light),
  ]
}

const olive = (): LibraryPiece[] => {
  const part = (leaves: number, centre: Spot, radius: number, tall: number, seed: number) =>
    crown({ leaves, centre, radius, tall, outline: SLIM, length: 0.12, width: 0.034, seed })
  const crowns = [part(150, [0.02, 0, 1.5], 0.34, 0.4, 8), part(70, [-0.2, 0.1, 1.3], 0.18, 0.2, 9), part(70, [0.22, -0.12, 1.34], 0.18, 0.2, 10)]
  return [
    ...pot(0.24, 0.46),
    piece(palette.bark, false,
      bar([[0, 0, 0.4], [0.03, 0.01, 0.75], [-0.01, 0, 1.05], [0.02, 0, 1.55]], 0.032, 7, 0.01),
      bar([[0.0, 0, 1.02], [-0.12, 0.07, 1.2], [-0.2, 0.1, 1.34]], 0.015, 5, 0.006),
      bar([[0.0, 0, 1.0], [0.13, -0.08, 1.2], [0.22, -0.12, 1.38]], 0.015, 5, 0.006)),
    piece(palette.leafSilver, false, ...crowns.flatMap(([dark]) => dark)), piece(palette.leaf, false, ...crowns.flatMap(([, light]) => light)),
  ]
}

/** Large leaves on long stems that start from the soil. */
const broad = (): LibraryPiece[] => {
  const next = random(21)
  const stems: Mesh[] = []
  const shades: Mesh[][] = [[], []]
  for (let i = 0; i < 16; i++) {
    const heading = i * GOLDEN
    const inner = 1 - i / 16
    const reach = 0.08 + 0.13 * (1 - inner) + 0.02 * next()
    const top = 0.52 + 0.4 * inner + 0.05 * next()
    const end: Spot = [Math.cos(heading) * reach, Math.sin(heading) * reach, top]
    stems.push(bar([[Math.cos(heading) * 0.03, Math.sin(heading) * 0.03, 0.24], [end[0] * 0.55, end[1] * 0.55, 0.24 + (top - 0.24) * 0.6], end], 0.007, 4, 0.005))
    shades[i % 2]!.push(leaf(BROAD, end, heading, 28 + 34 * inner, 0.28 + 0.05 * next(), 0.2 + 0.03 * next(), 0.7))
  }
  return [...pot(0.17, 0.29), piece(palette.leafLight, false, ...stems, ...shades[1]!), piece(palette.leaf, false, ...shades[0]!)]
}

/** Stiff blades that stand up from the soil. */
const upright = (): LibraryPiece[] => {
  const next = random(5)
  const shades: Mesh[][] = [[], []]
  for (let i = 0; i < 17; i++) {
    const heading = i * GOLDEN
    const [c, s] = [Math.cos(heading), Math.sin(heading)]
    const start = 0.022 * Math.sqrt(i)
    const height = 0.72 - 0.02 * i + 0.1 * next()
    const width = 0.036 + 0.012 * next()
    const lean = 0.03 + 0.006 * i
    const section = (t: number, half: number): Spot[] => {
      const out = start + lean * t * t * 1.4
      const at = (across: number, thick: number): Spot => [c * (out + thick) - s * across, s * (out + thick) + c * across, 0.24 + height * t]
      return [at(-half, 0), at(0, 0.008), at(half, 0), at(0, -0.004)]
    }
    shades[i % 3 === 0 ? 1 : 0]!.push(loft([section(0, width * 0.7), section(0.45, width), section(0.8, width * 0.7), [section(1, 0)[0]!]]))
  }
  return [...pot(0.15, 0.28), piece(palette.leaf, false, ...shades[0]!), piece(palette.leafLight, false, ...shades[1]!)]
}

/** A crown of lobes with its branches. */
function symbol(width: number, lobes: number): Line[] {
  const points = Array.from({ length: lobes }, (_, i) => {
    const [from, to] = [(360 * i) / lobes, (360 * (i + 1)) / lobes]
    const middle = (((from + to) / 2) * Math.PI) / 180
    const size = width * Math.sin(Math.PI / lobes)
    const reach = width / 2 - size / 2
    return arc(Math.cos(middle) * reach, Math.sin(middle) * reach, size, size, from - 70 + 180 / lobes, to + 70 - 180 / lobes)
  }).flat()
  return [
    closed(...points),
    ...Array.from({ length: lobes }, (_, i) => {
      const angle = (2 * Math.PI * (i + 0.5)) / lobes
      const reach = (width / 2) * (i % 2 ? 0.52 : 0.72)
      return open([0, 0], [Math.cos(angle) * reach, Math.sin(angle) * reach])
    }),
    oval(0, 0, width * 0.08),
  ]
}

const variant = (id: string, name: string, size: Size, pieces: () => LibraryPiece[], lobes: number): Variant =>
  ({ id, name, size, pieces, symbol: () => symbol(Math.min(size[0], size[1]), lobes) })

export const plant = model('plant', 'Plante', 'Séjour', [
  variant('ficus', 'Petit arbre', [0.6, 0.57, 1.49], ficus, 9),
  variant('broad', 'Grandes feuilles', [0.88, 0.93, 1.07], broad, 11),
  variant('upright', 'Feuilles dressées', [0.46, 0.51, 1.03], upright, 7),
  variant('olive', 'Olivier en pot', [1, 0.87, 1.95], olive, 12),
])

