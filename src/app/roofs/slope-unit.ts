import { useSyncExternalStore } from 'react'
import { written } from '../number'

/** How the architect gives slopes. The project always holds degrees. */
export type SlopeUnit = 'deg' | 'percent'

const KEY = 'slope-unit'
const RAD = Math.PI / 180

export const toPercent = (degrees: number) => Math.tan(degrees * RAD) * 100
export const toDegrees = (percent: number) => Math.atan(percent / 100) / RAD

/** "35°" or "70 %". */
export const slopeText = (degrees: number, unit: SlopeUnit) =>
  (unit === 'deg' ? `${short(degrees)}°` : `${short(toPercent(degrees))}\u00a0%`)

/** To the tenth, as on the drawings. */
const short = (value: number) => written(Math.round(value * 10) / 10, 'deg')

const listeners = new Set<() => void>()
let chosen: SlopeUnit | null = null

/** A browser that keeps nothing still lets it be chosen for the time of the visit. */
function kept(): SlopeUnit {
  if (chosen) return chosen
  try {
    return localStorage.getItem(KEY) === 'percent' ? 'percent' : 'deg'
  } catch {
    return 'deg'
  }
}

export function chooseSlopeUnit(unit: SlopeUnit) {
  chosen = unit
  try {
    localStorage.setItem(KEY, unit)
  } catch { /* It stays chosen until the page is closed. */ }
  for (const listener of listeners) listener()
}

const follow = (listener: () => void) => {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/** Kept on this device, for every roof. */
export const useSlopeUnit = (): SlopeUnit => useSyncExternalStore(follow, kept, kept)
