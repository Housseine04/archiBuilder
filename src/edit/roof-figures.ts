import type { Param, Roof, RoofOpening } from '../core/types'
import { resolve } from '../core/values'
import { given } from './change'
import { sidesOf } from './roofs'
import type { Bench } from './tool'
import type { Entry } from './types'

export const NAMES: Record<RoofOpening['kind'], string> = { window: 'la fenêtre de toit', dormer: 'la lucarne' }

/** A figure of a side or of an opening that can be typed. */
export type Figure = Entry & { set(roof: Roof, value: number): Roof; does: string }

export function figuresOfOpening(own: RoofOpening, bench: Bench): Figure[] {
  const figure = (field: string, label: string): Figure => ({
    field, label, unit: 'm', value: resolve(bench.scene().project, (own as unknown as Record<string, Param>)[field]!) ?? null, does: `Changer ${NAMES[own.kind]}`,
    set: (roof, value) => ({ ...roof, openings: roof.openings!.map((one) => (one.id === own.id ? { ...one, [field]: given(value) } : one)) }),
  })
  return [
    figure('position', 'Du début du côté'), figure('up', 'Du bord, dans la pente'), figure('width', 'Largeur'),
    ...(own.kind === 'window' ? [figure('length', 'Longueur')] : [figure('height', 'Hauteur'), figure('walls', 'Épaisseur des murs')]),
  ]
}

/** The slope and the overhang of a side, or of all of them while none is chosen. */
export function figuresOfSides(roof: Roof, side: number | null, bench: Bench): Figure[] {
  const sides = sidesOf(roof).map(({ index }) => index)
  const sloped = side === null ? sides.filter((index) => roof.slopes[index]) : [side]
  const around = side === null ? sides.slice(0, roof.outline.points.length) : [side]
  /** Null when they are not all the same. */
  const common = (params: ReadonlyArray<Param | undefined>) => {
    const [first, ...others] = params.map((param) => (param ? resolve(bench.scene().project, param) : undefined) ?? null)
    return first !== undefined && others.every((one) => one === first) ? first : null
  }
  const slope: Figure = {
    field: 'slope', label: side === null ? 'Pente des versants' : 'Pente', unit: 'deg', value: common(sloped.map((index) => roof.slopes[index])), does: 'Changer la pente',
    set: (from, value) => ({ ...from, slopes: { ...from.slopes, ...Object.fromEntries(sloped.map((index) => [index, given(value)])) } }),
  }
  const overhang: Figure = {
    field: 'overhang', label: side === null ? 'Débord autour du toit' : 'Débord', unit: 'm', value: common(around.map((index) => roof.sides?.[index]?.overhang)), does: 'Changer le débord',
    set: (from, value) => ({
      ...from, sides: { ...from.sides, ...Object.fromEntries(around.map((index) => {
        const { overhang: _, ...own } = from.sides?.[index] ?? {}
        return [index, value === 0 ? own : { ...own, overhang: given(value) }]
      })) },
    }),
  }
  return [...(sloped.length > 0 ? [slope] : []), ...(Object.keys(roof.slopes).length > 0 ? [overhang] : [])]
}
