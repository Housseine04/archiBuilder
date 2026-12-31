import type { Finish } from '../core/types'
import type { Look } from './faces'
import { line } from './paper'
import { PENS } from './pens'
import type { Mark, Spot } from './types'

/** A course of bricks with its joint, in metres. It says how a finish is drawn, and nothing about the building. */
const COURSE = 0.065
/** Courses closer than this on paper would be a grey blot, in millimetres. */
const CLOSEST = 1
/** How much white is mixed with a finish, so that the lines of a façade stay readable. */
const PALE = 0.5
const GLASS = '#dbe6ea'

/** The colour of a surface on a façade: discreet, and neutral when no finish is chosen. */
export function toneOf({ role, colour, finish }: Look, chosen: Finish | undefined): string {
  if (role === 'glass' || chosen?.pattern === 'glass') return GLASS
  return paler(finish === null ? colour : chosen?.colour) ?? PENS.finish.fill!
}

function paler(colour: string | undefined): string | undefined {
  const digits = colour?.match(/^#([\da-f]{3}|[\da-f]{6})$/i)?.[1]
  if (!digits) return undefined
  const size = digits.length / 3
  return `#${[0, 1, 2].map((i) => {
    const part = digits.slice(i * size, (i + 1) * size)
    const value = parseInt(size === 1 ? part + part : part, 16)
    return Math.round(value + (255 - value) * PALE).toString(16).padStart(2, '0')
  }).join('')}`
}

/** The horizontal joints of a brick surface at their true height, counted from level 0,00. Nothing when the scale is too small. */
export function courses(rings: readonly Spot[][], mm: number): Mark[] {
  const step = COURSE * mm
  if (step < CLOSEST) return []
  const sides = rings.flatMap((ring) => ring.map((from, i) => [from, ring[(i + 1) % ring.length]!] as const)).filter(([a, b]) => a[1] !== b[1])
  const [low, high] = [Math.min(...sides.map(([a, b]) => Math.min(a[1], b[1]))), Math.max(...sides.map(([a, b]) => Math.max(a[1], b[1])))]
  const marks: Mark[] = []
  for (let row = Math.floor(low / step) + 1; row * step < high; row++) {
    const y = row * step
    const places = sides.filter(([a, b]) => a[1] > y !== b[1] > y).map(([a, b]) => a[0] + ((b[0] - a[0]) * (y - a[1])) / (b[1] - a[1])).sort((a, b) => a - b)
    for (let i = 1; i < places.length; i += 2) marks.push(line('finish', [[places[i - 1]!, y], [places[i]!, y]]))
  }
  return marks
}
