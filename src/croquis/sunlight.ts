import { known } from '../core/values'
import type { Project } from '../core/types'
import { sunDirection, sunPosition } from '../view/sun'
import type { Place } from './eye'

/** The days on which an architect looks at the sun. They move by less than a day from year to year. */
export const DAYS = {
  summer: { month: 5, day: 21, name: '21 juin' },
  autumn: { month: 8, day: 22, name: "22 sept." },
  winter: { month: 11, day: 21, name: '21 déc.' },
} as const
export type Day = keyof typeof DAYS

const YEAR = 2026
/** Between two looks at the sun, in hours. */
const STEP = 1 / 12

export interface SunAt {
  /** Solar time: the sun is at its highest at about 12. */
  hour: number
  altitude: number
  /** From north, clockwise. */
  azimuth: number
  /** Towards the sun, length 1, in project axes. */
  towards: Place
}

/** The sun where the project stands. */
export interface Sun {
  at(day: Day, hour: number): SunAt
  /** From sunrise to sunset. */
  course(day: Day): SunAt[]
  /** Hours during which the sun reaches a vertical surface that looks in this direction, when nothing else gives shade. */
  hoursOn(day: Day, out: readonly [x: number, y: number]): number
}

/** Null while the place or the north of the project is not known. */
export function sunOf({ settings }: Project): Sun | null {
  const north = known(settings.north)
  if (!settings.location || north === undefined) return null
  const { latitude, longitude } = settings.location
  const at = (day: Day, hour: number): SunAt => {
    const position = sunPosition(new Date(Date.UTC(YEAR, DAYS[day].month, DAYS[day].day) + (hour - longitude / 15) * 3_600_000), latitude, longitude)
    return { hour, ...position, towards: sunDirection(position, north) }
  }
  const course = (day: Day) => Array.from({ length: Math.round(24 / STEP) }, (_, i) => at(day, i * STEP)).filter(({ altitude }) => altitude > 0)
  return {
    at, course,
    hoursOn: (day, [x, y]) => course(day).filter(({ towards }) => towards[0] * x + towards[1] * y > 1e-3).length * STEP,
  }
}

const NAMES = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'] as const

/** The name of a direction of the plan. `north` is in degrees from +x, anticlockwise. */
export function compassName([x, y]: readonly [x: number, y: number], north: number): (typeof NAMES)[number] {
  const clockwise = north - (Math.atan2(y, x) * 180) / Math.PI
  return NAMES[(((Math.round(clockwise / 45) % 8) + 8) % 8)]!
}

/** Hours and minutes: 16 h 10. */
export function duration(hours: number): string {
  const minutes = Math.round((hours * 60) / 10) * 10
  return `${Math.floor(minutes / 60)} h${minutes % 60 === 0 ? '' : ` ${minutes % 60}`}`
}
