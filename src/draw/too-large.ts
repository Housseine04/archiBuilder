import { grouped } from '../core/french'
import type { Project } from '../core/types'
import { farFromTheRest } from '../plan/apart'
import type { Box } from './paper'
import { SCALES, space, TURNS } from './sheets'

/** In square millimetres of paper, eight times an A0 sheet. Texts look for their place millimetre by millimetre, which has no end on a larger drawing. */
const MOST = 8_000_000

const inMetres = (millimetres: number) => grouped(Math.round(millimetres / 100) / 10)

/** Why a drawing cannot be made at its scale, and what would do. Null when it can. */
export function tooLargeFor(project: Project, name: 'ce plan' | 'cette coupe' | 'cette façade', scale: number, { minX, minY, maxX, maxY }: Box): string | null {
  const [width, height] = [maxX - minX, maxY - minY]
  if (width * height <= MOST) return null
  const at = (one: number) => [(width * scale) / one, (height * scale) / one] as const
  const smaller = SCALES.filter((one) => one > scale)
  const next = smaller.find((one) => TURNS.some((turn) => at(one).every((side, i) => side <= space('A0', undefined, turn)[i]!)))
    ?? smaller.findLast((one) => at(one)[0] * at(one)[1] <= MOST)
  const far = farFromTheRest(project)
  const ways = [...(next ? [`choisissez l'échelle 1:${next}`] : []), ...(far ? [`vérifiez ${far}`] : [])].join(', ou ')
  return `À l'échelle 1:${grouped(scale)}, ${name} mesurerait ${inMetres(width)} × ${inMetres(height)} m.${ways && ` ${ways[0]!.toUpperCase()}${ways.slice(1)}.`}`
}
