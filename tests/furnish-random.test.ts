import { expect, test } from 'vitest'
import type { Point } from '../src/core/types'
import { furnish } from '../src/edit/furnish'
import { faults, furnished } from './furnish-checks'
import { building, roomWith, type Hole } from './furnish-rooms'

/** The same numbers on every run. */
function numbers(seed: number): (least: number, most: number) => number {
  let state = seed
  return (least, most) => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0
    return least + ((state >>> 8) / 2 ** 24) * (most - least)
  }
}

const NAMES = ['Chambre', 'Chambre enfant', 'Séjour', 'Salon', 'Cuisine', 'Salle à manger', 'Bureau', 'Salle de bains', "Salle d'eau", 'WC', 'Entrée', 'Dressing', 'Cellier', 'Terrasse', 'Bibliothèque']
/** Width and depth, in metres. */
const SIZES: Record<string, [number, number]> = { 'Séjour': [3.4, 7.5], Salon: [3, 6], WC: [0.9, 2], "Salle d'eau": [1.4, 2.8], 'Salle de bains': [1.6, 3.6], Cellier: [1.2, 3], Dressing: [1.5, 3.5], 'Entrée': [1.4, 4] }

const round = (value: number) => Math.round(value * 100) / 100

/** A rectangle, a cut corner, an L, slanted walls, or any quadrilateral. */
function shape(between: ReturnType<typeof numbers>, [least, most]: [number, number]): Point[] {
  const [w, d] = [between(least, most), between(least, most)]
  const [a, b] = [between(0.25, 0.6) * w, between(0.25, 0.6) * d]
  const corners: Point[][] = [
    [[0, 0], [w, 0], [w, d], [0, d]],
    [[0, 0], [w, 0], [w, d - b], [w - a, d], [0, d]],
    [[0, 0], [w, 0], [w, d - b], [w - a, d - b], [w - a, d], [0, d]],
    [[0, 0], [w, 0], [w - a * 0.6, d], [0, d]],
    [[0, 0], [w, b * 0.4], [w - a * 0.4, d], [-a * 0.3, d - b * 0.5]],
  ]
  return corners[Math.floor(between(0, corners.length))]!.map(([x, y]) => [round(x), round(y)])
}

/** One or two doors, and the windows that fit. */
function openings(between: ReturnType<typeof numbers>, corners: Point[]): Hole[] {
  const walls = corners.map(([x, y], i) => Math.hypot(corners[(i + 1) % corners.length]![0] - x, corners[(i + 1) % corners.length]![1] - y))
  const kinds: Array<Hole[0]> = ['door', ...(between(0, 1) > 0.6 ? ['door' as const] : []), ...(['window', 'bay', 'window', 'void'] as const).slice(0, Math.floor(between(0, 4)))]
  const taken = new Set<number>()
  return kinds.flatMap((kind): Hole[] => {
    const wall = Math.floor(between(0, walls.length))
    const width = round(kind === 'door' ? between(0.73, 1) : between(0.8, 2.2))
    const room = walls[wall]! - width - 0.1
    if (taken.has(wall) || room < 0.05) return []
    taken.add(wall)
    return [[kind, wall + 1, round(between(0.05, room)), width]]
  })
}

test('300 rooms of any shape: nothing overlaps, nothing is in a wall, and one walks everywhere', () => {
  const wrong: string[] = []
  let empty = 0
  for (let seed = 1; seed <= 300; seed++) {
    const between = numbers(seed * 7919)
    between(0, 1)
    const name = NAMES[seed % NAMES.length]!
    const corners = shape(between, SIZES[name] ?? [2.4, 5.5])
    const holes = openings(between, corners)
    const project = building(roomWith('r', name, corners, holes, name === 'Terrasse' ? { use: 'terrace' } : {}))
    const { items } = furnished(project, 'r')
    if (items.length === 0) empty++
    if (seed % 10 === 0) expect(furnish(project, 'r')).toEqual(furnish(project, 'r'))
    wrong.push(...faults(corners, holes, items, name === 'Entrée' ? 0.9 : 0.6).map((fault) => `${seed} ${name}: ${fault}`))
  }
  expect(wrong).toEqual([])
  // Only the smallest rooms stay empty.
  expect(empty).toBeLessThan(30)
}, 300_000)
