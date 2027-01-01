import { boxOf } from '../plan/polygon'
import { freeOf, type Drawn } from './doubles'
import type { Line } from './paper'
import type { Spot } from './types'

/** On paper, in millimetres: lines that run side by side closer than this look like one heavy line. */
const CROWDED = 0.18
/** In radians: two lines turned by less than this run side by side. */
const PARALLEL = 1e-3
const TURNS = Math.round(Math.PI / PARALLEL)

type Ends = readonly [Spot, Spot]

/** What is seen of a building, where of some lines too close to be told apart only the strongest is drawn, or else the longest. */
export function uncrowded(lines: readonly Line[]): Line[] {
  const isOfBuilding = ({ ink }: Line) => ink === 'edge' || ink === 'far-edge'
  const own = lines.filter(isOfBuilding).map((one) => ({ one, ends: one.points as [Spot, Spot] }))
    .sort((a, b) => Number(b.one.ink === 'edge') - Number(a.one.ink === 'edge') || lengthOf(b.ends) - lengthOf(a.ends))
  const placed = new Map<string, Drawn[]>()
  const left = new Set<string>()
  const kept = own.flatMap(({ one, ends }) => {
    const [turn, row] = rowOf(ends)
    const near = [row - 1, row, row + 1].flatMap((at) => placed.get(`${turn} ${at}`) ?? [])
    const free = near.length > 0 ? freeOf(ends, near, CROWDED) : [ends]
    const key = `${turn} ${row}`
    const list = placed.get(key) ?? []
    list.push(...free.map((part) => ({ ends: part, box: boxOf(part) })))
    placed.set(key, list)
    for (const end of ends) if (!free.some((part) => part.includes(end))) left.add(end.join(' '))
    return free.map((part) => (part === ends ? one : { ...one, points: [...part] }))
  })
  // What joined two lines that are now one would be a dot on it.
  const isJoint = (ends: Ends) => lengthOf(ends) < CROWDED && ends.some((end) => left.has(end.join(' ')))
  return [...lines.filter((one) => !isOfBuilding(one)), ...kept.filter(({ points }) => !isJoint(points as [Spot, Spot]))]
}

const lengthOf = ([[ax, ay], [bx, by]]: Ends) => Math.hypot(bx - ax, by - ay)

/** The direction of a line, and the strip of paper in which it runs. */
function rowOf([[ax, ay], [bx, by]]: Ends): [turn: number, row: number] {
  const turn = (Math.round(Math.atan2(by - ay, bx - ax) / PARALLEL) + 2 * TURNS) % TURNS
  const angle = turn * PARALLEL
  return [turn, Math.floor((((ay + by) / 2) * Math.cos(angle) - ((ax + bx) / 2) * Math.sin(angle)) / CROWDED)]
}
