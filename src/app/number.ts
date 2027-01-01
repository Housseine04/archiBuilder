import { LIMITS } from '../core/check'
import { decimal } from '../core/french'
import type { GlobalValue } from '../core/types'

export type Unit = GlobalValue['unit']

export const UNIT: Record<Unit, string> = { m: 'm', deg: '°', count: '' }

/** "3,20" in metres, "82" in degrees. */
export function written(value: number, unit: Unit): string {
  return (unit === 'm' ? decimal(value) : String(Math.round(value * 100) / 100).replace('.', ',')).replace('-', '−')
}

/** With its sign, as levels are written on drawings: "+3,20", "±0,00". */
export function levelText(value: number): string {
  if (Math.abs(value) < 0.0005) return '±0,00'
  return `${value > 0 ? '+' : '−'}${decimal(Math.abs(value))}`
}

/** What was typed, with a comma or a point, or null when it is not a number. */
export function read(text: string): number | null {
  const plain = text.replace(/\s|m$|°$/g, '').replace(',', '.').replace('−', '-')
  return /^[-+]?(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(plain) : null
}

/** A sentence of the core, with real minus signs, and never cut before « ? », « : » or a closing guillemet, nor between a number and its unit. */
export const typeset = (text: string) => text.replace(/(«) | (?=[»?!:;])/g, '$1\u00a0').replace(/(?<=\d) (?=(?:m²?|cm|mm)(?![\p{L}\d])|×)|(?<= à|×) (?=\d)/gu, '\u00a0').replace(/(?<![\p{L}\d])-(?=\d)/gu, '−')

/** Far above any building: it only stops slips of the finger, before something without end is calculated. */
const LARGEST = 1000

/** Why a number cannot be meant, or null. */
export const tooLarge = (value: number, unit: Unit): string | null =>
  Math.abs(value) > LARGEST ? `Cette valeur dépasse 1\u202f000${unit === 'm' ? '\u00a0m' : UNIT[unit]}. Est-ce une faute de frappe ?` : null

/** Metres above `from` were more likely meant in centimetres: it is then asked. Above `end` the core refuses them. */
export interface Range {
  from: number
  end: number
}

/** These only stop slips of the hand, and say nothing of the building. */
export const DOUBT = {
  thickness: { from: 2, end: LIMITS.thickness }, size: { from: 20, end: LIMITS.size }, level: { from: 100, end: LIMITS.distance },
} satisfies Record<string, Range>

export const isDoubtful = (value: number, unit: Unit, range: Range | undefined): range is Range => unit === 'm' && range !== undefined && Math.abs(value) > range.from

/** A thickness changes by a centimetre, a height by five. */
export function stepOf(value: number | null, unit: Unit): number {
  if (unit !== 'm') return 1
  return value !== null && Math.abs(value) < 0.5 ? 0.01 : 0.05
}
