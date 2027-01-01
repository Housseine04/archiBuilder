import type { Point } from '../core/types'
import { contains } from '../plan/polygon'
import { depthsOf } from './dormers'
import { hasEvenCorners, rimsBetween, squarePrints } from './eaves'
import { footprintOf } from './footprint'
import { linesOf } from './lines'
import { SAME } from './net'
import { openingsOf, type Opening } from './openings'
import { pierced } from './place'
import { sheetAt, sheetsAt } from './sheet'
import { heightOn } from './slopes'
import { between, isClosed } from './solid'
import type { Answer, BuiltRoof, RoofForm, Surface } from './types'

const refused = (reason: string): Answer<never> => ({ ok: false, reason })

/** Then a slope goes over its neighbour at the top of the roof and not at the bottom, and there is no layer between them. */
const TOO_SHORT = 'un de ses côtés est trop court pour des pentes aussi différentes'

/** The planes, the lines and the volumes of a sloped roof. */
export function buildRoof(form: RoofForm): Answer<BuiltRoof> {
  const depths = depthsOf(form)
  const print = footprintOf(form)
  const isSquare = form.eaves === 'square'
  const prints = isSquare ? squarePrints(print, depths) : depths.map(() => print)
  if (!prints) return refused("un de ses côtés est trop court pour des égouts coupés d'équerre")
  const surfaces = isSquare ? eachOf(depths.map((depth, i) => sheetAt(form, prints[i]!, depth))) : sheetsAt(form, print, depths)
  if (!surfaces) return refused("une partie de sa surface n'est couverte par aucune pente")
  if (isSquare && !surfaces.every((surface, i) => hasEvenCorners(prints[i]!, surface))) {
    return refused("un pignon touche un angle rentrant, où des égouts ne peuvent pas être coupés d'équerre")
  }
  if (surfaces.some((surface, i) => i > 0 && !isUnder(surface, surfaces[i - 1]!))) return refused(TOO_SHORT)

  const { placed, left } = openingsOf(form, depths, surfaces)
  const open = (own: readonly Opening[]) => surfaces.map((surface, i) => pierced(surface, own.map(({ planes, loops }) => ({ plane: planes[i]!, loops: loops[i]! }))))
  const whole = open(placed)
  const layers = form.layers.map((_, i) => between(
    whole[i]!, [...whole[i + 1]!, ...placed.flatMap(({ closed }) => closed[i] ?? [])],
    [...(isSquare ? rimsBetween(prints[i]!, prints[i + 1]!) : []), ...placed.flatMap(({ rims }) => rims[i] ?? [])],
  ))
  if (!layers.every(isClosed)) return refused(TOO_SHORT)
  const dormers = placed.flatMap(({ dormer }) => dormer ?? [])
  return {
    ok: true, made: {
      form, surfaces, layers, left,
      windows: placed.flatMap(({ window }) => window?.hole ?? []),
      dormers: dormers.map(({ dormer }) => dormer),
      lines: linesOf(surfaces[0]!),
      ceiling: [...open(placed.filter(({ dormer }) => dormer)).at(-1)!, ...dormers.flatMap(({ slopes, ceilingOver }) => ceilingOver(slopes.at(-1)!.plane))],
    },
  }
}

const eachOf = <T>(list: ReadonlyArray<T | null>): T[] | null => (list.every((one) => one !== null) ? list as T[] : null)

/** Whether a surface is under another one wherever both are. Short sides between very different slopes can change their order. */
function isUnder(low: Surface, high: Surface): boolean {
  if (low.length === high.length && low.every(({ polygon, level }, i) => polygon === high[i]!.polygon && level < high[i]!.level)) return true
  const all = (surface: Surface, point: Point) => surface.filter(({ polygon }) => contains(polygon, point, SAME)).map((plane) => heightOn(plane, point))
  const isFine = (surface: Surface, other: Surface, sign: 1 | -1) => surface.every((plane) => [plane.polygon.outer, ...plane.polygon.holes].flat().every((point) => {
    const heights = all(other, point)
    return heights.length === 0 || heights.some((height) => sign * (height - heightOn(plane, point)) > 0)
  }))
  return isFine(low, high, 1) && isFine(high, low, -1)
}
