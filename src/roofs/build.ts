import type { Point } from '../core/types'
import type { Volume } from '../shapes/kit'
import { depthsOf, makeDormer, type Carried } from './dormers'
import { footprintOf, pushed, type Footprint } from './footprint'
import { linesOf } from './lines'
import { holder, overlap, pierced, rectangle, slopeFrame } from './place'
import { sheetAt } from './sheet'
import { heightOn, sinOf, type Flat } from './slopes'
import { between, type Rims } from './solid'
import type { Answer, BuiltRoof, RoofForm, Spot, Surface, WindowForm, WindowHole } from './types'

const refused = (reason: string): Answer<never> => ({ ok: false, reason })

/** A hole in every surface of the roof, and the faces that close it. */
interface Opening {
  name: string
  /** In plan, where it is the widest. */
  outline: Point[][]
  /** For each surface, the plane that is open and where. */
  holes: Array<{ plane: number; loops: Point[][] }>
  rims: Rims[]
  /** For each layer, what closes its bottom where its top is not open. */
  closed: Surface[]
}

/** The planes, the lines and the volumes of a sloped roof. */
export function buildRoof(form: RoofForm): Answer<BuiltRoof> {
  const depths = depthsOf(form)
  const print = footprintOf(form)
  const uncovered = refused("aucune pente ne couvre une partie de sa surface : il en faut une sur un côté de plus")
  const square = form.eaves === 'square' ? squareCut(form, print, depths) : null
  const prints = square?.prints ?? depths.map(() => print)
  const surfaces: Surface[] = []
  for (const [i, depth] of depths.entries()) {
    const surface = sheetAt(form, prints[i]!, depth)
    if (!surface) return uncovered
    surfaces.push(surface)
  }

  const windows: WindowHole[] = []
  const dormers: Carried[] = []
  const openings: Opening[] = []
  for (const own of form.windows) {
    const made = windowIn(form, own, surfaces, depths)
    if (!made.ok) return made
    windows.push(made.made.hole)
    openings.push(made.made.opening)
  }
  for (const own of form.dormers) {
    const made = makeDormer(form, own)
    const opening = made.ok ? dormerIn(form, own.side, made.made, surfaces, depths) : made
    if (!made.ok || !opening.ok) return refused(`une lucarne ne peut pas être faite, ${made.ok && !opening.ok ? opening.reason : !made.ok ? made.reason : ''}`)
    dormers.push(made.made)
    openings.push(opening.made)
  }
  if (openings.some((one, i) => openings.slice(i + 1).some((other) => one.outline.some((a) => other.outline.some((b) => overlap(a, b)))))) {
    return refused('deux de ses ouvertures se chevauchent')
  }

  const layers: Volume[] = []
  for (const i of form.layers.keys()) {
    const [top, bottom] = [i, i + 1].map((k) => pierced(surfaces[k]!, openings.map(({ holes }) => holes[k]!)))
    layers.push(between(top!, [...bottom!, ...openings.flatMap(({ closed }) => closed[i] ?? [])], [...(square?.rims[i] ?? []), ...openings.flatMap(({ rims }) => rims[i] ?? [])]))
  }
  return {
    ok: true, made: {
      form, surfaces, layers, windows, lines: linesOf(surfaces[0]!), dormers: dormers.map(({ dormer }) => dormer), ceiling: surfaces.at(-1)!,
    },
  }
}

void heightOn
void sinOf
void rectangle
void slopeFrame
void holder
void pushed
declare function squareCut(form: RoofForm, print: Footprint, depths: number[]): { prints: Footprint[]; rims: Rims[][] } | null
declare function windowIn(form: RoofForm, own: WindowForm, surfaces: Surface[], depths: number[]): Answer<{ hole: WindowHole; opening: Opening }>
declare function dormerIn(form: RoofForm, side: number, own: Carried, surfaces: Surface[], depths: number[]): Answer<Opening>
type _ = [Spot, Flat]
