import type { Point } from '../core/types'
import type { Place } from './eye'
import { entrancesOf, type Subject } from './subject'
import { DAYS, type Day } from './sunlight'

const RAD = Math.PI / 180
const unit = (degrees: number): Point => [Math.cos(degrees * RAD), Math.sin(degrees * RAD)]

/** What makes a view tell more: glass, walls and the way in. Numbers of a taste, not of the building. */
const WORTH = { glass: 1, wall: 0.12, entrance: 14 }
/** Between two directions that are compared, in degrees. */
const TURN = 5

/** The direction of sight, in degrees from +x, that shows the most of the building: two sides, much glass, the way in. */
export function bestOutlook(subject: Subject): number {
  const { sides } = subject
  const longest = [...sides].sort((a, b) => b.area - a.area)[0]
  const axis = longest ? Math.atan2(longest.out[1], longest.out[0]) / RAD : 0
  const [entrance] = entrancesOf(subject)
  const worth = (towards: number) => {
    const [ax, ay] = unit(towards)
    const facing = ([x, y]: Point) => Math.max(0, -(x * ax + y * ay))
    const shown = sides.reduce((total, { out, area, glazed }) => total + (glazed * WORTH.glass + area * WORTH.wall) * Math.sqrt(facing(out)), 0)
    // One side square to the view says nothing of the volume.
    const askew = Math.abs(Math.sin(2 * (towards - axis) * RAD)) ** 0.7
    return (shown + (entrance ? WORTH.entrance * facing(entrance.out) : 0)) * (0.25 + askew)
  }
  const all = Array.from({ length: 360 / TURN }, (_, i) => i * TURN)
  return all.reduce((best, one) => (worth(one) > worth(best) + 1e-9 ? one : best), 0)
}

export interface Light {
  towards: Place
  /** Null for the light of drawings, which belongs to no day. */
  when: { day: Day; hour: number } | null
}

/** Light over the left shoulder, as one draws without a sun. In degrees. */
const SHOULDER = { aside: 50, high: 42 }

/** A real moment when one side of the building is in the sun and another in the shade, or the light of drawings when the sun is not known. */
export function lightFor({ sun, sides }: Subject, towards: number): Light {
  const [ax, ay] = unit(towards)
  if (!sun) {
    const [x, y] = unit(towards + 180 - SHOULDER.aside)
    const flat = Math.cos(SHOULDER.high * RAD)
    return { towards: [x * flat, y * flat, Math.sin(SHOULDER.high * RAD)], when: null }
  }
  const shown = sides.map(({ out, area, glazed }) => ({ out, size: (area + glazed) * Math.max(0, -(out[0] * ax + out[1] * ay)) }))
  const total = shown.reduce((sum, { size }) => sum + size, 0)
  const worth = ([x, y]: Place) => {
    const lit = shown.reduce((sum, { out, size }) => sum + (out[0] * x + out[1] * y > 0.12 ? size : 0), 0) / (total || 1)
    return Math.min(lit, 0.65) + Math.min(1 - lit, 0.35) * 0.8
  }
  const moments = (['summer', 'autumn'] as const).flatMap((day) => [9, 10, 11, 12, 13, 14, 15, 16, 17].map((hour) => ({ day, ...sun.at(day, hour) }))).filter(({ altitude }) => altitude > 22)
  const best = moments.reduce<(typeof moments)[number] | undefined>((found, one) => (!found || worth(one.towards) > worth(found.towards) + 1e-6 ? one : found), undefined)
  return best ? { towards: best.towards, when: best } : lightFor({ sun: null, sides } as Subject, towards)
}

export const momentName = ({ when }: Light): string =>
  when ? `Ombres du ${DAYS[when.day].name}, ${when.hour} h au soleil` : 'Lumière de dessin, sans date'
