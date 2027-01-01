import { depthsOf } from './dormers'
import { hasEvenCorners, hasUnevenFront, rimsBetween, squareLoops } from './eaves'
import { outlineOf } from './footprint'
import { linesOf } from './lines'
import { openingsOf, type Opening } from './openings'
import { pierced } from './place'
import { sheetsOf, UNKNOWN_LAYERS } from './sheet'
import { between, isClosed } from './solid'
import type { Answer, BuiltRoof, RoofForm } from './types'

const refused = (reason: string): Answer<never> => ({ ok: false, reason })

/** The planes, the lines and the volumes of a sloped roof. */
export function buildRoof(form: RoofForm): Answer<BuiltRoof> {
  if (form.eaves === 'square' && hasUnevenFront(outlineOf(form))) {
    return refused("sur une même façade, des pentes différentes ne peuvent pas avoir des égouts coupés d'équerre")
  }
  const depths = depthsOf(form)
  const sheets = sheetsOf(form, depths)
  if (!sheets.ok) return sheets
  const { surfaces, print } = sheets.made
  const loops = form.eaves === 'square' ? squareLoops(print, depths) : []
  if (!loops) return refused("un de ses côtés est trop court pour des égouts coupés d'équerre")
  if (!loops.every((own, i) => hasEvenCorners(own, surfaces[i]!))) {
    return refused("un pignon touche un angle rentrant, où des égouts ne peuvent pas être coupés d'équerre")
  }

  const { placed, left } = openingsOf(form, depths, surfaces)
  const open = (own: readonly Opening[]) => surfaces.map((surface, i) => pierced(surface, own.map(({ planes, loops }) => ({ plane: planes[i]!, loops: loops[i]! }))))
  const whole = open(placed)
  const layers = form.layers.map((_, i) => between(
    whole[i]!, [...whole[i + 1]!, ...placed.flatMap(({ closed }) => closed[i] ?? [])],
    [...(loops.length > 0 ? rimsBetween(loops[i]!, loops[i + 1]!) : []), ...placed.flatMap(({ rims }) => rims[i] ?? [])],
  ))
  if (!layers.every(isClosed)) return refused(UNKNOWN_LAYERS)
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
