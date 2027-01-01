import type { Unit } from './types'

const METRES: Record<Unit, number> = { m: 1, cm: 0.01, mm: 0.001 }
const RAISED = '⁰¹²³⁴⁵⁶⁷⁸⁹'

/** A figure as it is written: its number, and the unit when it is written or sure. */
export interface Figure {
  number: number
  unit: Unit | null
}

/** Reads "3,20", "+3.20", "±0,00", "3,20 m", "320", "1 490" and "17⁵", which architects write for 17,5. Null when it is not one number. */
export function figureOf(text: string): Figure | null {
  const plain = text.replace(/[   ]/g, ' ').replace(/[−–]/g, '-').replace(/±|\+/g, '').trim()
  const [, sign, whole, decimals, raised, unit] = /^(-?) ?(\d{1,3}(?: \d{3})+|\d+)(?:[.,](\d+))?([⁰¹²³⁴⁵⁶⁷⁸⁹])? ?(m|cm|mm)?$/i.exec(plain) ?? []
  if (whole === undefined) return null
  const part = `${decimals ?? ''}${raised === undefined ? '' : RAISED.indexOf(raised)}`
  const number = Number(`${sign}${whole.replaceAll(' ', '')}.${part || 0}`)
  // Centimetres are never written with two decimals.
  return { number, unit: (unit?.toLowerCase() as Unit | undefined) ?? (decimals !== undefined && decimals.length >= 2 ? 'm' : null) }
}

/** In metres, once the unit of the sheet is known. Drawings in metres often give what is below one metre in centimetres: "90". */
export function metres({ number, unit }: Figure, sheet: Unit): number {
  if (unit) return tidy(number * METRES[unit])
  return tidy(number * METRES[sheet === 'm' && Number.isInteger(number) && Math.abs(number) >= SURELY_CM ? 'cm' : sheet])
}

/** On a sheet in metres, a whole number from here on is in centimetres: nobody writes a length of 20 m without its decimals. */
const SURELY_CM = 15

/** Nothing is 10 m thick: on a sheet in metres, a whole number for a thickness is in centimetres, however small. */
export const unitOfThickness = (text: string | undefined, sheet: Unit | null): Unit | null => (sheet === 'm' && /^\s*\d+\s*$/.test(text ?? '') ? 'cm' : sheet)

/** The width and the height of an opening, often written one above the other: "90/210" or "90 x 210". */
export function pairOf(text: string): readonly [string, string] | null {
  const [, width, height] = /^\s*([^/x×]+?)\s*[/x×]\s*([^/x×]+?)\s*$/i.exec(text) ?? []
  return width !== undefined && height !== undefined && figureOf(width) && figureOf(height) ? [width, height] : null
}

const tidy = (length: number) => Math.round(length * 1e5) / 1e5
