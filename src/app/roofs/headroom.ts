import type { Id, Point, Project } from '../../core/types'
import { known, resolve } from '../../core/values'
import { area, type RoomShape } from '../../plan'

/** A room whose area depends on the height under a slope. Null is an area that waits. */
export interface LowRoom {
  id: Id
  name: string
  counted: number | null
  /** What is too low to count, in square metres. */
  low: number
}

/** The rooms under a slope that wait for the height limit, or of which it leaves a part out. */
export const roomsUnder = (project: Project, rooms: ReadonlyMap<Id, RoomShape>): LowRoom[] => [...rooms].flatMap(([id, { under, area: counted }]): LowRoom[] =>
  (under?.needsHeadroom || (under && under.low.length > 0)
    ? [{ id, name: project.elements[id]?.name ?? 'Pièce sans nom', counted, low: under.low.reduce((sum, one) => sum + area(one), 0) }]
    : []))

/** The size of the picture in its own units. */
export const ATTIC = { width: 340, height: 150, foot: 126, left: 46, right: 294, wall: 12 }
/** What is drawn while the limit or the slope is unknown: dashed, with a question mark. */
const DRAWN = { slope: 42, limit: 0.5, ridge: 2.6 }

export interface Attic {
  /** In the units of the picture, y downwards. */
  roof: Point[]
  counted: Point[]
  low: Point[][]
  limit: { from: Point; to: Point; value: number | null }
}

/** An invented room under two slopes: where its ceiling is at least as high as the limit, its floor counts. */
export function atticOf(project: Project): Attic {
  const value = known(project.settings.headroom) ?? null
  const [slope] = Object.values(project.elements).flatMap((one) => (one.type === 'roof' ? Object.values(one.slopes) : [])).flatMap((param) => resolve(project, param) ?? [])
  const { left, right, foot } = ATTIC
  const middle = (left + right) / 2
  const tall = Math.min(100, (middle - left) * Math.tan(((slope ?? DRAWN.slope) * Math.PI) / 180))
  const reach = (share: number) => (middle - left) * share
  // The ridge of the picture is always the same height over the limit: it says what counts, and not how much.
  const share = value === null ? DRAWN.limit : Math.min(0.9, value / Math.max(DRAWN.ridge, value * 1.4))
  const y = foot - tall * share
  const [from, to] = [left + reach(share), right - reach(share)]
  return {
    roof: [[left, foot], [middle, foot - tall], [right, foot]],
    counted: [[from, foot], [to, foot], [to, y], [middle, foot - tall], [from, y]],
    low: [[[left, foot], [from, foot], [from, y]], [[to, foot], [right, foot], [to, y]]],
    limit: { from: [from, foot], to: [from, y], value },
  }
}
